/**
 * Respostas de `GET /api/dashboard/balance-status` para testes e stories (ADR 0028). As somas
 * são feitas aqui só para o teste ter números coerentes; no app tudo vem pronto do servidor.
 * "Hoje" é fixo (vem da API), então os cenários não dependem do relógio.
 */
import type {
  BalanceMonthDto,
  BalanceStatusDto,
  CategoryRefDto,
  StartingBalanceDto,
  TransactionDto,
} from '@repo/shared';
import { addDays, monthOf, monthRange } from '@/lib/format';

const SANDRO_ID = '0193a000-0000-7000-8000-000000000001';

const category = (name: string, kind: 'income' | 'expense'): CategoryRefDto => ({
  id: '0193a000-0000-7000-8000-c00000000099',
  name,
  kind,
  systemKey: null,
  colorIndex: 1,
  customColor: null,
});

export interface StatusEvent {
  date: string;
  kind: 'income' | 'expense';
  cents: number;
  label: string;
  /**
   * `recurring`: cobrança de recorrente (no futuro, ainda não gerada; no passado, gerada). Com
   * `kind: 'income'`, receita recorrente (revisão 2026-12-01).
   */
  source?: 'transaction' | 'recurring';
}

export interface StatusScenario {
  today: string;
  carryInCents: number;
  carryInSource: BalanceMonthDto['carryInSource'];
  startingPoint?: StartingBalanceDto | null;
  countedFrom: string;
  /** Lançamentos do mês corrente (a partir do 1º dia contado). */
  events: readonly StatusEvent[];
  /** Meses fechados antes do corrente (em ordem); o resultado do mês é preenchido aqui. */
  previousMonths?: readonly MonthInput[];
  /**
   * Lançamentos e cobranças de recorrentes do **próximo** mês (todo previsto; revisão de
   * 2026-11-29 do ADR 0028). Sem eles, nada lançado no próximo mês.
   */
  nextEvents?: readonly StatusEvent[];
}

/** Linha do mês a mês sem o `monthResultCents` (o builder preenche: receitas − gastos). */
export type MonthInput = Omit<BalanceMonthDto, 'monthResultCents'>;

const withResult = (m: MonthInput): BalanceMonthDto => ({
  ...m,
  monthResultCents: m.incomeCents - m.expenseCents,
});

let seq = 0;
function tx(e: StatusEvent): TransactionDto {
  seq += 1;
  return {
    id: `0193a000-0000-7000-8000-b${String(seq).padStart(11, '0')}`,
    context: 'personal',
    householdId: null,
    type: e.kind,
    amountCents: e.cents,
    occurredOn: e.date,
    description: e.label,
    paymentMethod: null,
    bank: 'nubank',
    category: category(e.kind === 'income' ? 'Salário' : 'Outros', e.kind),
    paidByUserId: null,
    createdByUserId: SANDRO_ID,
    installment: null,
    recurringId: null,
  };
}

const sum = (es: readonly StatusEvent[]) => es.reduce((acc, e) => acc + e.cents, 0);

/** Id estável por nome: o mesmo recorrente aparece nos dois meses com o mesmo id. */
function recurringItem(e: StatusEvent) {
  let h = 0;
  for (const ch of e.label) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 99_999_999_999;
  return {
    recurringId: `0193a000-0000-7000-8000-a${String(h).padStart(11, '0')}`,
    description: e.label,
    category:
      e.kind === 'income' ? category('Salário', 'income') : category('Assinaturas', 'expense'),
    bank: 'nubank' as const,
    chargeOn: e.date,
    amountCents: e.cents,
  };
}

/** Monta o DTO a partir dos lançamentos do mês (série dia a dia, mais baixo, volta…). */
export function buildBalanceStatus(s: StatusScenario): BalanceStatusDto {
  const month = monthOf(s.today);
  const { from, to } = monthRange(month);
  // Tudo começa no próximo mês: o corrente fica zerado (série plana do dia 1 ao fim).
  const startsNext = s.countedFrom > to;
  const start = s.countedFrom > from && !startsNext ? s.countedFrom : from;
  const happened = s.events.filter((e) => e.date <= s.today);
  const upcoming = s.events.filter((e) => e.date > s.today);
  const delta = (e: StatusEvent) => (e.kind === 'income' ? e.cents : -e.cents);

  const daily: BalanceStatusDto['daily'] = [];
  let balance = s.carryInCents;
  for (let d = start; d <= to; d = addDays(d, 1)) {
    for (const e of s.events) if (e.date === d) balance += delta(e);
    daily.push({ date: d, balanceCents: balance, kind: d <= s.today ? 'real' : 'projected' });
  }
  const lowest = daily.reduce(
    (low, p) => (p.balanceCents < low.balanceCents ? p : low),
    daily[0] ?? { date: to, balanceCents: s.carryInCents },
  );
  const recoversOn =
    lowest.balanceCents < 0
      ? (daily.find((p) => p.date > lowest.date && p.balanceCents >= 0)?.date ?? null)
      : null;
  const todayBalance =
    daily.filter((p) => p.date <= s.today).at(-1)?.balanceCents ?? s.carryInCents;
  const closing = daily.at(-1)?.balanceCents ?? s.carryInCents;

  const hIncome = happened.filter((e) => e.kind === 'income');
  const hExpense = happened.filter((e) => e.kind === 'expense');
  const fIncome = upcoming.filter((e) => e.kind === 'income' && e.source !== 'recurring');
  const fRecurringIncome = upcoming.filter((e) => e.kind === 'income' && e.source === 'recurring');
  const fExpense = upcoming.filter((e) => e.kind === 'expense' && e.source !== 'recurring');
  const fRecurring = upcoming.filter((e) => e.kind === 'expense' && e.source === 'recurring');
  const incomeCents = sum(s.events.filter((e) => e.kind === 'income'));
  const expenseCents = sum(s.events.filter((e) => e.kind === 'expense'));
  const hasIncome = incomeCents > 0;

  const current: NonNullable<BalanceStatusDto['current']> = {
    month,
    carryInCents: s.carryInCents,
    carryInSource: s.carryInSource,
    todayBalanceCents: todayBalance,
    closingCents: closing,
    incomeCents,
    expenseCents,
    monthResultCents: incomeCents - expenseCents,
    launchedExpenseCents: sum(hExpense) + sum(fExpense),
    // Lançadas = todas as receitas menos as recorrentes ainda não geradas.
    launchedIncomeCents: incomeCents - sum(fRecurringIncome),
    hasIncome,
    // Listas do mês inteiro (já entraram + com data marcada), por data.
    income: {
      totalCents: incomeCents - sum(fRecurringIncome),
      count: hIncome.length + fIncome.length,
      items: [...hIncome, ...fIncome].map(tx),
    },
    expenses: {
      totalCents: sum(hExpense) + sum(fExpense),
      count: hExpense.length + fExpense.length,
      items: [...hExpense, ...fExpense].map(tx),
    },
    happened: {
      period: !startsNext && start <= s.today ? { from: start, to: s.today } : null,
      incomeCents: sum(hIncome),
      incomeCount: hIncome.length,
      expenseCents: sum(hExpense),
      expenseCount: hExpense.length,
      recurringExpenseCount: hExpense.filter((e) => e.source === 'recurring').length,
    },
    upcoming: {
      period: !startsNext && s.today < to ? { from: addDays(s.today, 1), to } : null,
      incomeCents: sum(fIncome) + sum(fRecurringIncome),
      expenseCents: sum(fExpense) + sum(fRecurring),
      futureIncome: { totalCents: sum(fIncome), count: fIncome.length, items: fIncome.map(tx) },
      futureExpenses: {
        totalCents: sum(fExpense),
        count: fExpense.length,
        items: fExpense.map(tx),
      },
      recurring: {
        totalCents: sum(fRecurring),
        count: fRecurring.length,
        items: fRecurring.map(recurringItem),
      },
      recurringIncome: {
        totalCents: sum(fRecurringIncome),
        count: fRecurringIncome.length,
        items: fRecurringIncome.map(recurringItem),
      },
    },
    lowest: { date: lowest.date, balanceCents: lowest.balanceCents },
    recoversOn,
  };

  // Próximo mês (revisão de 2026-11-29 do ADR 0028): veio = fim do corrente + o que tem data nele.
  const nextMonth = monthOf(addDays(to, 1));
  const nextRange = monthRange(nextMonth);
  const nextEvents = [...(s.nextEvents ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const nIncome = nextEvents.filter((e) => e.kind === 'income' && e.source !== 'recurring');
  const nRecurringIncome = nextEvents.filter(
    (e) => e.kind === 'income' && e.source === 'recurring',
  );
  const nExpense = nextEvents.filter((e) => e.kind === 'expense' && e.source !== 'recurring');
  const nRecurring = nextEvents.filter((e) => e.kind === 'expense' && e.source === 'recurring');
  const nextIncomeCents = sum(nIncome) + sum(nRecurringIncome);
  const nextExpenseCents = sum(nExpense) + sum(nRecurring);
  const nextClosing = closing + nextIncomeCents - nextExpenseCents;
  const next: NonNullable<BalanceStatusDto['next']> = {
    month: nextMonth,
    period: {
      from: s.countedFrom > nextRange.from ? s.countedFrom : nextRange.from,
      to: nextRange.to,
    },
    carryInCents: closing,
    incomeCents: nextIncomeCents,
    launchedIncomeCents: sum(nIncome),
    expenseCents: nextExpenseCents,
    launchedExpenseCents: sum(nExpense),
    monthResultCents: nextIncomeCents - nextExpenseCents,
    closingCents: nextClosing,
    hasIncome: nextIncomeCents > 0,
    income: { totalCents: sum(nIncome), count: nIncome.length, items: nIncome.map(tx) },
    expenses: { totalCents: sum(nExpense), count: nExpense.length, items: nExpense.map(tx) },
    recurring: {
      totalCents: sum(nRecurring),
      count: nRecurring.length,
      items: nRecurring.map(recurringItem),
    },
    recurringIncome: {
      totalCents: sum(nRecurringIncome),
      count: nRecurringIncome.length,
      items: nRecurringIncome.map(recurringItem),
    },
  };

  return {
    today: s.today,
    month,
    empty: false,
    startingPoint: s.startingPoint ?? null,
    countedFrom: s.countedFrom,
    current,
    next,
    months: (
      [
        ...(s.previousMonths ?? []),
        {
          month,
          carryInCents: s.carryInCents,
          carryInSource: s.carryInSource,
          incomeCents,
          expenseCents,
          closingCents: closing,
          status: 'current',
          hasIncome,
        },
        {
          month: nextMonth,
          carryInCents: closing,
          carryInSource: 'previous_month',
          incomeCents: nextIncomeCents,
          expenseCents: nextExpenseCents,
          closingCents: nextClosing,
          status: 'next',
          hasIncome: nextIncomeCents > 0,
        },
      ] satisfies MonthInput[]
    ).map(withResult),
    daily,
  };
}

// ─── Cenários ─────────────────────────────────────────────────────────────────────────────

/** Ponto de partida do exemplo do design: R$ 1.850,00 no fim de outubro. */
export const STARTING_POINT_OCT: StartingBalanceDto = {
  date: '2026-10-31',
  amountCents: 185000,
  updatedAt: '2026-11-01T12:00:00.000Z',
};

const NOVEMBER: MonthInput = {
  month: '2026-11',
  carryInCents: 185000,
  carryInSource: 'starting_point',
  incomeCents: 1200000,
  expenseCents: 2024553,
  closingCents: -639553,
  status: 'past',
  hasIncome: true,
};

/** Gastos do dia a dia de 1 a 8/12 (9 lançamentos, 1 recorrente): −R$ 894,60. */
const DECEMBER_SO_FAR: StatusEvent[] = [
  { date: '2026-12-01', kind: 'income', cents: 18000, label: 'Venda de livros' },
  { date: '2026-12-03', kind: 'expense', cents: 2190, label: 'Spotify', source: 'recurring' },
  ...[1, 2, 3, 4, 5, 6, 7].map((i): StatusEvent => ({
    date: `2026-12-0${String(i + 1)}`,
    kind: 'expense',
    cents: 12467,
    label: `Mercado ${String(i)}`,
  })),
  { date: '2026-12-08', kind: 'expense', cents: 1, label: 'Ajuste' },
];

/**
 * Negativo que volta ao positivo (o exemplo do design): hoje 8/12, saldo −R$ 7.110,13; mais
 * baixo −R$ 10.298,83 em 14/12; salário em 15/12; fecha em R$ 801,48.
 */
export function recoversScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-08',
    carryInCents: -639553,
    carryInSource: 'previous_month',
    startingPoint: STARTING_POINT_OCT,
    countedFrom: '2026-11-01',
    previousMonths: [NOVEMBER],
    events: [
      ...DECEMBER_SO_FAR,
      { date: '2026-12-10', kind: 'expense', cents: 240000, label: 'Aluguel', source: 'recurring' },
      { date: '2026-12-10', kind: 'expense', cents: 12990, label: 'Academia', source: 'recurring' },
      { date: '2026-12-10', kind: 'expense', cents: 31300, label: 'Notebook (4/10)' },
      { date: '2026-12-12', kind: 'expense', cents: 5590, label: 'Netflix', source: 'recurring' },
      { date: '2026-12-14', kind: 'expense', cents: 28990, label: 'Geladeira (6/10)' },
      { date: '2026-12-15', kind: 'income', cents: 1200000, label: 'Salário' },
      {
        date: '2026-12-20',
        kind: 'expense',
        cents: 6499,
        label: 'Plano de celular',
        source: 'recurring',
      },
      { date: '2026-12-22', kind: 'expense', cents: 13330, label: 'Tênis de corrida (2/3)' },
      {
        date: '2026-12-28',
        kind: 'expense',
        cents: 31240,
        label: 'Seguro do carro',
        source: 'recurring',
      },
      {
        date: '2026-12-31',
        kind: 'expense',
        cents: 38900,
        label: 'Curso de inglês',
        source: 'recurring',
      },
    ],
  });
}

/** Mês sem receita lançada (hoje 1º/12): o mais baixo é o próprio fim do mês. */
export function noIncomeScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-01',
    carryInCents: -639553,
    carryInSource: 'previous_month',
    startingPoint: STARTING_POINT_OCT,
    countedFrom: '2026-11-01',
    previousMonths: [NOVEMBER],
    events: [
      { date: '2026-12-01', kind: 'expense', cents: 43390, label: 'Mercado' },
      { date: '2026-12-10', kind: 'expense', cents: 240000, label: 'Aluguel', source: 'recurring' },
      { date: '2026-12-14', kind: 'expense', cents: 28990, label: 'Geladeira (6/10)' },
      {
        date: '2026-12-31',
        kind: 'expense',
        cents: 38900,
        label: 'Curso de inglês',
        source: 'recurring',
      },
    ],
  });
}

/** Sempre positivo (começa no próprio mês, sem ponto de partida). */
export function positiveScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-09',
    carryInCents: 0,
    carryInSource: 'none',
    countedFrom: '2026-12-01',
    events: [
      { date: '2026-12-01', kind: 'income', cents: 500000, label: 'Salário' },
      { date: '2026-12-05', kind: 'expense', cents: 120000, label: 'Mercado' },
      { date: '2026-12-10', kind: 'expense', cents: 240000, label: 'Aluguel', source: 'recurring' },
      { date: '2026-12-20', kind: 'income', cents: 80000, label: 'Freela' },
    ],
  });
}

/** Sem nenhum lançamento pessoal, ponto de partida nem recorrente. */
export function emptyScenario(): BalanceStatusDto {
  return {
    today: '2026-12-08',
    month: '2026-12',
    empty: true,
    startingPoint: null,
    countedFrom: null,
    current: null,
    next: null,
    months: [],
    daily: [],
  };
}

// ─── Pior caso (break-ui) ─────────────────────────────────────────────────────────────────

/** Limite de itens por lista do "ainda vai acontecer" (`BALANCE_STATUS_ITEMS_LIMIT` da API). */
const API_ITEMS_LIMIT = 100;

/** Descrição no teto do contrato (200 caracteres, `descriptionSchema`) — plausível, sem espaço raro. */
const LONG_DESCRIPTION =
  'Financiamento do apartamento na planta — Construtora Wiśniewska & Kowalczyk Empreendimentos Imobiliários Ltda., contrato 2026/000123-45, bloco B, unidade 1204, vaga 37 (37/120)';

/**
 * Pior caso realista: ponto de partida há quase 7 anos devendo −R$ 1.234.567,89 (83 meses na
 * tabela, alguns sem receita), mês corrente que fecha em −R$ 1.234.567,89, descrições no teto de
 * 200 caracteres, um nome de uma letra, e 130 gastos com data marcada (a API manda só 100 itens).
 */
export function worstCaseScenario(): BalanceStatusDto {
  const startingPoint: StartingBalanceDto = {
    date: '2020-01-31',
    amountCents: -123_456_789,
    updatedAt: '2026-11-01T12:00:00.000Z',
  };
  const previousMonths: MonthInput[] = [];
  let carry = startingPoint.amountCents;
  for (let m = '2020-02'; m < '2026-12';) {
    const k = previousMonths.length;
    const noIncome = k % 9 === 4;
    const incomeCents = noIncome ? 0 : 1_850_000 + ((k * 37_113) % 900_000);
    const expenseCents = 1_790_000 + ((k * 51_977) % 1_100_000);
    const closingCents = carry + incomeCents - expenseCents;
    previousMonths.push({
      month: m,
      carryInCents: carry,
      carryInSource: k === 0 ? 'starting_point' : 'previous_month',
      incomeCents,
      expenseCents,
      closingCents,
      status: 'past',
      hasIncome: !noIncome,
    });
    carry = closingCents;
    const [y, mo] = m.split('-').map(Number) as [number, number];
    m = mo === 12 ? `${String(y + 1)}-01` : `${String(y)}-${String(mo + 1).padStart(2, '0')}`;
  }

  const upcomingExpenses: StatusEvent[] = Array.from({ length: 130 }, (_, i) => ({
    date: `2026-12-${String(9 + (i % 23)).padStart(2, '0')}`,
    kind: 'expense',
    cents: 1_990 + ((i * 7_919) % 250_000),
    label:
      i === 0
        ? LONG_DESCRIPTION
        : i === 1
          ? 'X'
          : i === 2
            ? 'Assinatura anual do serviço de armazenamento em nuvem para a família toda'
            : `Parcela ${String(i)}`,
  }));
  const events: StatusEvent[] = [
    { date: '2026-12-01', kind: 'income', cents: 234_567_890, label: 'Venda do apartamento' },
    { date: '2026-12-02', kind: 'expense', cents: 2_190, label: 'Spotify', source: 'recurring' },
    {
      date: '2026-12-10',
      kind: 'expense',
      cents: 198_765_432,
      label: LONG_DESCRIPTION,
      source: 'recurring',
    },
    { date: '2026-12-11', kind: 'expense', cents: 5_590, label: 'N', source: 'recurring' },
    { date: '2026-12-20', kind: 'income', cents: 12_345_678, label: LONG_DESCRIPTION },
    ...upcomingExpenses,
  ];
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
  // Ajuste para o mês fechar exatamente em −R$ 1.234.567,89.
  const delta = sorted.reduce((acc, e) => acc + (e.kind === 'income' ? e.cents : -e.cents), 0);
  const adjust = -123_456_789 - (carry + delta);
  sorted.push({
    date: '2026-12-31',
    kind: adjust >= 0 ? 'income' : 'expense',
    cents: Math.abs(adjust),
    label: 'Ajuste',
  });

  // Próximo mês (janeiro de 2027): 130 gastos lançados (a API manda 100), recorrentes com nome
  // no teto e uma receita de milhão — o resultado sobra, mas o fim continua negativo (a frase).
  const nextEvents: StatusEvent[] = [
    { date: '2027-01-05', kind: 'income', cents: 345_678_901, label: LONG_DESCRIPTION },
    { date: '2027-01-02', kind: 'expense', cents: 2_190, label: 'Spotify', source: 'recurring' },
    {
      date: '2027-01-10',
      kind: 'expense',
      cents: 198_765_432,
      label: LONG_DESCRIPTION,
      source: 'recurring',
    },
    { date: '2027-01-11', kind: 'expense', cents: 5_590, label: 'N', source: 'recurring' },
    ...Array.from({ length: 130 }, (_, i): StatusEvent => ({
      date: `2027-01-${String(1 + (i % 31)).padStart(2, '0')}`,
      kind: 'expense',
      cents: 1_990 + ((i * 6_133) % 250_000),
      label: i === 0 ? LONG_DESCRIPTION : i === 1 ? 'X' : `Parcela de janeiro ${String(i)}`,
    })),
  ];

  const status = buildBalanceStatus({
    today: '2026-12-08',
    carryInCents: carry,
    carryInSource: 'previous_month',
    startingPoint,
    countedFrom: '2020-02-01',
    previousMonths,
    events: sorted,
    nextEvents,
  });
  // A API manda no máximo 100 itens por lista (o `count` e o total são do conjunto inteiro).
  const cur = status.current;
  if (cur) {
    cur.income.items = cur.income.items.slice(0, API_ITEMS_LIMIT);
    cur.expenses.items = cur.expenses.items.slice(0, API_ITEMS_LIMIT);
  }
  const up = status.current?.upcoming;
  if (up) {
    up.futureExpenses.items = up.futureExpenses.items.slice(0, API_ITEMS_LIMIT);
    up.futureIncome.items = up.futureIncome.items.slice(0, API_ITEMS_LIMIT);
    up.recurring.items = up.recurring.items.slice(0, API_ITEMS_LIMIT);
  }
  const next = status.next;
  if (next) {
    next.income.items = next.income.items.slice(0, API_ITEMS_LIMIT);
    next.expenses.items = next.expenses.items.slice(0, API_ITEMS_LIMIT);
    next.recurring.items = next.recurring.items.slice(0, API_ITEMS_LIMIT);
  }
  return status;
}

/**
 * Um mês só, no último dia: o primeiro lançamento é de hoje (31/12), sem ponto de partida —
 * série de um ponto, nada "ainda vai acontecer", tabela de uma linha.
 */
export function singleDayScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-31',
    carryInCents: 0,
    carryInSource: 'none',
    countedFrom: '2026-12-31',
    events: [{ date: '2026-12-31', kind: 'expense', cents: 4_500, label: 'iFood' }],
  });
}

// ─── Próximo mês (revisão de 2026-11-29 do ADR 0028) ──────────────────────────────────────

/** Os 7 recorrentes do usuário (R$ 3.574,50 por mês), com as datas do mês `ym`. */
function recurringOf(ym: string): StatusEvent[] {
  const r = (day: number, cents: number, label: string): StatusEvent => ({
    date: `${ym}-${String(day).padStart(2, '0')}`,
    kind: 'expense',
    cents,
    label,
    source: 'recurring',
  });
  return [
    r(3, 2_190, 'Spotify'),
    r(10, 240_000, 'Aluguel'),
    r(10, 12_990, 'Academia'),
    r(12, 5_590, 'Netflix'),
    r(15, 51_281, 'Plano de saúde'),
    r(20, 6_499, 'Plano de celular'),
    r(Number(monthRange(ym).to.slice(8)), 38_900, 'Curso de inglês'),
  ];
}

const SEP_OCT: MonthInput[] = [
  {
    month: '2026-09',
    carryInCents: 231_590,
    carryInSource: 'previous_month',
    incomeCents: 1_200_000,
    expenseCents: 1_349_550,
    closingCents: 82_040,
    status: 'past',
    hasIncome: true,
  },
  {
    month: '2026-10',
    carryInCents: 82_040,
    carryInSource: 'previous_month',
    incomeCents: 1_200_000,
    expenseCents: 1_406_058,
    closingCents: -124_018,
    status: 'past',
    hasIncome: true,
  },
];

/**
 * Novembro do usuário (hoje 29/11): veio −R$ 1.240,18 de outubro, receitas R$ 12.613,47, gastos
 * lançados R$ 17.379,82 (16, 6 deles recorrentes), Curso de inglês 30/11 ainda vai cair: resultado
 * −R$ 5.155,35 e fim −R$ 6.395,53; mais baixo −R$ 6.620,00 em 27/11; hoje −R$ 6.006,53.
 */
const NOVEMBER_USER: StatusEvent[] = [
  { date: '2026-11-02', kind: 'expense', cents: 45_000, label: 'Mercado' },
  ...recurringOf('2026-11').filter((e) => e.label !== 'Curso de inglês'),
  { date: '2026-11-04', kind: 'expense', cents: 8_990, label: 'Farmácia' },
  { date: '2026-11-05', kind: 'income', cents: 1_200_000, label: 'Salário' },
  { date: '2026-11-09', kind: 'expense', cents: 51_230, label: 'Mercado' },
  { date: '2026-11-10', kind: 'expense', cents: 31_300, label: 'Notebook (3/10)' },
  { date: '2026-11-14', kind: 'expense', cents: 18_400, label: 'Restaurante' },
  { date: '2026-11-14', kind: 'expense', cents: 28_990, label: 'Geladeira (5/10)' },
  { date: '2026-11-18', kind: 'expense', cents: 25_000, label: 'Combustível' },
  { date: '2026-11-22', kind: 'expense', cents: 13_330, label: 'Tênis de corrida (1/3)' },
  { date: '2026-11-23', kind: 'expense', cents: 39_812, label: 'Mercado' },
  { date: '2026-11-27', kind: 'expense', cents: 1_157_380, label: 'Viagem de fim de ano' },
  { date: '2026-11-28', kind: 'income', cents: 61_347, label: 'Reembolso do plano' },
  {
    date: '2026-11-30',
    kind: 'expense',
    cents: 38_900,
    label: 'Curso de inglês',
    source: 'recurring',
  },
];

/**
 * Dezembro do usuário: receitas R$ 12.999,84 (Salário 05/12, Freela 18/12), gastos lançados
 * R$ 3.398,30 (4), recorrentes R$ 3.574,50 (7) → resultado +R$ 6.027,04, fim −R$ 368,49.
 */
const DECEMBER_USER: StatusEvent[] = [
  { date: '2026-12-01', kind: 'expense', cents: 180_000, label: 'Presentes' },
  { date: '2026-12-05', kind: 'income', cents: 1_200_000, label: 'Salário' },
  { date: '2026-12-10', kind: 'expense', cents: 31_300, label: 'Notebook (4/10)' },
  { date: '2026-12-14', kind: 'expense', cents: 28_990, label: 'Geladeira (6/10)' },
  { date: '2026-12-18', kind: 'income', cents: 99_984, label: 'Freela' },
  { date: '2026-12-22', kind: 'expense', cents: 99_540, label: 'Passagem de ônibus' },
  ...recurringOf('2026-12'),
];

/** Dezembro como próximo mês, com os números reais do usuário (hoje 29/11/2026). */
export function decemberNextScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-11-29',
    carryInCents: -124_018,
    carryInSource: 'previous_month',
    countedFrom: '2026-03-12',
    previousMonths: SEP_OCT,
    events: NOVEMBER_USER,
    nextEvents: DECEMBER_USER,
  });
}

/**
 * Próximo mês sem receita (hoje 02/12/2026, antes da 1ª cobrança de dezembro): dezembro fecha em
 * −R$ 368,49; janeiro sem receita, gastos lançados R$ 2.894,09, recorrentes R$ 3.574,50 →
 * resultado −R$ 6.468,59, fim −R$ 6.837,08.
 */
export function januaryNoIncomeScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-02',
    carryInCents: -639_553,
    carryInSource: 'previous_month',
    countedFrom: '2026-03-12',
    previousMonths: [
      ...SEP_OCT,
      {
        month: '2026-11',
        carryInCents: -124_018,
        carryInSource: 'previous_month',
        incomeCents: 1_261_347,
        expenseCents: 1_776_882,
        closingCents: -639_553,
        status: 'past',
        hasIncome: true,
      },
    ],
    events: DECEMBER_USER,
    nextEvents: [
      { date: '2027-01-10', kind: 'expense', cents: 31_300, label: 'Notebook (5/10)' },
      { date: '2027-01-14', kind: 'expense', cents: 28_990, label: 'Geladeira (7/10)' },
      { date: '2027-01-20', kind: 'expense', cents: 229_119, label: 'IPVA 2027 (1/3)' },
      ...recurringOf('2027-01'),
    ],
  });
}

/**
 * Tudo começa no próximo mês (hoje 29/11): o 1º lançamento pessoal é uma parcela de 03/12 —
 * novembro aparece zerado e dezembro traz os números.
 */
export function startsNextMonthScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-11-29',
    carryInCents: 0,
    carryInSource: 'none',
    countedFrom: '2026-12-03',
    events: [],
    nextEvents: [
      { date: '2026-12-03', kind: 'expense', cents: 28_990, label: 'Geladeira (1/10)' },
      { date: '2026-12-12', kind: 'expense', cents: 5_590, label: 'Netflix', source: 'recurring' },
      { date: '2026-12-15', kind: 'income', cents: 500_000, label: 'Salário' },
    ],
  });
}

/**
 * Salário fixo como receita recorrente (revisão 2026-12-01 do ADR 0027): o mesmo exemplo do
 * `recoversScenario`, mas o salário de 15/12 ainda não foi gerado (receita prevista) e o de
 * janeiro já aparece no próximo mês, junto de um freela lançado.
 */
export function recurringIncomeScenario(): BalanceStatusDto {
  return buildBalanceStatus({
    today: '2026-12-08',
    carryInCents: -639553,
    carryInSource: 'previous_month',
    startingPoint: STARTING_POINT_OCT,
    countedFrom: '2026-11-01',
    previousMonths: [NOVEMBER],
    events: [
      ...DECEMBER_SO_FAR,
      { date: '2026-12-10', kind: 'expense', cents: 240000, label: 'Aluguel', source: 'recurring' },
      { date: '2026-12-15', kind: 'income', cents: 1200000, label: 'Salário', source: 'recurring' },
    ],
    nextEvents: [
      { date: '2027-01-10', kind: 'expense', cents: 240000, label: 'Aluguel', source: 'recurring' },
      { date: '2027-01-15', kind: 'income', cents: 1200000, label: 'Salário', source: 'recurring' },
      { date: '2027-01-20', kind: 'income', cents: 150000, label: 'Freela' },
    ],
  });
}
