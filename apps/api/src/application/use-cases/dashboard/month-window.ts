import { Period, type CivilDate, type YearMonth } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { DashboardQueries } from '../../ports/repositories.js';

export interface MonthWindow {
  readonly month: YearMonth;
  /** Mês em andamento: 1º dia até hoje; demais: mês inteiro. */
  readonly period: Period;
  readonly isPartialMonth: boolean;
}

export function monthWindow(month: YearMonth, today: CivilDate): MonthWindow {
  return {
    month,
    period: Period.monthToDate(month, today),
    isPartialMonth: month.contains(today),
  };
}

export interface MonthlyPoint {
  readonly month: YearMonth;
  readonly period: Period;
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly balanceCents: number;
}

/** Série de `count` meses terminando em `last` (zeros nos meses sem lançamento). */
export async function monthlySeries(
  queries: DashboardQueries,
  scope: AccessScope,
  context: FinancialContext,
  input: { last: YearMonth; count: number; today: CivilDate; categoryId?: string | undefined },
): Promise<MonthlyPoint[]> {
  const months = Array.from({ length: input.count }, (_, i) =>
    input.last.addMonths(i - (input.count - 1)),
  );
  const first = months[0];
  if (!first) return [];
  const range = Period.between(first.firstDay, Period.monthToDate(input.last, input.today).end);
  const rows = await queries.monthlyTotals(scope, context, range, input.categoryId);
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  return months.map((month) => {
    const row = byMonth.get(month.toString());
    const incomeCents = row?.incomeCents ?? 0;
    const expenseCents = row?.expenseCents ?? 0;
    return {
      month,
      period: Period.monthToDate(month, input.today),
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
    };
  });
}
