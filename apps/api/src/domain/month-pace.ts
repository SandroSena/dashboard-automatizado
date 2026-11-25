import type { CivilDate, MonthStatus, YearMonth } from './civil-date.js';

/**
 * Regras do "mês em foco" (Fase 7, ADR 0025): dias decorridos, ritmo do gasto, semanas do mês e
 * estimativa do fim do mês. Puras (sem I/O); valores sempre em centavos inteiros.
 */

/**
 * Margem do "na frente do calendário": `ahead` quando a fração do que entrou que já saiu passa
 * a fração do mês decorrida **por mais de 5 pontos percentuais** (ex.: dia 25 de 30 = 83,3% →
 * `ahead` a partir de 88,4% gasto). Evita alarme por diferença pequena.
 */
export const PACE_AHEAD_MARGIN = 0.05;

/** Dias "decorridos" do mês: corrente = até hoje (inclusive); passado = todos; futuro = 0. */
export function elapsedDays(month: YearMonth, today: CivilDate): number {
  const status = month.statusAt(today);
  if (status === 'current') return today.day;
  return status === 'past' ? month.daysInMonth : 0;
}

export type PaceStatus = 'ok' | 'ahead' | 'none';

export interface MonthPace {
  /** despesas / receitas do período contado; `null` sem receita (casal sempre `null`). */
  readonly spentShare: number | null;
  /** dias decorridos / dias do mês (passado = 1, futuro = 0). */
  readonly monthShare: number;
  readonly elapsedDays: number;
  readonly daysInMonth: number;
  /** Só no mês corrente e com receita; senão `none`. */
  readonly status: PaceStatus;
}

export function monthPace(input: {
  month: YearMonth;
  today: CivilDate;
  incomeCents: number;
  expenseCents: number;
}): MonthPace {
  const status = input.month.statusAt(input.today);
  const elapsed = elapsedDays(input.month, input.today);
  const daysInMonth = input.month.daysInMonth;
  const monthShare = elapsed / daysInMonth;
  const spentShare = input.incomeCents > 0 ? input.expenseCents / input.incomeCents : null;
  let paceStatus: PaceStatus = 'none';
  if (status === 'current' && spentShare !== null) {
    paceStatus = spentShare > monthShare + PACE_AHEAD_MARGIN ? 'ahead' : 'ok';
  }
  return { spentShare, monthShare, elapsedDays: elapsed, daysInMonth, status: paceStatus };
}

/** Divisão inteira arredondando meio para cima (operandos ≥ 0, divisor > 0). */
export function roundDiv(numerator: number, denominator: number): number {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

export interface MonthWeek {
  /** 1 = primeira semana do mês. */
  readonly index: number;
  readonly from: CivilDate;
  readonly to: CivilDate;
}

/**
 * Semanas do calendário **dentro do mês**, começando no domingo (como o calendário do painel):
 * a 1ª vai do dia 1 ao primeiro sábado; a última, do último domingo ao fim do mês. Meses têm
 * de 4 a 6 semanas; a 1ª e a última podem ser curtas (ex.: nov/2026: 1–7, 8–14, 15–21, 22–28,
 * 29–30).
 */
export function calendarWeeks(month: YearMonth): MonthWeek[] {
  const weeks: MonthWeek[] = [];
  let from = month.firstDay;
  const last = month.lastDay;
  while (!from.isAfter(last)) {
    const toSaturday = from.addDays(6 - from.dayOfWeek);
    const to = toSaturday.isAfter(last) ? last : toSaturday;
    weeks.push({ index: weeks.length + 1, from, to });
    from = to.addDays(1);
  }
  return weeks;
}

/** Posição da semana em relação a hoje (mesmos valores de `MonthStatus`). */
export function weekStatus(week: MonthWeek, today: CivilDate): MonthStatus {
  if (week.to.isBefore(today)) return 'past';
  return week.from.isAfter(today) ? 'future' : 'current';
}

export interface ExpenseProjection {
  readonly expenseCents: number;
  readonly method: 'daily-average';
  /** Dias usados na média (= dias decorridos, contando hoje). */
  readonly basedOnDays: number;
}

/** A estimativa só aparece a partir deste **dia do mês** (antes disso a média engana). */
export const PROJECTION_MIN_DAY = 5;

/** Dia a partir do qual a estimativa aparece — só no mês corrente; senão `null`. */
export function projectionAvailableFrom(month: YearMonth, today: CivilDate): CivilDate | null {
  if (month.statusAt(today) !== 'current') return null;
  return month.firstDay.addDays(PROJECTION_MIN_DAY - 1);
}

/**
 * Estimativa do gasto no fim do mês (decisão do usuário, Fase 7): **média simples por dia ×
 * dias do mês** = gasto até hoje ÷ dias decorridos × dias do mês. Só no mês corrente e a partir
 * do dia 5 (`PROJECTION_MIN_DAY`); nunca entra em totais nem KPIs (é rotulada "estimativa").
 */
export function projectMonthExpense(input: {
  month: YearMonth;
  today: CivilDate;
  expenseCents: number;
}): ExpenseProjection | null {
  if (input.month.statusAt(input.today) !== 'current') return null;
  const days = elapsedDays(input.month, input.today);
  if (days < PROJECTION_MIN_DAY) return null;
  return {
    expenseCents: roundDiv(input.expenseCents * input.month.daysInMonth, days),
    method: 'daily-average',
    basedOnDays: days,
  };
}

/** Todos os dias de `from` a `to` (inclusive). */
export function daysBetween(from: CivilDate, to: CivilDate): CivilDate[] {
  const out: CivilDate[] = [];
  for (let d = from; !d.isAfter(to); d = d.addDays(1)) out.push(d);
  return out;
}

export interface DailyAverageChange {
  /** Média por dia do mês de comparação (centavos, arredondada meio para cima). */
  readonly averageDailyExpenseCents: number;
  /**
   * Variação relativa da média atual sobre a do mês de comparação (0,1 = +10%), arredondada a
   * 3 casas (0,1 ponto percentual). Calculada pelas somas exatas (não pelas médias arredondadas).
   */
  readonly changeRatio: number;
}

/**
 * Variação da média por dia (P4, ADR 0025): média atual (gasto ÷ dias decorridos) contra a do
 * mês de comparação **inteiro** (total ÷ dias daquele mês). `null` sem média atual (mês futuro,
 * 0 dias) ou com média de comparação zero, inclusive arredondada (nada com o que comparar).
 */
export function compareDailyAverage(input: {
  expenseCents: number;
  elapsedDays: number;
  previousExpenseCents: number;
  previousDays: number;
}): DailyAverageChange | null {
  const { expenseCents, elapsedDays: days, previousExpenseCents: prev, previousDays } = input;
  if (days <= 0 || previousDays <= 0 || prev <= 0) return null;
  const previousAverage = roundDiv(prev, previousDays);
  // Média anterior que arredonda para R$ 0,00 (centavos soltos): não há base para comparar.
  if (previousAverage === 0) return null;
  // (atual/dias) ÷ (anterior/diasAnt) − 1, em inteiros até a divisão final.
  const ratio = Math.round(((expenseCents * previousDays - prev * days) / (prev * days)) * 1000);
  return {
    averageDailyExpenseCents: previousAverage,
    // `ratio === 0` evita devolver −0.
    changeRatio: ratio === 0 ? 0 : ratio / 1000,
  };
}
