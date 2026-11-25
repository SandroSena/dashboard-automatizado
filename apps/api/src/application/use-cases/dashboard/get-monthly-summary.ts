import { Period, type YearMonth } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { ContextTotals, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface SummaryTotals {
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly balanceCents: number;
  /** saldo / receitas; `null` sem receita. */
  readonly savingsRate: number | null;
}

export interface MonthlySummary extends MonthWindow, SummaryTotals {
  readonly context: FinancialContext;
  readonly previous: SummaryTotals & { month: YearMonth; period: Period };
  readonly change: {
    readonly incomeCents: number;
    readonly expenseCents: number;
    readonly balanceCents: number;
    readonly incomeRatio: number | null;
    readonly expenseRatio: number | null;
  };
}

function toTotals(t: ContextTotals): SummaryTotals {
  const balanceCents = t.incomeCents - t.expenseCents;
  return {
    incomeCents: t.incomeCents,
    expenseCents: t.expenseCents,
    balanceCents,
    savingsRate: t.incomeCents === 0 ? null : balanceCents / t.incomeCents,
  };
}

const relative = (current: number, previous: number): number | null =>
  previous === 0 ? null : (current - previous) / previous;

/**
 * Recebido, gasto, saldo e taxa de poupança do mês + variação vs mês anterior (mesmo
 * intervalo de dias quando o mês está em andamento). O casal não tem receitas: só gastos.
 * Mês futuro: totais = lançamentos já registrados nele (parcelas); `monthStatus = 'future'`.
 */
export class GetMonthlySummary {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<MonthlySummary> {
    const context = resolveContext(scope, input);
    const today = todayIn(this.clock);
    const window = monthWindow(resolveMonth(input.month, this.clock), today);
    // Mês futuro: o anterior segue a regra dele (até hoje se for o corrente; inteiro se futuro).
    const previousPeriod =
      window.monthStatus === 'future'
        ? Period.monthToDate(window.month.previous(), today)
        : Period.previousComparable(window.month, today);

    return await this.uow.run(scope, async ({ queries }) => {
      const current = toTotals(await queries.totals(scope, context, window.period));
      const previous = toTotals(await queries.totals(scope, context, previousPeriod));
      return {
        context,
        ...window,
        ...current,
        previous: { ...previous, month: window.month.previous(), period: previousPeriod },
        change: {
          incomeCents: current.incomeCents - previous.incomeCents,
          expenseCents: current.expenseCents - previous.expenseCents,
          balanceCents: current.balanceCents - previous.balanceCents,
          incomeRatio: relative(current.incomeCents, previous.incomeCents),
          expenseRatio: relative(current.expenseCents, previous.expenseCents),
        },
      };
    });
  }
}
