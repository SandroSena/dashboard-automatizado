import type { CivilDate, YearMonth } from './civil-date.js';
import { Money } from './money.js';
import type { StartingBalance } from './starting-balance.js';

/**
 * "Status financeiro" (ADR 0028): saldo **transportado** só dos lançamentos **pessoais** do
 * usuário (nunca a metade do casal). Para cada mês: `carryIn` (fim do mês anterior) + receitas −
 * despesas = `closing`, que vira o `carryIn` do mês seguinte — desde o início (primeiro
 * lançamento pessoal ou o ponto de partida) até o **próximo mês**, inclusive (revisão de
 * 2026-11-29 do ADR 0028: só **um** mês à frente). Lançamentos com data depois do fim do próximo
 * mês não entram em número nenhum.
 *
 * Mês corrente completo: real (data ≤ hoje) + previsto (lançamentos já existentes com data
 * depois de hoje no mês + cobranças de recorrentes pessoais ativos ainda não geradas no mês —
 * despesas recorrentes como gasto previsto e, desde 2026-12-01, receitas recorrentes como receita
 * prevista). Próximo mês, todo previsto: veio = fim previsto do corrente; receitas e despesas já
 * lançadas com data nele + cobranças dos recorrentes pessoais ativos daquele mês (despesas e
 * receitas). O previsto nunca é gravado. Em cada mês, **resultado do mês** = receitas − despesas (com os recorrentes), sem o
 * saldo anterior; veio + resultado = fim do mês.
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
  /** Resultado do mês: `incomeCents − expenseCents` (sem o saldo anterior). */
  readonly monthResultCents: number;
  /** `past` = fechado; `current` = mês corrente (real + previsto); `next` = próximo (previsto). */
  readonly status: 'past' | 'current' | 'next';
  /**
   * Houve receita no mês (no corrente: real, com data futura no mês ou receita recorrente ainda
   * não gerada; no próximo: lançada ou recorrente).
   */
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
      /**
       * Primeiro dia contado dentro do mês corrente (`null` = nenhum: ponto de partida = último
       * dia, ou a contagem só começa no próximo mês).
       */
      readonly currentFrom: CivilDate | null;
      /** Primeiro ponto da série dia a dia (dia do ponto de partida, se cair no mês; senão dia 1). */
      readonly seriesStart: CivilDate;
      /** Próximo mês e o primeiro dia contado nele (dia 1, ou o 1º lançamento se começa nele). */
      readonly nextMonth: YearMonth;
      readonly nextFrom: CivilDate;
    };

const maxDate = (a: CivilDate, b: CivilDate): CivilDate => (a.isAfter(b) ? a : b);
const minMonth = (a: YearMonth, b: YearMonth): YearMonth => (a.compare(b) > 0 ? b : a);

/**
 * Decide a janela. Com ponto de partida: começa no dia seguinte a ele. Sem: começa no que vier
 * primeiro entre o primeiro lançamento pessoal (se for até o fim do **próximo** mês), o dia 1 do
 * mês corrente (se há recorrente a cair nele) e o dia 1 do próximo (se há recorrente a cair nele).
 * Vazio = sem ponto de partida, sem lançamento pessoal até o fim do próximo mês e sem cobrança
 * prevista no corrente nem no próximo. Se tudo começa no próximo mês, o status **não** é vazio:
 * o mês corrente aparece zerado (veio 0, série plana em 0) e o próximo traz os números.
 */
export function planBalanceWindow(input: {
  readonly today: CivilDate;
  readonly startingPoint: StartingBalance | null;
  /** Primeiro `occurred_on` pessoal (qualquer data). */
  readonly firstTransactionOn: CivilDate | null;
  /** Há cobrança de recorrente a cair no mês corrente. */
  readonly hasPendingCharges: boolean;
  /** Há cobrança de recorrente a cair no próximo mês. */
  readonly hasNextPendingCharges: boolean;
}): BalanceWindow {
  const month = input.today.yearMonth;
  const nextMonth = month.next();
  let countFrom: CivilDate | null = null;
  if (input.startingPoint) countFrom = input.startingPoint.date.addDays(1);
  else {
    const candidates: CivilDate[] = [];
    const first = input.firstTransactionOn;
    if (first && !first.isAfter(nextMonth.lastDay)) candidates.push(first);
    if (input.hasPendingCharges) candidates.push(month.firstDay);
    if (input.hasNextPendingCharges) candidates.push(nextMonth.firstDay);
    for (const c of candidates) if (!countFrom || countFrom.isAfter(c)) countFrom = c;
  }
  if (!countFrom) return { empty: true, month };

  const firstMonth = minMonth(countFrom.yearMonth, month);
  const currentFrom = countFrom.isAfter(month.lastDay) ? null : maxDate(countFrom, month.firstDay);
  const sp = input.startingPoint?.date;
  const seriesStart = sp && month.contains(sp) ? sp : month.firstDay;
  const nextFrom = maxDate(countFrom, nextMonth.firstDay);
  return {
    empty: false,
    month,
    firstMonth,
    countFrom,
    currentFrom,
    seriesStart,
    nextMonth,
    nextFrom,
  };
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

/** Próximo mês (todo previsto): veio = fim previsto do corrente. */
export interface NextMonthTimeline {
  readonly month: YearMonth;
  /** = `closingCents` do mês corrente. */
  readonly carryInCents: number;
  /** `launchedIncomeCents + pendingRecurringIncomeCents`. */
  readonly incomeCents: number;
  /** Despesas já lançadas com data no próximo mês (parcelas e outras). */
  readonly launchedExpenseCents: number;
  /** Σ cobranças das **despesas** recorrentes pessoais ativas no próximo mês. */
  readonly pendingRecurringCents: number;
  /** Receitas já lançadas com data no próximo mês (sem as recorrentes). */
  readonly launchedIncomeCents: number;
  /** Σ cobranças das **receitas** recorrentes pessoais ativas no próximo mês. */
  readonly pendingRecurringIncomeCents: number;
  /** `launchedExpenseCents + pendingRecurringCents`. */
  readonly expenseCents: number;
  /** Resultado do mês: `incomeCents − expenseCents` (sem o saldo anterior). */
  readonly monthResultCents: number;
  /** `carryInCents + monthResultCents`. */
  readonly closingCents: number;
  readonly hasIncome: boolean;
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
  /** Σ cobranças de **despesas** recorrentes ainda não geradas no mês. */
  readonly pendingRecurringCents: number;
  /** Σ cobranças de **receitas** recorrentes ainda não geradas no mês (receita prevista). */
  readonly pendingRecurringIncomeCents: number;
  /** Menor saldo de fim de dia no mês (real + previsto); 1ª data em caso de empate. */
  readonly lowest: { readonly date: CivilDate; readonly balanceCents: number };
  /** Lowest < 0: primeiro dia depois dele com saldo ≥ 0 no mês (`null` se não volta). */
  readonly recoversOn: CivilDate | null;
  /** Resultado do mês corrente: receitas − despesas (com recorrentes), sem o saldo anterior. */
  readonly monthResultCents: number;
  readonly next: NextMonthTimeline;
}

const sum = (values: readonly number[]): number =>
  Money.sum(values.map((v) => Money.ofCents(v))).cents;

/**
 * Monta a tabela mês a mês (do `firstMonth` ao próximo mês) e a série dia a dia do mês corrente.
 * `pastMonths`: totais dos meses antes do corrente (só lançamentos ≥ `countFrom`; meses sem
 * lançamento podem faltar). `currentDays`: totais por dia do mês corrente (≥ `currentFrom`, o mês
 * inteiro, inclusive datas futuras). `pending`: cobranças ainda não geradas, já sem as de data ≤
 * ponto de partida. `nextFlow`: lançados no próximo mês (≥ `nextFrom`); `nextPending`: cobranças
 * dos recorrentes no próximo mês. `pending`/`nextPending` são despesas recorrentes;
 * `pendingIncome`/`nextPendingIncome` (opcionais), receitas recorrentes — mesma agenda, sinal
 * oposto. A série, o "hoje", o mais baixo e o `recoversOn` são só do mês
 * corrente (preferência do usuário).
 */
export function buildBalanceTimeline(input: {
  readonly today: CivilDate;
  readonly window: Extract<BalanceWindow, { empty: false }>;
  readonly startingPoint: StartingBalance | null;
  readonly pastMonths: readonly MonthFlow[];
  readonly currentDays: readonly DayFlow[];
  readonly pending: readonly PendingCharge[];
  readonly nextFlow: FlowTotals;
  readonly nextPending: readonly PendingCharge[];
  readonly pendingIncome?: readonly PendingCharge[];
  readonly nextPendingIncome?: readonly PendingCharge[];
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
      monthResultCents: flow.incomeCents - flow.expenseCents,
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
  const pendingIncome = input.pendingIncome ?? [];
  const pendingRecurringIncomeCents = sum(pendingIncome.map((c) => c.amountCents));
  const incomeCents = happened.incomeCents + upcoming.incomeCents + pendingRecurringIncomeCents;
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
    monthResultCents: incomeCents - expenseCents,
    status: 'current',
    hasIncome,
  });

  // Próximo mês: veio = fim previsto do corrente; tudo previsto (nada dele é "real").
  const nextMonth = window.nextMonth;
  const nextPendingCents = sum(
    input.nextPending.filter((c) => nextMonth.contains(c.chargeOn)).map((c) => c.amountCents),
  );
  const nextPendingIncomeCents = sum(
    (input.nextPendingIncome ?? [])
      .filter((c) => nextMonth.contains(c.chargeOn))
      .map((c) => c.amountCents),
  );
  const nextExpenseCents = input.nextFlow.expenseCents + nextPendingCents;
  const nextIncomeCents = input.nextFlow.incomeCents + nextPendingIncomeCents;
  const nextResult = nextIncomeCents - nextExpenseCents;
  const next: NextMonthTimeline = {
    month: nextMonth,
    carryInCents: closingCents,
    incomeCents: nextIncomeCents,
    launchedIncomeCents: input.nextFlow.incomeCents,
    pendingRecurringIncomeCents: nextPendingIncomeCents,
    launchedExpenseCents: input.nextFlow.expenseCents,
    pendingRecurringCents: nextPendingCents,
    expenseCents: nextExpenseCents,
    monthResultCents: nextResult,
    closingCents: closingCents + nextResult,
    hasIncome: nextIncomeCents > 0,
  };
  months.push({
    month: nextMonth,
    carryInCents: next.carryInCents,
    carryInSource: 'previous_month',
    incomeCents: next.incomeCents,
    expenseCents: next.expenseCents,
    closingCents: next.closingCents,
    monthResultCents: next.monthResultCents,
    status: 'next',
    hasIncome: next.hasIncome,
  });

  // Série dia a dia (fim de cada dia), do início da série ao último dia do mês corrente.
  const delta = new Map<string, number>();
  const add = (d: CivilDate, cents: number): void => {
    delta.set(d.toString(), (delta.get(d.toString()) ?? 0) + cents);
  };
  for (const d of days) add(d.date, d.incomeCents - d.expenseCents);
  for (const c of pending) add(effectiveChargeDate(c.chargeOn, today), -c.amountCents);
  for (const c of pendingIncome) add(effectiveChargeDate(c.chargeOn, today), c.amountCents);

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
    pendingRecurringIncomeCents,
    lowest: { date: lowest.date, balanceCents: lowest.balanceCents },
    recoversOn,
    monthResultCents: incomeCents - expenseCents,
    next,
  };
}
