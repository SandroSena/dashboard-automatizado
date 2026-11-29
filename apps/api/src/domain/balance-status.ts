import type { CivilDate, YearMonth } from './civil-date.js';
import { Money } from './money.js';
import type { StartingBalance } from './starting-balance.js';

/**
 * "Status financeiro" (ADR 0028): saldo **transportado** só dos lançamentos **pessoais** do
 * usuário (nunca a metade do casal). Para cada mês: `carryIn` (fim do mês anterior) + receitas −
 * despesas = `closing`, que vira o `carryIn` do mês seguinte — desde o início (primeiro
 * lançamento pessoal ou o ponto de partida) até o **mês corrente**, inclusive. Meses futuros não
 * existem aqui: lançamentos com data depois do fim do mês corrente não entram em número nenhum.
 *
 * Mês corrente completo: real (data ≤ hoje) + previsto (lançamentos já existentes com data
 * depois de hoje no mês + cobranças de recorrentes pessoais ativos ainda não geradas no mês). O
 * previsto nunca é gravado.
 */

export interface FlowTotals {
  readonly incomeCents: number;
  readonly expenseCents: number;
}

export interface MonthFlow extends FlowTotals {
  readonly month: YearMonth;
}

export interface DayFlow extends FlowTotals {
  readonly date: CivilDate;
}

/** Cobrança de recorrente ainda não gerada (previsto; nunca gravada). */
export interface PendingCharge {
  readonly chargeOn: CivilDate;
  readonly amountCents: number;
}

/** De onde veio o `carryIn` do mês: ponto de partida, fim do mês anterior ou zero (início). */
export type CarryInSource = 'starting_point' | 'previous_month' | 'none';

export interface BalanceMonthRow extends FlowTotals {
  readonly month: YearMonth;
  readonly carryInCents: number;
  readonly carryInSource: CarryInSource;
  readonly closingCents: number;
  readonly status: 'past' | 'current';
  /** Houve receita lançada no mês (no corrente: real ou com data futura no mês). */
  readonly hasIncome: boolean;
}

export interface BalancePoint {
  readonly date: CivilDate;
  /** Saldo no fim do dia. */
  readonly balanceCents: number;
  /** `real` = dia até hoje (só o que aconteceu); `projected` = depois de hoje (com o previsto). */
  readonly kind: 'real' | 'projected';
}

/**
 * Janela contada. `countFrom` = primeiro dia com lançamentos contados (dia seguinte ao ponto de
 * partida, ou o primeiro lançamento pessoal); `firstMonth` = primeira linha da tabela.
 */
export type BalanceWindow =
  | { readonly empty: true; readonly month: YearMonth }
  | {
      readonly empty: false;
      readonly month: YearMonth;
      readonly firstMonth: YearMonth;
      readonly countFrom: CivilDate;
      /** Primeiro dia contado dentro do mês corrente (`null` = nenhum: ponto de partida = último dia). */
      readonly currentFrom: CivilDate | null;
      /** Primeiro ponto da série dia a dia (dia do ponto de partida, se cair no mês; senão dia 1). */
      readonly seriesStart: CivilDate;
    };

const maxDate = (a: CivilDate, b: CivilDate): CivilDate => (a.isAfter(b) ? a : b);
const minMonth = (a: YearMonth, b: YearMonth): YearMonth => (a.compare(b) > 0 ? b : a);

/**
 * Decide a janela. Sem ponto de partida: começa no primeiro lançamento pessoal (se for até o fim
 * do mês corrente) ou, só com recorrentes a cair, no mês corrente. Com ponto de partida: começa
 * no dia seguinte a ele. Vazio = sem ponto de partida, sem lançamento pessoal contado e sem
 * cobrança prevista.
 */
export function planBalanceWindow(input: {
  readonly today: CivilDate;
  readonly startingPoint: StartingBalance | null;
  /** Primeiro `occurred_on` pessoal (qualquer data). */
  readonly firstTransactionOn: CivilDate | null;
  readonly hasPendingCharges: boolean;
}): BalanceWindow {
  const month = input.today.yearMonth;
  const first =
    input.firstTransactionOn && !input.firstTransactionOn.isAfter(month.lastDay)
      ? input.firstTransactionOn
      : null;
  let countFrom: CivilDate;
  if (input.startingPoint) countFrom = input.startingPoint.date.addDays(1);
  else if (first) countFrom = first;
  else if (input.hasPendingCharges) countFrom = month.firstDay;
  else return { empty: true, month };

  const firstMonth = minMonth(countFrom.yearMonth, month);
  const currentFrom = countFrom.isAfter(month.lastDay) ? null : maxDate(countFrom, month.firstDay);
  const sp = input.startingPoint?.date;
  const seriesStart = sp && month.contains(sp) ? sp : month.firstDay;
  return { empty: false, month, firstMonth, countFrom, currentFrom, seriesStart };
}

/**
 * Dia em que a cobrança prevista entra na série: a data dela; se já venceu e ainda não foi gerada
 * (antes da rotina das 06:00), conta como "ainda vai acontecer" no primeiro dia previsto
 * (amanhã) — ou hoje, se hoje é o último dia do mês.
 */
export function effectiveChargeDate(chargeOn: CivilDate, today: CivilDate): CivilDate {
  if (chargeOn.isAfter(today)) return chargeOn;
  return today.equals(today.yearMonth.lastDay) ? today : today.addDays(1);
}

export interface BalanceTimeline {
  readonly months: readonly BalanceMonthRow[];
  readonly daily: readonly BalancePoint[];
  readonly carryInCents: number;
  readonly carryInSource: CarryInSource;
  /** Saldo no fim de hoje: `carryIn` + o que já aconteceu (só lançamentos com data ≤ hoje). */
  readonly todayBalanceCents: number;
  /** Fim do mês corrente: `carryIn` + real + previsto. */
  readonly closingCents: number;
  readonly hasIncome: boolean;
  /** Lançamentos do mês com data ≤ hoje. */
  readonly happened: FlowTotals;
  /** Lançamentos já existentes com data depois de hoje no mês (receitas e despesas). */
  readonly upcoming: FlowTotals;
  /** Σ cobranças de recorrentes ainda não geradas no mês. */
  readonly pendingRecurringCents: number;
  /** Menor saldo de fim de dia no mês (real + previsto); 1ª data em caso de empate. */
  readonly lowest: { readonly date: CivilDate; readonly balanceCents: number };
  /** Lowest < 0: primeiro dia depois dele com saldo ≥ 0 no mês (`null` se não volta). */
  readonly recoversOn: CivilDate | null;
}

const sum = (values: readonly number[]): number =>
  Money.sum(values.map((v) => Money.ofCents(v))).cents;

/**
 * Monta a tabela mês a mês (do `firstMonth` ao corrente) e a série dia a dia do mês corrente.
 * `pastMonths`: totais dos meses antes do corrente (só lançamentos ≥ `countFrom`; meses sem
 * lançamento podem faltar). `currentDays`: totais por dia do mês corrente (≥ `currentFrom`, o mês
 * inteiro, inclusive datas futuras). `pending`: cobranças ainda não geradas, já sem as de data ≤
 * ponto de partida.
 */
export function buildBalanceTimeline(input: {
  readonly today: CivilDate;
  readonly window: Extract<BalanceWindow, { empty: false }>;
  readonly startingPoint: StartingBalance | null;
  readonly pastMonths: readonly MonthFlow[];
  readonly currentDays: readonly DayFlow[];
  readonly pending: readonly PendingCharge[];
}): BalanceTimeline {
  const { today, window } = input;
  const month = window.month;
  const byMonth = new Map(input.pastMonths.map((m) => [m.month.toString(), m]));

  const months: BalanceMonthRow[] = [];
  let carry = input.startingPoint?.amount.cents ?? 0;
  let source: CarryInSource = input.startingPoint ? 'starting_point' : 'none';
  for (let m = window.firstMonth; m.compare(month) < 0; m = m.next()) {
    const flow = byMonth.get(m.toString()) ?? { incomeCents: 0, expenseCents: 0 };
    const closing = carry + flow.incomeCents - flow.expenseCents;
    months.push({
      month: m,
      carryInCents: carry,
      carryInSource: source,
      incomeCents: flow.incomeCents,
      expenseCents: flow.expenseCents,
      closingCents: closing,
      status: 'past',
      hasIncome: flow.incomeCents > 0,
    });
    carry = closing;
    source = 'previous_month';
  }

  const days = input.currentDays.filter((d) => month.contains(d.date));
  const isReal = (d: CivilDate): boolean => !d.isAfter(today);
  const happened = {
    incomeCents: sum(days.filter((d) => isReal(d.date)).map((d) => d.incomeCents)),
    expenseCents: sum(days.filter((d) => isReal(d.date)).map((d) => d.expenseCents)),
  };
  const upcoming = {
    incomeCents: sum(days.filter((d) => !isReal(d.date)).map((d) => d.incomeCents)),
    expenseCents: sum(days.filter((d) => !isReal(d.date)).map((d) => d.expenseCents)),
  };
  const pending = input.pending;
  const pendingRecurringCents = sum(pending.map((c) => c.amountCents));
  const incomeCents = happened.incomeCents + upcoming.incomeCents;
  const expenseCents = happened.expenseCents + upcoming.expenseCents + pendingRecurringCents;
  const closingCents = carry + incomeCents - expenseCents;
  const hasIncome = incomeCents > 0;
  months.push({
    month,
    carryInCents: carry,
    carryInSource: source,
    incomeCents,
    expenseCents,
    closingCents,
    status: 'current',
    hasIncome,
  });

  // Série dia a dia (fim de cada dia), do início da série ao último dia do mês.
  const delta = new Map<string, number>();
  const add = (d: CivilDate, cents: number): void => {
    delta.set(d.toString(), (delta.get(d.toString()) ?? 0) + cents);
  };
  for (const d of days) add(d.date, d.incomeCents - d.expenseCents);
  for (const c of pending) add(effectiveChargeDate(c.chargeOn, today), -c.amountCents);

  const daily: BalancePoint[] = [];
  let balance = carry;
  // Movimentos antes do início da série não existem (o início é o dia 1 ou o ponto de partida,
  // e nada com data ≤ ponto de partida é contado).
  for (let d = window.seriesStart; !d.isAfter(month.lastDay); d = d.addDays(1)) {
    balance += delta.get(d.toString()) ?? 0;
    daily.push({ date: d, balanceCents: balance, kind: isReal(d) ? 'real' : 'projected' });
  }

  const todayBalanceCents = carry + happened.incomeCents - happened.expenseCents;
  const first = daily[0];
  if (!first) throw new Error('série vazia');
  let lowest = first;
  for (const p of daily) if (p.balanceCents < lowest.balanceCents) lowest = p;
  let recoversOn: CivilDate | null = null;
  if (lowest.balanceCents < 0) {
    const after = daily.find((p) => p.date.isAfter(lowest.date) && p.balanceCents >= 0);
    recoversOn = after?.date ?? null;
  }

  return {
    months,
    daily,
    carryInCents: carry,
    carryInSource: source,
    todayBalanceCents,
    closingCents,
    hasIncome,
    happened,
    upcoming,
    pendingRecurringCents,
    lowest: { date: lowest.date, balanceCents: lowest.balanceCents },
    recoversOn,
  };
}
