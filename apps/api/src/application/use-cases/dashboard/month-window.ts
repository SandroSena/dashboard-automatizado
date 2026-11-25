import {
  Period,
  type CivilDate,
  type MonthStatus,
  type YearMonth,
} from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { DashboardQueries } from '../../ports/repositories.js';

export interface MonthWindow {
  readonly month: YearMonth;
  /**
   * Mês em andamento: 1º dia até hoje; passado: mês inteiro; futuro: mês inteiro (conta o que
   * já está lançado — parcelas).
   */
  readonly period: Period;
  readonly isPartialMonth: boolean;
  readonly monthStatus: MonthStatus;
}

export function monthWindow(month: YearMonth, today: CivilDate): MonthWindow {
  const monthStatus = month.statusAt(today);
  return {
    month,
    period: Period.monthToDate(month, today),
    isPartialMonth: monthStatus === 'current',
    monthStatus,
  };
}

export interface MonthlyPoint {
  readonly month: YearMonth;
  readonly period: Period;
  readonly monthStatus: MonthStatus;
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly balanceCents: number;
}

/**
 * Série de `count` meses terminando em `last` (zeros nos meses sem lançamento). Cada mês é
 * contado pela regra dele: o corrente só até hoje, mesmo quando a série chega a meses futuros.
 */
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
  const byMonth = new Map<string, { incomeCents: number; expenseCents: number }>();
  // Sequencial: uma conexão por transação (pg não multiplexa consultas).
  for (const range of Period.counted(first, input.last, input.today)) {
    for (const r of await queries.monthlyTotals(scope, context, range, input.categoryId)) {
      byMonth.set(r.month, r);
    }
  }
  return months.map((month) => {
    const row = byMonth.get(month.toString());
    const incomeCents = row?.incomeCents ?? 0;
    const expenseCents = row?.expenseCents ?? 0;
    return {
      month,
      period: Period.monthToDate(month, input.today),
      monthStatus: month.statusAt(input.today),
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
    };
  });
}
