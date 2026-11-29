import type { Category } from '../../../domain/category.js';
import type { CivilDate } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import { ValidationError } from '../../../domain/errors.js';
import { Money } from '../../../domain/money.js';
import { forecastCharges, type RecurringExpense } from '../../../domain/recurring-expense.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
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

const totals = (forecastCents: number, spentSoFarCents: number): ForecastTotals => ({
  forecastCents,
  spentSoFarCents,
  projectedTotalCents: forecastCents + spentSoFarCents,
});

/**
 * "Previsto do mês" (ADR 0027): os recorrentes que **ainda vão cair** no mês (`forecastCharges`,
 * a mesma agenda da geração) + "fim do mês com os recorrentes" = gasto do mês até agora (mesma
 * regra e mesmas consultas do resumo — pessoal: `totals`; casal: `totals` e, na parte de quem
 * vê, `householdShares`; consolidado: pessoais + a parte dele dos casais, como o
 * `GetConsolidatedPersonal`) + previsto. O previsto nunca entra em outro total ou gráfico.
 *
 * Consolidado (`consolidated`, só pessoal): recorrentes pessoais pelo valor inteiro e os do casal
 * pela parte de quem vê. Casal fora do scope → 404.
 */
export class GetRecurringForecast {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined; consolidated?: boolean | undefined },
  ): Promise<RecurringForecast> {
    const context = resolveContext(scope, input);
    const consolidated = input.consolidated === true;
    if (consolidated && context.kind !== 'personal') {
      throw ValidationError.field('consolidated', 'Consolidado só vale para o contexto pessoal');
    }
    const today = todayIn(this.clock);
    const window = monthWindow(resolveMonth(input.month, this.clock), today);

    return await this.uow.run(scope, async (repos) => {
      const { queries } = repos;
      const shareOfHouseholds = async (householdIds: readonly string[]): Promise<number> =>
        householdIds.length === 0
          ? 0
          : Money.sum(
              (await queries.householdShares(scope, householdIds, window.period)).map((s) =>
                Money.ofCents(s.shareCents),
              ),
            ).cents;

      let householdIds: string[] = [];
      if (context.kind === 'household') {
        await requireHousehold(repos, scope, context.householdId);
        householdIds = [context.householdId];
      } else if (consolidated) {
        householdIds = (await repos.households.listForScope(scope)).map((h) => h.household.id);
      }

      const expense = (await queries.totals(scope, context, window.period)).expenseCents;
      const list = await repos.recurring.list(scope, {
        ...(consolidated ? {} : { context }),
        status: 'active',
      });
      const visible = consolidated
        ? list.filter(
            (r) => r.context.kind === 'personal' || householdIds.includes(r.context.householdId),
          )
        : list;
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
      const items = charges.map((c, i) => {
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

      if (context.kind === 'household') {
        return {
          context,
          consolidated,
          ...window,
          items,
          ...totals(
            sumOf((i) => i.amountCents),
            expense,
          ),
          yourShare: totals(
            sumOf((i) => i.yourShareCents ?? 0),
            await shareOfHouseholds(householdIds),
          ),
        };
      }
      const spentSoFar = consolidated ? expense + (await shareOfHouseholds(householdIds)) : expense;
      return {
        context,
        consolidated,
        ...window,
        items,
        ...totals(
          sumOf((i) => i.yourShareCents ?? i.amountCents),
          spentSoFar,
        ),
        yourShare: null,
      };
    });
  }
}
