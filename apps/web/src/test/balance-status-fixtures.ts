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
  /** `recurring`: cobrança de recorrente (no futuro, ainda não gerada; no passado, gerada). */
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
  /** Meses fechados antes do corrente (em ordem). */
  previousMonths?: readonly BalanceMonthDto[];
}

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

/** Monta o DTO a partir dos lançamentos do mês (série dia a dia, mais baixo, volta…). */
export function buildBalanceStatus(s: StatusScenario): BalanceStatusDto {
  const month = monthOf(s.today);
  const { from, to } = monthRange(month);
  const start = s.countedFrom > from ? s.countedFrom : from;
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
  const fIncome = upcoming.filter((e) => e.kind === 'income');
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
    hasIncome,
    happened: {
      period: start <= s.today ? { from: start, to: s.today } : null,
      incomeCents: sum(hIncome),
      incomeCount: hIncome.length,
      expenseCents: sum(hExpense),
      expenseCount: hExpense.length,
      recurringExpenseCount: hExpense.filter((e) => e.source === 'recurring').length,
    },
    upcoming: {
      period: s.today < to ? { from: addDays(s.today, 1), to } : null,
      incomeCents: sum(fIncome),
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
        items: fRecurring.map((e, i) => ({
          recurringId: `0193a000-0000-7000-8000-a${String(i + 1).padStart(11, '0')}`,
          description: e.label,
          category: category('Assinaturas', 'expense'),
          bank: 'nubank' as const,
          chargeOn: e.date,
          amountCents: e.cents,
        })),
      },
    },
    lowest: { date: lowest.date, balanceCents: lowest.balanceCents },
    recoversOn,
  };

  return {
    today: s.today,
    month,
    empty: false,
    startingPoint: s.startingPoint ?? null,
    countedFrom: s.countedFrom,
    current,
    months: [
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
    ],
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

const NOVEMBER: BalanceMonthDto = {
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
  const previousMonths: BalanceMonthDto[] = [];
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

  const status = buildBalanceStatus({
    today: '2026-12-08',
    carryInCents: carry,
    carryInSource: 'previous_month',
    startingPoint,
    countedFrom: '2020-02-01',
    previousMonths,
    events: sorted,
  });
  // A API manda no máximo 100 itens por lista (o `count` e o total são do conjunto inteiro).
  const up = status.current?.upcoming;
  if (up) {
    up.futureExpenses.items = up.futureExpenses.items.slice(0, API_ITEMS_LIMIT);
    up.futureIncome.items = up.futureIncome.items.slice(0, API_ITEMS_LIMIT);
    up.recurring.items = up.recurring.items.slice(0, API_ITEMS_LIMIT);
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
