import type { Period } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { Transaction } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { withCategories, type TransactionView } from '../transactions/transaction-view.js';
import {
  computeRecurringForecast,
  resolveForecastInput,
  type RecurringForecast,
  type RecurringForecastInput,
  type RecurringForecastItem,
} from './get-recurring-forecast.js';

/** Teto de linhas por lista do painel (contagens e totais seguem exatos acima dele). */
export const FORECAST_DETAILS_LIMIT = 500;

export interface ForecastTransactionItem extends TransactionView {
  /** Despesa do casal: parte de quem vê (centavo ímpar com quem pagou). Pessoal: `null`. */
  readonly yourShareCents: number | null;
}

export interface ForecastGroup<T> {
  /** Quantidade exata (mesmo acima do teto). */
  readonly count: number;
  /** Total exato, na mesma unidade dos totais do topo (consolidado: casal pela parte de quem vê). */
  readonly totalCents: number;
  /** Só no casal: a parte de quem vê no total. */
  readonly yourShareCents: number | null;
  readonly items: readonly T[];
  /** `true` se `count` passou do teto e `items` traz só uma parte. */
  readonly truncated: boolean;
}

export interface RecurringForecastDetails extends Omit<RecurringForecast, 'items'> {
  /** Despesas que compõem `spentSoFarCents`. */
  readonly spent: ForecastGroup<ForecastTransactionItem>;
  /** Despesas já lançadas com data depois de hoje no mês em andamento (`scheduledCents`). */
  readonly scheduled: ForecastGroup<ForecastTransactionItem>;
  /** Cobranças de recorrentes ainda não geradas (`recurringCents`). */
  readonly recurring: ForecastGroup<RecurringForecastItem>;
}

const byDateDesc = (a: Transaction, b: Transaction): number =>
  b.props.occurredOn.compare(a.props.occurredOn) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/**
 * "Previsto do mês — a conta completa" (painel de detalhes; `GET
 * /api/dashboard/recurring-forecast/details`). Mesmo cálculo e mesma transação do
 * `GetRecurringForecast` (os totais batem com as listas) + as três listas: o já lançado que
 * compõe o gasto, as despesas lançadas com data futura no mês em andamento e os recorrentes que
 * ainda vão cair. Só despesas, só do contexto pedido do scope (consolidado: pessoais do dono +
 * casais ativos pela parte dele); nunca dados pessoais de outro membro (filtro + RLS).
 */
export class GetRecurringForecastDetails {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: RecurringForecastInput,
  ): Promise<RecurringForecastDetails> {
    const args = resolveForecastInput(scope, input, this.clock);
    return await this.uow.run(scope, async (repos) => {
      const { forecast, householdIds, spentPeriod, scheduledPeriod } =
        await computeRecurringForecast(repos, scope, args);
      const contexts: FinancialContext[] =
        args.context.kind === 'household'
          ? [args.context]
          : [
              args.context,
              ...householdIds.map((householdId): FinancialContext => ({
                kind: 'household',
                householdId,
              })),
            ];

      const spent = await listExpenses(repos, scope, contexts, spentPeriod);
      const scheduled = scheduledPeriod
        ? await listExpenses(repos, scope, contexts, scheduledPeriod)
        : { count: 0, items: [] };
      const { items: recurringItems, yourShare, ...rest } = forecast;
      const share = (pick: (t: NonNullable<typeof yourShare>) => number): number | null =>
        yourShare ? pick(yourShare) : null;
      return {
        ...rest,
        yourShare,
        spent: {
          count: spent.count,
          totalCents: forecast.spentSoFarCents,
          yourShareCents: share((t) => t.spentSoFarCents),
          items: spent.items,
          truncated: spent.count > spent.items.length,
        },
        scheduled: {
          count: scheduled.count,
          totalCents: forecast.scheduledCents,
          yourShareCents: share((t) => t.scheduledCents),
          items: scheduled.items,
          truncated: scheduled.count > scheduled.items.length,
        },
        recurring: {
          count: recurringItems.length,
          totalCents: forecast.recurringCents,
          yourShareCents: share((t) => t.recurringCents),
          items: recurringItems,
          truncated: false,
        },
      };
    });
  }
}

/**
 * Despesas dos contextos no período, por data (asc), até o teto (as mais recentes, como o
 * keyset da listagem) + a contagem exata (mesma consulta de totais do resumo).
 */
async function listExpenses(
  repos: ScopedRepositories,
  scope: AccessScope,
  contexts: readonly FinancialContext[],
  period: Period,
): Promise<{ count: number; items: ForecastTransactionItem[] }> {
  let count = 0;
  const all: Transaction[] = [];
  // Sequencial: uma conexão por transação (pg não multiplexa consultas).
  for (const context of contexts) {
    count += (await repos.queries.totals(scope, context, period)).expenseCount;
    all.push(
      ...(await repos.transactions.list(scope, {
        context,
        from: period.start,
        to: period.end,
        type: 'expense',
        limit: FORECAST_DETAILS_LIMIT,
      })),
    );
  }
  const kept = all.sort(byDateDesc).slice(0, FORECAST_DETAILS_LIMIT).reverse();
  const views = await withCategories(repos, scope, kept);
  return {
    count,
    items: views.map((v) => ({
      ...v,
      yourShareCents:
        v.transaction.context.kind === 'household'
          ? v.transaction.shareOf(scope.userId).cents
          : null,
    })),
  };
}
