import type { Category } from '../../../domain/category.js';
import { Period, type CivilDate } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import { ValidationError } from '../../../domain/errors.js';
import { Money } from '../../../domain/money.js';
import { forecastCharges, type RecurringExpense } from '../../../domain/recurring-expense.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import {
  requireHousehold,
  resolveContext,
  resolveMonth,
  todayIn,
  type ContextInput,
} from '../../support.js';
import { withRecurringCategories } from '../recurring/recurring-view.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface RecurringForecastItem {
  readonly recurring: RecurringExpense;
  readonly category: Category;
  readonly chargeOn: CivilDate;
  readonly amountCents: number;
  /** Cobrança do casal: parte de quem vê (centavo ímpar com quem criou). Pessoal: `null`. */
  readonly yourShareCents: number | null;
}

export interface ForecastTotals {
  /** Recorrentes ainda não gerados no mês (`items`). */
  readonly recurringCents: number;
  /** Despesas já lançadas com data **depois de hoje** no mês em andamento (0 nos outros). */
  readonly scheduledCents: number;
  /** "Ainda vai cair" = `recurringCents + scheduledCents`. */
  readonly forecastCents: number;
  readonly spentSoFarCents: number;
  readonly projectedTotalCents: number;
}

export interface RecurringForecast extends MonthWindow, ForecastTotals {
  readonly context: FinancialContext;
  readonly consolidated: boolean;
  readonly items: RecurringForecastItem[];
  /** Só no casal: a parte de quem vê (previsto, gasto e fim do mês). */
  readonly yourShare: ForecastTotals | null;
}

export type RecurringForecastInput = ContextInput & {
  month?: string | undefined;
  consolidated?: boolean | undefined;
};

/** O que o "Previsto do mês" calculou + o recorte usado (para as listas do painel de detalhes). */
export interface ForecastComputation {
  readonly forecast: RecurringForecast;
  /** Casais cujas despesas entram (casal pedido; no consolidado, os ativos do scope). */
  readonly householdIds: readonly string[];
  /** Despesas já lançadas que contam como "Gasto até agora" / "Já lançado". */
  readonly spentPeriod: Period;
  /** Mês em andamento: amanhã..fim do mês (`null` no último dia e nos outros meses). */
  readonly scheduledPeriod: Period | null;
}

const totals = (
  recurringCents: number,
  scheduledCents: number,
  spentSoFarCents: number,
): ForecastTotals => ({
  recurringCents,
  scheduledCents,
  forecastCents: recurringCents + scheduledCents,
  spentSoFarCents,
  projectedTotalCents: recurringCents + scheduledCents + spentSoFarCents,
});

/** Validação da entrada + "hoje" + janela do mês (comum ao resumo e aos detalhes). */
export function resolveForecastInput(
  scope: AccessScope,
  input: RecurringForecastInput,
  clock: Clock,
): { context: FinancialContext; consolidated: boolean; today: CivilDate; window: MonthWindow } {
  const context = resolveContext(scope, input);
  const consolidated = input.consolidated === true;
  if (consolidated && context.kind !== 'personal') {
    throw ValidationError.field('consolidated', 'Consolidado só vale para o contexto pessoal');
  }
  const today = todayIn(clock);
  return {
    context,
    consolidated,
    today,
    window: monthWindow(resolveMonth(input.month, clock), today),
  };
}

/**
 * Cálculo do "Previsto do mês" dentro de uma transação já aberta com o scope (RLS).
 *
 * - Gasto (`spentSoFarCents`): despesas do mês até hoje (corrente), do mês inteiro (passado) ou
 *   tudo já lançado no mês (futuro) — mesma regra e mesmas consultas do resumo.
 * - "Ainda vai cair" (`forecastCents`) = recorrentes não gerados (`recurringCents`) + despesas
 *   já lançadas com data depois de hoje no mês em andamento (`scheduledCents`; parcelas,
 *   avulsas — receitas nunca). Mês futuro: todo lançado já está no gasto → `scheduled = 0`.
 * - Casal: totais do casal + `yourShare` (a parte de quem vê; centavo ímpar com quem paga).
 *   Consolidado: pessoais inteiros + a parte de quem vê dos casais ativos.
 */
export async function computeRecurringForecast(
  repos: ScopedRepositories,
  scope: AccessScope,
  args: {
    context: FinancialContext;
    consolidated: boolean;
    today: CivilDate;
    window: MonthWindow;
  },
): Promise<ForecastComputation> {
  const { context, consolidated, today, window } = args;
  const { queries } = repos;

  let householdIds: string[] = [];
  if (context.kind === 'household') {
    await requireHousehold(repos, scope, context.householdId);
    householdIds = [context.householdId];
  } else if (consolidated) {
    householdIds = (await repos.households.listForScope(scope)).map((h) => h.household.id);
  }

  const shareOfHouseholds = async (period: Period): Promise<number> =>
    householdIds.length === 0
      ? 0
      : Money.sum(
          (await queries.householdShares(scope, householdIds, period)).map((s) =>
            Money.ofCents(s.shareCents),
          ),
        ).cents;

  /** Despesas lançadas no período: total do contexto e (casal) a parte de quem vê. */
  const expensesIn = async (period: Period | null): Promise<{ total: number; share: number }> => {
    if (!period) return { total: 0, share: 0 };
    const expense = (await queries.totals(scope, context, period)).expenseCents;
    if (context.kind === 'household')
      return { total: expense, share: await shareOfHouseholds(period) };
    return {
      total: consolidated ? expense + (await shareOfHouseholds(period)) : expense,
      share: 0,
    };
  };

  const spentPeriod = window.period;
  const scheduledPeriod =
    window.monthStatus === 'current' && today.isBefore(window.month.lastDay)
      ? Period.between(today.addDays(1), window.month.lastDay)
      : null;
  const spent = await expensesIn(spentPeriod);
  const scheduled = await expensesIn(scheduledPeriod);

  const list = await repos.recurring.list(scope, {
    ...(consolidated ? {} : { context }),
    status: 'active',
  });
  // Previsto do mês é só de despesas: receitas recorrentes (pessoais) ficam de fora — elas
  // entram como receita prevista no status financeiro (ADR 0028), nunca aqui.
  const expenses = list.filter((r) => r.isExpense);
  const visible = consolidated
    ? expenses.filter(
        (r) => r.context.kind === 'personal' || householdIds.includes(r.context.householdId),
      )
    : expenses;
  const charges = forecastCharges(visible, {
    month: window.month,
    today,
    viewerUserId: scope.userId,
  });
  const views = await withRecurringCategories(
    repos,
    scope,
    charges.map((c) => c.recurring),
  );
  const items = charges.map((c, i): RecurringForecastItem => {
    const view = views[i];
    if (!view) throw new Error('categoria do recorrente');
    return {
      recurring: c.recurring,
      category: view.category,
      chargeOn: c.chargeOn,
      amountCents: c.amount.cents,
      yourShareCents: c.viewerShare?.cents ?? null,
    };
  });
  const sumOf = (pick: (i: RecurringForecastItem) => number): number =>
    Money.sum(items.map((i) => Money.ofCents(pick(i)))).cents;

  const forecast: RecurringForecast =
    context.kind === 'household'
      ? {
          context,
          consolidated,
          ...window,
          items,
          ...totals(
            sumOf((i) => i.amountCents),
            scheduled.total,
            spent.total,
          ),
          yourShare: totals(
            sumOf((i) => i.yourShareCents ?? 0),
            scheduled.share,
            spent.share,
          ),
        }
      : {
          context,
          consolidated,
          ...window,
          items,
          ...totals(
            sumOf((i) => i.yourShareCents ?? i.amountCents),
            scheduled.total,
            spent.total,
          ),
          yourShare: null,
        };
  return { forecast, householdIds, spentPeriod, scheduledPeriod };
}

/**
 * "Previsto do mês" (ADR 0027, revisão 2026-11-29): gasto do mês (`spentSoFarCents`) + o que
 * **ainda vai cair** (recorrentes não gerados — `forecastCharges`, a mesma agenda da geração — e,
 * no mês em andamento, as despesas já lançadas com data depois de hoje) = "fim do mês com os
 * recorrentes". O previsto nunca entra em outro total ou gráfico.
 *
 * Consolidado (`consolidated`, só pessoal): pessoais pelo valor inteiro e os do casal pela parte
 * de quem vê. Casal fora do scope → 404.
 */
export class GetRecurringForecast {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: RecurringForecastInput): Promise<RecurringForecast> {
    const args = resolveForecastInput(scope, input, this.clock);
    return await this.uow.run(
      scope,
      async (repos) => (await computeRecurringForecast(repos, scope, args)).forecast,
    );
  }
}
