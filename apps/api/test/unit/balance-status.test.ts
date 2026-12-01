/**
 * "Status financeiro" (ADR 0028) — domínio e caso de uso com repositórios em memória: o exemplo
 * aprovado no design (PDF de opções, fora do repositório: veio −R$ 6.395,53, hoje
 * −R$ 7.110,13, fim de dezembro R$ 801,48, mais baixo −R$ 10.298,83 em 14/12, volta ao positivo
 * 15/12), mês curto, ponto de partida (fim do dia; no mês corrente; hoje = último dia),
 * recorrente já gerado não duplica, parcela futura (mês seguinte não entra), cobrança de hoje
 * antes da rotina, vazio, privacidade (casal e outra pessoa nunca entram) e validações.
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import type { Clock } from '../../src/application/ports/system.js';
import { DeleteAccount } from '../../src/application/use-cases/account/delete-account.js';
import { GetBalanceStatus } from '../../src/application/use-cases/balance-status/get-balance-status.js';
import {
  DeleteStartingBalance,
  GetStartingBalance,
  SetStartingBalance,
} from '../../src/application/use-cases/balance-status/starting-balance.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { effectiveChargeDate } from '../../src/domain/balance-status.js';
import { CivilDate, YearMonth } from '../../src/domain/civil-date.js';
import { ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { Money } from '../../src/domain/money.js';
import { RecurringExpense } from '../../src/domain/recurring-expense.js';
import { StartingBalance } from '../../src/domain/starting-balance.js';
import { Transaction, type Installment } from '../../src/domain/transaction.js';
import { InMemoryStore } from '../support/in-memory.js';

const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };
const d = (iso: string) => CivilDate.parse(iso);

function clockAt(iso: string, time = '12:00'): Clock & { at(iso: string, time?: string): void } {
  let now = new Date(`${iso}T${time}:00-03:00`);
  return {
    now: () => now,
    at: (next, t = '12:00') => {
      now = new Date(`${next}T${t}:00-03:00`);
    },
  };
}

async function setup(today: string, time = '12:00') {
  const store = new InMemoryStore();
  for (const [id, name] of [
    ['sandro', 'Sandro'],
    ['laura', 'Laura'],
    ['ana', 'Ana'],
  ] as const) {
    store.users.set(id, { id, email: `${id}@exemplo.com`, displayName: name });
  }
  store.households.set(
    'casa',
    Household.create({
      id: 'casa',
      name: 'Casa',
      ownerId: 'sandro',
      now: new Date('2026-08-01'),
    }).addMember('laura', new Date('2026-08-02')),
  );
  const seed = new SeedDefaultCategories(store);
  for (const s of [sandro, laura, ana])
    await seed.execute(s, { kind: 'personal', ownerId: s.userId });
  await seed.execute(sandro, { kind: 'household', householdId: 'casa' });
  const cat = (owner: string, key: string) => {
    const c = store.categories.find(
      (x) =>
        x.systemKey === key &&
        (owner === 'casa'
          ? x.context.kind === 'household'
          : x.context.kind === 'personal' && x.context.ownerId === owner),
    );
    if (!c) throw new Error(key);
    return c.id;
  };
  let seq = 0;
  const tx = (
    owner: string,
    cents: number,
    date: string,
    extra: {
      description?: string;
      installment?: Installment;
      recurringId?: string;
    } = {},
  ) => {
    const type = cents > 0 ? 'income' : 'expense';
    store.transactions.push(
      Transaction.restore({
        id: `tx-${String(++seq).padStart(4, '0')}`,
        context: { kind: 'personal', ownerId: owner },
        type,
        amount: Money.ofCents(Math.abs(cents)),
        occurredOn: d(date),
        description: extra.description ?? (type === 'income' ? 'Receita' : 'Gasto'),
        paymentMethod: null,
        bank: 'nubank',
        categoryId: cat(owner, type === 'income' ? 'salary' : 'other'),
        paidByUserId: null,
        createdByUserId: owner,
        installment: extra.installment ?? null,
        recurrence: extra.recurringId
          ? { recurringId: extra.recurringId, month: d(date).yearMonth }
          : null,
      }),
    );
  };
  const householdTx = (cents: number, date: string) =>
    store.transactions.push(
      Transaction.restore({
        id: `tx-${String(++seq).padStart(4, '0')}`,
        context: { kind: 'household', householdId: 'casa' },
        type: 'expense',
        amount: Money.ofCents(cents),
        occurredOn: d(date),
        description: 'Mercado do casal',
        paymentMethod: null,
        bank: null,
        categoryId: cat('casa', 'groceries'),
        paidByUserId: 'sandro',
        createdByUserId: 'sandro',
        installment: null,
      }),
    );
  const recurring = (
    owner: string,
    id: string,
    description: string,
    cents: number,
    day: number,
    nextChargeOn: string,
    lastChargedOn: string | null = null,
    type: 'expense' | 'income' = 'expense',
  ) =>
    store.recurring.push(
      RecurringExpense.restore({
        id,
        context: { kind: 'personal', ownerId: owner },
        type,
        description,
        amount: Money.ofCents(cents),
        categoryId: cat(owner, type === 'income' ? 'salary' : 'subscriptions'),
        paymentMethod: null,
        bank: 'nubank',
        dayOfMonth: day,
        startsOn: d('2026-09-01'),
        createdOn: d('2026-09-01'),
        nextChargeOn: d(nextChargeOn),
        lastChargedOn: lastChargedOn ? d(lastChargedOn) : null,
        generatedCount: lastChargedOn ? 3 : 0,
        createdByUserId: owner,
        canceledAt: null,
        createdAt: new Date('2026-09-01T12:00:00Z'),
      }),
    );
  const clock = clockAt(today, time);
  const startingPoint = (owner: string, date: string, cents: number) =>
    store.startingBalances.set(
      owner,
      StartingBalance.create({
        ownerId: owner,
        date: d(date),
        amountCents: cents,
        today: d('2027-12-31'),
        now: new Date(),
      }),
    );
  const status = new GetBalanceStatus(store, clock);
  return { store, clock, tx, householdTx, recurring, startingPoint, status, cat };
}

/** Dados do design aprovado (hoje = terça, 08/12/2026), Sandro. */
async function designExample(today = '2026-12-08', time = '12:00') {
  const s = await setup(today, time);
  // Outubro fechou em R$ 1.850,00 (ponto de partida); novembro: +12.000,00 −20.245,53.
  s.startingPoint('sandro', '2026-10-31', 185_000);
  s.tx('sandro', 1_200_000, '2026-11-05', { description: 'Salário' });
  s.tx('sandro', -2_024_553, '2026-11-20', { description: 'Cartão e contas' });
  // Dezembro até hoje.
  for (const [day, desc, cents] of [
    [1, 'Mercado', -28_740],
    [2, 'Combustível', -21_000],
    [4, 'iFood', -6_280],
    [5, 'Farmácia', -4_890],
    [5, 'Venda no Enjoei', 18_000],
    [6, 'Padaria', -3_120],
    [7, 'Uber', -2_760],
    [8, 'Mercado', -15_890],
    [8, 'iFood', -4_590],
  ] as const) {
    s.tx('sandro', cents, `2026-12-${String(day).padStart(2, '0')}`, { description: desc });
  }
  // Spotify: recorrente já gerado no dia 3 (cursor em janeiro) — não pode contar 2×.
  s.recurring('sandro', 'rec-spotify', 'Spotify', 2_190, 3, '2027-01-03', '2026-12-03');
  s.tx('sandro', -2_190, '2026-12-03', { description: 'Spotify', recurringId: 'rec-spotify' });
  // Recorrentes ainda não gerados em dezembro.
  s.recurring('sandro', 'rec-aluguel', 'Aluguel', 240_000, 10, '2026-12-10', '2026-11-10');
  s.recurring('sandro', 'rec-academia', 'Academia', 12_990, 10, '2026-12-10', '2026-11-10');
  s.recurring('sandro', 'rec-netflix', 'Netflix', 5_590, 12, '2026-12-12', '2026-11-12');
  s.recurring('sandro', 'rec-celular', 'Plano de celular', 6_499, 20, '2026-12-20', '2026-11-20');
  s.recurring('sandro', 'rec-seguro', 'Seguro do carro', 31_240, 28, '2026-12-28', '2026-11-28');
  s.recurring('sandro', 'rec-curso', 'Curso de inglês', 38_900, 31, '2026-12-31', '2026-11-30');
  // Salário lançado com data futura e parcelas (inclusive as de janeiro em diante).
  s.tx('sandro', 1_200_000, '2026-12-15', { description: 'Salário' });
  const parcels: [string, number, number, number, number][] = [
    ['Notebook', 31_300, 10, 4, 10],
    ['Geladeira', 28_990, 14, 6, 10],
    ['Tênis de corrida', 13_330, 22, 2, 3],
  ];
  for (const [name, cents, day, from, total] of parcels) {
    for (let n = from; n <= total; n++) {
      const date = d(`2026-12-${String(day).padStart(2, '0')}`).addMonths(n - from);
      s.tx('sandro', -cents, date.toString(), {
        description: `${name} (${String(n)}/${String(total)})`,
        installment: { groupId: `g-${name}`, number: n, total },
      });
    }
  }
  // Ruído que NUNCA pode entrar: casal (inteiro e metade) e dados da Laura.
  s.householdTx(50_001, '2026-12-05');
  s.householdTx(30_000, '2026-11-12');
  s.tx('laura', 999_999, '2026-12-02');
  s.tx('laura', -123_456, '2026-11-03');
  s.recurring('laura', 'rec-laura', 'Academia Laura', 9_900, 9, '2026-12-09');
  return s;
}

describe('exemplo do design (gen-status-financeiro.mjs)', () => {
  it('veio de novembro, hoje, fim do mês, mais baixo e volta ao positivo', async () => {
    const { status } = await designExample();
    const r = await status.execute(sandro);
    expect(r.empty).toBe(false);
    expect(r.today.toString()).toBe('2026-12-08');
    expect(r.countedFrom?.toString()).toBe('2026-11-01');
    const c = r.current;
    if (!c) throw new Error('current');
    expect(c).toMatchObject({
      carryInCents: -639_553,
      carryInSource: 'previous_month',
      todayBalanceCents: -711_013,
      closingCents: 80_148,
      incomeCents: 1_218_000,
      expenseCents: 89_460 + 73_620 + 335_219,
      hasIncome: true,
    });
    expect(c.lowest.date.toString()).toBe('2026-12-14');
    expect(c.lowest.balanceCents).toBe(-1_029_883);
    expect(c.recoversOn?.toString()).toBe('2026-12-15');
    // Conta aberta: veio + já aconteceu + ainda vai acontecer = fim do mês.
    expect(
      c.carryInCents +
        c.happened.incomeCents -
        c.happened.expenseCents +
        c.upcoming.incomeCents -
        c.upcoming.expenseCents,
    ).toBe(c.closingCents);
  });

  it('quebra: já aconteceu e ainda vai acontecer, com listas', async () => {
    const { status } = await designExample();
    const c = (await status.execute(sandro)).current;
    if (!c) throw new Error('current');
    expect(c.happened).toMatchObject({
      incomeCents: 18_000,
      incomeCount: 1,
      expenseCents: 89_460,
      expenseCount: 9,
      recurringExpenseCount: 1,
    });
    expect(c.happened.period?.start.toString()).toBe('2026-12-01');
    expect(c.happened.period?.end.toString()).toBe('2026-12-08');
    expect(c.upcoming.period?.start.toString()).toBe('2026-12-09');
    expect(c.upcoming.period?.end.toString()).toBe('2026-12-31');
    expect(c.upcoming.incomeCents).toBe(1_200_000);
    expect(c.upcoming.expenseCents).toBe(73_620 + 335_219);
    expect(c.upcoming.futureIncome).toMatchObject({ totalCents: 1_200_000, count: 1 });
    // Mês inteiro: a receita que já entrou (dia 5) e a com data futura (dia 15).
    expect(c.income).toMatchObject({ totalCents: 1_218_000, count: 2 });
    expect(c.income.items.map((i) => i.transaction.props.description)).toEqual([
      'Venda no Enjoei',
      'Salário',
    ]);
    expect(c.launchedExpenseCents).toBe(89_460 + 73_620);
    expect(c.expenses).toMatchObject({ totalCents: 89_460 + 73_620, count: 12 });
    expect(c.upcoming.futureIncome.items.map((i) => i.transaction.props.description)).toEqual([
      'Salário',
    ]);
    expect(c.upcoming.futureExpenses).toMatchObject({ totalCents: 73_620, count: 3 });
    expect(c.upcoming.futureExpenses.items.map((i) => i.transaction.props.description)).toEqual([
      'Notebook (4/10)',
      'Geladeira (6/10)',
      'Tênis de corrida (2/3)',
    ]);
    // Recorrentes não gerados: o Spotify (já gerado) não aparece; mês de 31 dias → dia 31.
    expect(c.upcoming.recurring.totalCents).toBe(335_219);
    expect(
      c.upcoming.recurring.items.map(
        (i) => `${i.chargeOn.toString()} ${i.recurring.props.description}`,
      ),
    ).toEqual([
      '2026-12-10 Academia',
      '2026-12-10 Aluguel',
      '2026-12-12 Netflix',
      '2026-12-20 Plano de celular',
      '2026-12-28 Seguro do carro',
      '2026-12-31 Curso de inglês',
    ]);
  });

  it('tabela mês a mês até o próximo mês (parcelas de fevereiro em diante não entram)', async () => {
    const { status } = await designExample();
    const r = await status.execute(sandro);
    expect(
      r.months.map((m) => ({
        month: m.month.toString(),
        carryInCents: m.carryInCents,
        carryInSource: m.carryInSource,
        incomeCents: m.incomeCents,
        expenseCents: m.expenseCents,
        closingCents: m.closingCents,
        status: m.status,
        hasIncome: m.hasIncome,
      })),
    ).toEqual([
      {
        month: '2026-11',
        carryInCents: 185_000,
        carryInSource: 'starting_point',
        incomeCents: 1_200_000,
        expenseCents: 2_024_553,
        closingCents: -639_553,
        status: 'past',
        hasIncome: true,
      },
      {
        month: '2026-12',
        carryInCents: -639_553,
        carryInSource: 'previous_month',
        incomeCents: 1_218_000,
        expenseCents: 498_299,
        closingCents: 80_148,
        status: 'current',
        hasIncome: true,
      },
      {
        // Janeiro: parcelas 5/10, 7/10 e 3/3 (73.620) + os 7 recorrentes (335.219 + Spotify).
        month: '2027-01',
        carryInCents: 80_148,
        carryInSource: 'previous_month',
        incomeCents: 0,
        expenseCents: 73_620 + 337_409,
        closingCents: 80_148 - 73_620 - 337_409,
        status: 'next',
        hasIncome: false,
      },
    ]);
  });

  it('série dia a dia do mês corrente: real até hoje, previsto depois', async () => {
    const { status } = await designExample();
    const r = await status.execute(sandro);
    expect(r.daily).toHaveLength(31);
    expect(r.daily[0]?.date.toString()).toBe('2026-12-01');
    expect(r.daily.at(-1)?.date.toString()).toBe('2026-12-31');
    const at = (day: number) => r.daily[day - 1];
    expect(at(8)).toMatchObject({ balanceCents: -711_013, kind: 'real' });
    expect(at(9)?.kind).toBe('projected');
    expect(at(14)?.balanceCents).toBe(-1_029_883);
    expect(at(15)?.balanceCents).toBe(170_117);
    expect(at(31)?.balanceCents).toBe(80_148);
    expect(r.daily.filter((p) => p.kind === 'real')).toHaveLength(8);
  });
});

describe('regras', () => {
  it('sem ponto de partida: começa em zero no 1º lançamento; meses vazios no meio aparecem', async () => {
    const { tx, status } = await setup('2026-12-08');
    tx('sandro', 100_000, '2026-09-10');
    tx('sandro', -30_000, '2026-09-20');
    tx('sandro', -5_000, '2026-12-02');
    const r = await status.execute(sandro);
    expect(r.countedFrom?.toString()).toBe('2026-09-10');
    expect(
      r.months.map((m) => [m.month.toString(), m.carryInCents, m.closingCents, m.carryInSource]),
    ).toEqual([
      ['2026-09', 0, 70_000, 'none'],
      ['2026-10', 70_000, 70_000, 'previous_month'],
      ['2026-11', 70_000, 70_000, 'previous_month'],
      ['2026-12', 70_000, 65_000, 'previous_month'],
      ['2027-01', 65_000, 65_000, 'previous_month'],
    ]);
    expect(r.months[1]?.hasIncome).toBe(false);
    expect(r.current?.hasIncome).toBe(false);
  });

  it('ponto de partida vale para o FIM do dia: lançamentos até ele são ignorados', async () => {
    const { tx, startingPoint, status } = await setup('2026-12-08');
    tx('sandro', -999_999, '2026-11-29');
    tx('sandro', -1_000, '2026-11-30'); // no próprio dia do ponto → ignorado
    tx('sandro', -2_000, '2026-12-01');
    startingPoint('sandro', '2026-11-30', -50_000);
    const r = await status.execute(sandro);
    expect(r.months.map((m) => m.month.toString())).toEqual(['2026-12', '2027-01']);
    expect(r.current).toMatchObject({
      carryInCents: -50_000,
      carryInSource: 'starting_point',
      todayBalanceCents: -52_000,
      closingCents: -52_000,
    });
    expect(r.daily[0]?.date.toString()).toBe('2026-12-01');
  });

  it('ponto de partida no meio do mês corrente: série começa nele', async () => {
    const { tx, startingPoint, status } = await setup('2026-12-20');
    tx('sandro', -7_000, '2026-12-03'); // antes do ponto → fora
    tx('sandro', -1_500, '2026-12-11');
    tx('sandro', 10_000, '2026-12-27');
    startingPoint('sandro', '2026-12-10', 20_000);
    const r = await status.execute(sandro);
    expect(r.countedFrom?.toString()).toBe('2026-12-11');
    expect(r.daily[0]).toMatchObject({ balanceCents: 20_000, kind: 'real' });
    expect(r.daily[0]?.date.toString()).toBe('2026-12-10');
    expect(r.daily).toHaveLength(22);
    expect(r.current).toMatchObject({
      carryInCents: 20_000,
      carryInSource: 'starting_point',
      todayBalanceCents: 18_500,
      closingCents: 28_500,
    });
    expect(r.current?.happened.period?.start.toString()).toBe('2026-12-11');
  });

  it('ponto de partida hoje no último dia do mês: nada contado depois dele', async () => {
    const { tx, startingPoint, status, recurring } = await setup('2026-11-30');
    tx('sandro', -4_000, '2026-11-30');
    recurring('sandro', 'r1', 'Max', 3_490, 30, '2026-11-30');
    startingPoint('sandro', '2026-11-30', 7_700);
    const r = await status.execute(sandro);
    expect(r.current).toMatchObject({
      carryInCents: 7_700,
      todayBalanceCents: 7_700,
      closingCents: 7_700,
    });
    expect(r.current?.happened.period).toBeNull();
    expect(r.current?.upcoming.period).toBeNull();
    expect(r.current?.upcoming.recurring.count).toBe(0);
    expect(r.daily.map((p) => [p.date.toString(), p.balanceCents])).toEqual([
      ['2026-11-30', 7_700],
    ]);
  });

  it('mês curto: recorrente do dia 31 cai no último dia de fevereiro; 28 pontos', async () => {
    const { tx, recurring, status } = await setup('2027-02-10');
    tx('sandro', 50_000, '2027-02-01');
    recurring('sandro', 'r31', 'Curso', 38_900, 31, '2027-02-28', '2027-01-31');
    const r = await status.execute(sandro);
    expect(r.daily).toHaveLength(28);
    expect(r.current?.upcoming.recurring.items[0]?.chargeOn.toString()).toBe('2027-02-28');
    expect(r.daily.at(-1)?.balanceCents).toBe(50_000 - 38_900);
    expect(r.daily.at(-2)?.balanceCents).toBe(50_000);
  });

  it('recorrente já gerado no mês não é previsto de novo', async () => {
    const { tx, recurring, status } = await setup('2026-12-20');
    recurring('sandro', 'rn', 'Netflix', 5_590, 12, '2027-01-12', '2026-12-12');
    tx('sandro', -5_590, '2026-12-12', { recurringId: 'rn' });
    const c = (await status.execute(sandro)).current;
    expect(c?.upcoming.recurring.count).toBe(0);
    expect(c?.closingCents).toBe(-5_590);
    expect(c?.happened.recurringExpenseCount).toBe(1);
  });

  it('cobrança de hoje ainda não gerada (antes das 06:00): previsto, entra amanhã na série', async () => {
    const { tx, recurring, status } = await setup('2026-12-10', '05:00');
    tx('sandro', 100_000, '2026-12-01');
    recurring('sandro', 'ra', 'Aluguel', 40_000, 10, '2026-12-10');
    const r = await status.execute(sandro);
    expect(r.current?.todayBalanceCents).toBe(100_000);
    expect(r.daily[9]).toMatchObject({ balanceCents: 100_000, kind: 'real' });
    expect(r.daily[10]).toMatchObject({ balanceCents: 60_000, kind: 'projected' });
    expect(r.current?.closingCents).toBe(60_000);
    expect(r.current?.upcoming.recurring.items[0]?.chargeOn.toString()).toBe('2026-12-10');
    // Último dia do mês: não há "amanhã" — entra no próprio dia.
    expect(effectiveChargeDate(d('2026-12-31'), d('2026-12-31')).toString()).toBe('2026-12-31');
    expect(effectiveChargeDate(d('2026-12-10'), d('2026-12-10')).toString()).toBe('2026-12-11');
  });

  it('nunca volta ao positivo no mês → recoversOn null; empate → 1ª data', async () => {
    const { tx, status } = await setup('2026-12-05');
    tx('sandro', -1_000, '2026-12-02');
    tx('sandro', -1_000, '2026-12-20');
    tx('sandro', 1_000, '2026-12-25');
    const c = (await status.execute(sandro)).current;
    expect(c?.lowest.balanceCents).toBe(-2_000);
    expect(c?.lowest.date.toString()).toBe('2026-12-20');
    expect(c?.recoversOn).toBeNull();
    expect(c?.closingCents).toBe(-1_000);
  });

  it('vazio: sem lançamento pessoal, sem ponto de partida e sem recorrente', async () => {
    const { store, status, tx } = await setup('2026-12-08');
    tx('ana', -1_000, '2027-03-01'); // só no futuro (fora do mês corrente) → continua vazio
    expect(store.transactions).toHaveLength(1);
    const r = await status.execute(ana);
    expect(r).toMatchObject({
      empty: true,
      current: null,
      months: [],
      daily: [],
      countedFrom: null,
    });
  });

  it('só recorrente a cair no mês: não é vazio, começa no mês corrente', async () => {
    const { recurring, status } = await setup('2026-12-08');
    recurring('ana', 'rx', 'Academia', 10_000, 20, '2026-12-20');
    const r = await status.execute(ana);
    expect(r.empty).toBe(false);
    expect(r.current?.closingCents).toBe(-10_000);
    // Corrente + próximo (a mesma academia cai de novo em janeiro).
    expect(r.months.map((m) => [m.status, m.closingCents])).toEqual([
      ['current', -10_000],
      ['next', -20_000],
    ]);
  });
});

describe('privacidade', () => {
  it('Laura vê só o dela; casal (nem a metade) nunca entra', async () => {
    const { status } = await designExample();
    const r = await status.execute(laura);
    expect(r.months.map((m) => [m.month.toString(), m.incomeCents, m.expenseCents])).toEqual([
      ['2026-11', 0, 123_456],
      ['2026-12', 999_999, 9_900],
      ['2027-01', 0, 9_900],
    ]);
    expect(r.current?.upcoming.recurring.items.map((i) => i.recurring.id)).toEqual(['rec-laura']);
    expect(r.startingPoint).toBeNull();
  });

  it('ponto de partida é por usuário', async () => {
    const { status, startingPoint, tx } = await setup('2026-12-08');
    startingPoint('sandro', '2026-11-30', 1_000);
    tx('laura', -100, '2026-12-01');
    const r = await status.execute(laura);
    expect(r.startingPoint).toBeNull();
    expect(r.current?.carryInCents).toBe(0);
  });
});

describe('ponto de partida (casos de uso)', () => {
  it('define, substitui, lê e remove; dono vem do scope', async () => {
    const { store, clock } = await setup('2026-12-08');
    const set = new SetStartingBalance(store, clock);
    const get = new GetStartingBalance(store);
    const del = new DeleteStartingBalance(store);
    await set.execute(sandro, { date: '2026-11-30', amountCents: -639_553 });
    await set.execute(sandro, { date: '2026-12-08', amountCents: 0 });
    const sb = await get.execute(sandro);
    expect(sb?.date.toString()).toBe('2026-12-08');
    expect(sb?.amount.cents).toBe(0);
    expect(sb?.props.ownerId).toBe('sandro');
    expect(await get.execute(laura)).toBeNull();
    await del.execute(sandro);
    await del.execute(sandro); // idempotente
    expect(await get.execute(sandro)).toBeNull();
  });

  it('data futura e valor fora do limite → validação', async () => {
    const { store, clock } = await setup('2026-12-08');
    const set = new SetStartingBalance(store, clock);
    await expect(
      set.execute(sandro, { date: '2026-12-09', amountCents: 1 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      set.execute(sandro, { date: '2026-12-01', amountCents: 10_000_000_001 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      set.execute(sandro, { date: '2026-12-01', amountCents: -10_000_000_000 }),
    ).resolves.toBeDefined();
  });

  it('excluir conta apaga o ponto de partida', async () => {
    const { store, clock, startingPoint } = await setup('2026-12-08');
    startingPoint('ana', '2026-11-30', 5_000);
    await new DeleteAccount(store, clock).execute(ana, { confirmEmail: 'ana@exemplo.com' });
    expect(store.startingBalances.has('ana')).toBe(false);
  });
});

it('YearMonth do mês corrente vem do Clock (São Paulo)', async () => {
  // 00:30 de 01/12 em São Paulo (03:30 UTC) já é dezembro.
  const { status, tx } = await setup('2026-12-01', '00:30');
  tx('sandro', -100, '2026-11-30');
  const r = await status.execute(sandro);
  expect(r.month.toString()).toBe(YearMonth.of(2026, 12).toString());
  expect(r.months.map((m) => m.status)).toEqual(['past', 'current', 'next']);
});

// ---------------------------------------------------------------------------------------------
// Revisão de 2026-11-29: o status mostra o mês corrente e o PRÓXIMO mês (só um à frente).
// ---------------------------------------------------------------------------------------------

type Status = Awaited<ReturnType<GetBalanceStatus['execute']>>;

/** Invariantes da conta: veio + receitas − gastos = fim; resultado = receitas − gastos; elos. */
function expectBalanced(r: Status): void {
  let carry: number | null = null;
  for (const m of r.months) {
    if (carry !== null) expect(m.carryInCents, m.month.toString()).toBe(carry);
    expect(m.carryInCents + m.incomeCents - m.expenseCents, m.month.toString()).toBe(
      m.closingCents,
    );
    expect(m.monthResultCents, m.month.toString()).toBe(m.incomeCents - m.expenseCents);
    carry = m.closingCents;
  }
  const c = r.current;
  const n = r.next;
  if (!c || !n) throw new Error('current/next');
  // Cartão do corrente no mesmo formato do próximo: receitas / gastos lançados / recorrentes.
  expect(c.expenseCents).toBe(c.launchedExpenseCents + c.upcoming.recurring.totalCents);
  expect(c.expenses.totalCents).toBe(c.launchedExpenseCents);
  expect(c.income.totalCents).toBe(c.launchedIncomeCents);
  expect(c.incomeCents).toBe(c.launchedIncomeCents + c.upcoming.recurringIncome.totalCents);
  expect(c.upcoming.incomeCents).toBe(
    c.upcoming.futureIncome.totalCents + c.upcoming.recurringIncome.totalCents,
  );
  expect(n.income.totalCents).toBe(n.launchedIncomeCents);
  expect(n.incomeCents).toBe(n.launchedIncomeCents + n.recurringIncome.totalCents);
  expect(c.launchedExpenseCents).toBe(
    c.happened.expenseCents + c.upcoming.futureExpenses.totalCents,
  );
  expect(c.income.count).toBe(c.happened.incomeCount + c.upcoming.futureIncome.count);
  expect(c.expenses.count).toBe(c.happened.expenseCount + c.upcoming.futureExpenses.count);
  expect(n.launchedExpenseCents).toBe(n.expenses.totalCents);
  expect(n.carryInCents).toBe(c.closingCents);
  expect(c.monthResultCents).toBe(c.incomeCents - c.expenseCents);
  expect(c.carryInCents + c.monthResultCents).toBe(c.closingCents);
  expect(n.monthResultCents).toBe(n.incomeCents - n.expenseCents);
  expect(n.expenseCents).toBe(n.expenses.totalCents + n.recurring.totalCents);
  expect(n.carryInCents + n.monthResultCents).toBe(n.closingCents);
  expect(r.months.at(-1)).toMatchObject({
    status: 'next',
    closingCents: n.closingCents,
    incomeCents: n.incomeCents,
    expenseCents: n.expenseCents,
  });
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * Números reais do usuário (Sandro recebe no dia 15 e lança o salário à mão): novembro fecha em
 * −R$ 6.395,53; dezembro tem receitas R$ 12.999,84, gastos lançados R$ 3.398,30 e recorrentes
 * R$ 3.574,50; janeiro tem gastos lançados R$ 2.894,09 e os mesmos recorrentes, sem receita.
 */
async function userExample(today: string, time = '12:00') {
  const s = await setup(today, time);
  s.startingPoint('sandro', '2026-10-31', 185_000);
  s.tx('sandro', 1_200_000, '2026-11-05', { description: 'Salário' });
  s.tx('sandro', -2_024_553, '2026-11-20', { description: 'Cartão e contas' });
  // Oito recorrentes já cobrados em novembro; próxima cobrança em dezembro (Σ R$ 3.574,50).
  for (const [id, desc, cents, day] of [
    ['rec-spotify', 'Spotify', 2_190, 3],
    ['rec-aluguel', 'Aluguel', 240_000, 5],
    ['rec-academia', 'Academia', 12_990, 10],
    ['rec-netflix', 'Netflix', 5_590, 12],
    ['rec-internet', 'Internet', 20_041, 15],
    ['rec-celular', 'Plano de celular', 6_499, 20],
    ['rec-seguro', 'Seguro do carro', 31_240, 28],
    ['rec-curso', 'Curso de inglês', 38_900, 31],
  ] as const) {
    s.recurring(
      'sandro',
      id,
      desc,
      cents,
      day,
      `2026-12-${pad(day)}`,
      `2026-11-${pad(Math.min(day, 30))}`,
    );
  }
  // Dezembro: salário (dia 15) e freela lançados à mão com data futura.
  s.tx('sandro', 1_200_000, '2026-12-15', { description: 'Salário' });
  s.tx('sandro', 99_984, '2026-12-10', { description: 'Freelance' });
  // Parcelas que atravessam dez → jan → fev... (73.620 em dez e em jan).
  const parcels: [string, number, number, number, number][] = [
    ['Notebook', 31_300, 10, 4, 10],
    ['Geladeira', 28_990, 14, 6, 10],
    ['Tênis de corrida', 13_330, 22, 2, 3],
  ];
  for (const [name, cents, day, from, total] of parcels) {
    for (let n = from; n <= total; n++) {
      const date = d(`2026-12-${pad(day)}`).addMonths(n - from);
      s.tx('sandro', -cents, date.toString(), {
        description: `${name} (${String(n)}/${String(total)})`,
        installment: { groupId: `g-${name}`, number: n, total },
      });
    }
  }
  s.tx('sandro', -180_000, '2026-12-18', { description: 'Passagens de fim de ano' });
  s.tx('sandro', -86_210, '2026-12-20', { description: 'Presentes de Natal' });
  s.tx('sandro', -215_789, '2027-01-20', { description: 'IPVA 2027' });
  // Depois do próximo mês: nunca entra (nem visto de novembro, nem de dezembro).
  s.tx('sandro', -50_000, '2027-02-10', { description: 'IPTU' });
  s.tx('sandro', 300_000, '2027-02-15', { description: 'Salário' });
  // Ruído que nunca pode entrar: casal (inteiro e metade) e dados da Laura.
  s.householdTx(70_001, '2026-12-05');
  s.householdTx(40_000, '2027-01-08');
  s.tx('laura', 777_777, '2026-12-01');
  s.tx('laura', -55_555, '2027-01-03');
  s.recurring('laura', 'rec-laura', 'Academia Laura', 9_900, 9, '2026-12-09', '2026-11-09');
  return s;
}

describe('próximo mês (números reais do usuário)', () => {
  it('hoje 29/11/2026: novembro fecha −6.395,53; dezembro +6.027,04 → fim −368,49', async () => {
    const { status } = await userExample('2026-11-29');
    const r = await status.execute(sandro);
    expectBalanced(r);
    expect(r.current).toMatchObject({
      carryInCents: 185_000,
      carryInSource: 'starting_point',
      closingCents: -639_553,
      monthResultCents: 1_200_000 - 2_024_553,
      launchedExpenseCents: 2_024_553,
    });
    expect(r.current?.income.items.map((i) => i.transaction.props.description)).toEqual([
      'Salário',
    ]);
    expect(r.current?.expenses).toMatchObject({ totalCents: 2_024_553, count: 1 });
    expect(r.months.map((m) => m.monthResultCents)).toEqual([-824_553, 602_704]);
    expect(r.next?.launchedExpenseCents).toBe(339_830);
    // Nenhum recorrente a cair no resto de novembro (todos já cobrados; cursor em dezembro).
    expect(r.current?.upcoming.recurring.count).toBe(0);
    const n = r.next;
    if (!n) throw new Error('next');
    expect(n.month.toString()).toBe('2026-12');
    expect(n.period.start.toString()).toBe('2026-12-01');
    expect(n.period.end.toString()).toBe('2026-12-31');
    expect(n).toMatchObject({
      carryInCents: -639_553,
      incomeCents: 1_299_984,
      expenseCents: 339_830 + 357_450,
      monthResultCents: 602_704,
      closingCents: -36_849,
      hasIncome: true,
    });
    expect(n.income).toMatchObject({ totalCents: 1_299_984, count: 2 });
    expect(n.income.items.map((i) => i.transaction.props.description)).toEqual([
      'Freelance',
      'Salário',
    ]);
    expect(n.expenses).toMatchObject({ totalCents: 339_830, count: 5 });
    expect(n.expenses.items.map((i) => i.transaction.props.occurredOn.toString())).toEqual([
      '2026-12-10',
      '2026-12-14',
      '2026-12-18',
      '2026-12-20',
      '2026-12-22',
    ]);
    expect(n.recurring).toMatchObject({ totalCents: 357_450, count: 8 });
    expect(
      n.recurring.items.map((i) => `${i.chargeOn.toString()} ${i.recurring.props.description}`),
    ).toEqual([
      '2026-12-03 Spotify',
      '2026-12-05 Aluguel',
      '2026-12-10 Academia',
      '2026-12-12 Netflix',
      '2026-12-15 Internet',
      '2026-12-20 Plano de celular',
      '2026-12-28 Seguro do carro',
      '2026-12-31 Curso de inglês',
    ]);
    // A série, o "hoje" e o mais baixo continuam só de novembro.
    expect(r.daily).toHaveLength(30);
    expect(r.daily.at(-1)?.date.toString()).toBe('2026-11-30');
    expect(r.current?.lowest.date.yearMonth.toString()).toBe('2026-11');
    expect(r.months.map((m) => [m.month.toString(), m.status])).toEqual([
      ['2026-11', 'current'],
      ['2026-12', 'next'],
    ]);
  });

  it('hoje 02/12/2026 (antes da 1ª cobrança, dia 3): janeiro −6.468,59 → fim −6.837,08', async () => {
    // 02/12 é o dia coerente: nenhum dos recorrentes de dezembro foi gerado ainda, então os
    // R$ 3.574,50 de dezembro contam no corrente e o fim de dezembro continua −R$ 368,49.
    const { status } = await userExample('2026-12-02');
    const r = await status.execute(sandro);
    expectBalanced(r);
    expect(r.current).toMatchObject({
      carryInCents: -639_553,
      carryInSource: 'previous_month',
      incomeCents: 1_299_984,
      expenseCents: 339_830 + 357_450,
      monthResultCents: 602_704,
      closingCents: -36_849,
      launchedExpenseCents: 339_830,
    });
    expect(r.current?.upcoming.recurring.totalCents).toBe(357_450);
    // Listas do mês inteiro (hoje 02/12: nada aconteceu ainda; tudo com data futura no mês).
    expect(r.current?.income).toMatchObject({ totalCents: 1_299_984, count: 2 });
    expect(r.current?.expenses).toMatchObject({ totalCents: 339_830, count: 5 });
    expect(r.months.map((m) => [m.status, m.monthResultCents])).toEqual([
      ['past', -824_553],
      ['current', 602_704],
      ['next', -646_859],
    ]);
    const n = r.next;
    if (!n) throw new Error('next');
    // Virada de ano: dezembro → janeiro.
    expect(n.month.toString()).toBe('2027-01');
    expect(n).toMatchObject({
      carryInCents: -36_849,
      incomeCents: 0,
      hasIncome: false,
      expenseCents: 289_409 + 357_450,
      monthResultCents: -646_859,
      closingCents: -683_708,
      launchedExpenseCents: 289_409,
    });
    expect(n.income).toMatchObject({ totalCents: 0, count: 0, items: [] });
    expect(n.expenses).toMatchObject({ totalCents: 289_409, count: 4 });
    expect(n.recurring).toMatchObject({ totalCents: 357_450, count: 8 });
    expect(n.recurring.items.at(-1)?.chargeOn.toString()).toBe('2027-01-31');
    expect(r.months.map((m) => [m.month.toString(), m.status, m.closingCents])).toEqual([
      ['2026-11', 'past', -639_553],
      ['2026-12', 'current', -36_849],
      ['2027-01', 'next', -683_708],
    ]);
    expect(r.months.at(-1)?.hasIncome).toBe(false);
    expect(r.daily).toHaveLength(31);
    expect(r.daily.at(-1)?.date.toString()).toBe('2026-12-31');
  });

  it('isolamento: casal e Laura não mudam nada; Laura vê só o dela no próximo mês', async () => {
    const { status } = await userExample('2026-11-29');
    const r = await status.execute(laura);
    expectBalanced(r);
    expect(r.startingPoint).toBeNull();
    expect(r.next).toMatchObject({ incomeCents: 777_777, expenseCents: 9_900 });
    expect(r.next?.recurring.items.map((i) => i.recurring.id)).toEqual(['rec-laura']);
    expect(r.next?.expenses.count).toBe(0);
    // Ana (sem nada) continua vazia.
    expect((await status.execute(ana)).next).toBeNull();
  });
});

describe('próximo mês (regras)', () => {
  const restoreRecurring = (
    s: Awaited<ReturnType<typeof setup>>,
    over: {
      id: string;
      day: number;
      startsOn: string;
      nextChargeOn: string;
      canceledAt?: Date;
      cents?: number;
    },
  ) =>
    s.store.recurring.push(
      RecurringExpense.restore({
        id: over.id,
        context: { kind: 'personal', ownerId: 'sandro' },
        type: 'expense',
        description: over.id,
        amount: Money.ofCents(over.cents ?? 10_000),
        categoryId: s.cat('sandro', 'subscriptions'),
        paymentMethod: null,
        bank: 'nubank',
        dayOfMonth: over.day,
        startsOn: d(over.startsOn),
        createdOn: d('2026-11-01'),
        nextChargeOn: d(over.nextChargeOn),
        lastChargedOn: null,
        generatedCount: 0,
        createdByUserId: 'sandro',
        canceledAt: over.canceledAt ?? null,
        createdAt: new Date('2026-11-01T12:00:00Z'),
      }),
    );

  it('mês curto: recorrente do dia 31 cai em 28/02 no próximo mês', async () => {
    const s = await setup('2027-01-15');
    s.tx('sandro', 50_000, '2027-01-02');
    s.recurring('sandro', 'r31', 'Curso', 38_900, 31, '2027-01-31', '2026-12-31');
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.current?.upcoming.recurring.items[0]?.chargeOn.toString()).toBe('2027-01-31');
    expect(r.next?.month.toString()).toBe('2027-02');
    expect(r.next?.recurring.items.map((i) => i.chargeOn.toString())).toEqual(['2027-02-28']);
    expect(r.next?.closingCents).toBe(50_000 - 38_900 - 38_900);
  });

  it('recorrente que começa no próximo mês só entra nele; depois dele, em nenhum', async () => {
    const s = await setup('2026-12-10');
    s.tx('sandro', 1_000, '2026-12-01');
    restoreRecurring(s, { id: 'jan', day: 7, startsOn: '2027-01-07', nextChargeOn: '2027-01-07' });
    restoreRecurring(s, { id: 'fev', day: 7, startsOn: '2027-02-07', nextChargeOn: '2027-02-07' });
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.current?.upcoming.recurring.count).toBe(0);
    expect(r.next?.recurring.items.map((i) => i.recurring.id)).toEqual(['jan']);
    expect(r.next?.closingCents).toBe(1_000 - 10_000);
  });

  it('recorrente cancelado não entra no próximo mês (nem no corrente)', async () => {
    const s = await setup('2026-12-10');
    s.tx('sandro', 1_000, '2026-12-01');
    restoreRecurring(s, {
      id: 'cancelado',
      day: 20,
      startsOn: '2026-11-20',
      nextChargeOn: '2026-12-20',
      canceledAt: new Date('2026-12-09T12:00:00Z'),
    });
    restoreRecurring(s, {
      id: 'ativo',
      day: 20,
      startsOn: '2026-11-20',
      nextChargeOn: '2026-12-20',
    });
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.current?.upcoming.recurring.items.map((i) => i.recurring.id)).toEqual(['ativo']);
    expect(r.next?.recurring.items.map((i) => i.recurring.id)).toEqual(['ativo']);
  });

  it('ponto de partida no mês corrente: próximo mês parte do fim previsto dele', async () => {
    const s = await setup('2026-12-20');
    s.tx('sandro', -7_000, '2026-12-03'); // antes do ponto → fora
    s.tx('sandro', -1_500, '2026-12-11');
    s.tx('sandro', 30_000, '2027-01-15');
    s.tx('sandro', -4_000, '2027-01-02');
    s.startingPoint('sandro', '2026-12-10', 20_000);
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.current).toMatchObject({ carryInCents: 20_000, closingCents: 18_500 });
    expect(r.current?.monthResultCents).toBe(-1_500);
    expect(r.current?.expenses.items.map((i) => i.transaction.props.amount.cents)).toEqual([1_500]);
    expect(r.next).toMatchObject({
      carryInCents: 18_500,
      monthResultCents: 26_000,
      closingCents: 44_500,
    });
    expect(r.next?.period.start.toString()).toBe('2027-01-01');
  });

  it('ponto de partida hoje no último dia: o próximo mês conta inteiro', async () => {
    const s = await setup('2026-11-30');
    s.tx('sandro', -4_000, '2026-11-30'); // no dia do ponto → fora
    s.tx('sandro', -2_500, '2026-12-01');
    s.startingPoint('sandro', '2026-11-30', 7_700);
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.countedFrom?.toString()).toBe('2026-12-01');
    expect(r.current?.closingCents).toBe(7_700);
    expect(r.next).toMatchObject({ carryInCents: 7_700, closingCents: 5_200 });
  });

  it('1º lançamento pessoal só no próximo mês: não fica vazio; corrente zerado', async () => {
    const s = await setup('2026-12-08');
    s.tx('ana', -1_000, '2027-01-05');
    const r = await s.status.execute(ana);
    expect(r.empty).toBe(false);
    expectBalanced(r);
    expect(r.countedFrom?.toString()).toBe('2027-01-05');
    expect(r.current).toMatchObject({
      carryInCents: 0,
      carryInSource: 'none',
      todayBalanceCents: 0,
      closingCents: 0,
      monthResultCents: 0,
      hasIncome: false,
    });
    expect(r.current?.happened.period).toBeNull();
    expect(r.current?.upcoming.period).toBeNull();
    expect(r.current?.income).toMatchObject({ totalCents: 0, count: 0, items: [] });
    expect(r.current?.expenses).toMatchObject({ totalCents: 0, count: 0, items: [] });
    expect(r.daily).toHaveLength(31);
    expect(r.daily.every((p) => p.balanceCents === 0)).toBe(true);
    expect(r.next?.period.start.toString()).toBe('2027-01-05');
    expect(r.next).toMatchObject({ closingCents: -1_000, hasIncome: false });
  });

  it('só recorrente no próximo mês: também não fica vazio', async () => {
    const s = await setup('2026-12-08');
    restoreRecurring(s, { id: 'jan', day: 7, startsOn: '2027-01-07', nextChargeOn: '2027-01-07' });
    const r = await s.status.execute(sandro);
    expect(r.empty).toBe(false);
    expectBalanced(r);
    expect(r.countedFrom?.toString()).toBe('2027-01-01');
    expect(r.next?.closingCents).toBe(-10_000);
  });

  it('mais de 100 itens (corrente e próximo): listas limitadas a 100; totais e contagens exatos', async () => {
    const s = await setup('2026-12-08');
    for (let i = 0; i < 103; i++) s.tx('sandro', -10, `2026-12-${pad((i % 28) + 1)}`);
    for (let i = 0; i < 105; i++) s.tx('sandro', -100, `2027-01-${pad((i % 28) + 1)}`);
    for (let i = 0; i < 101; i++) s.tx('sandro', 200, `2027-01-${pad((i % 28) + 1)}`);
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.next?.expenses).toMatchObject({ totalCents: 10_500, count: 105 });
    expect(r.next?.expenses.items).toHaveLength(100);
    expect(r.next?.income).toMatchObject({ totalCents: 20_200, count: 101 });
    expect(r.next?.income.items).toHaveLength(100);
    expect(r.current?.expenses).toMatchObject({ totalCents: 1_030, count: 103 });
    expect(r.current?.expenses.items).toHaveLength(100);
    const dates =
      r.next?.expenses.items.map((i) => i.transaction.props.occurredOn.toString()) ?? [];
    expect([...dates].sort()).toEqual(dates);
  });
});

describe('receita recorrente pessoal (revisão 2026-12-01)', () => {
  it('entra como receita prevista no corrente e no próximo (fora dos gastos e dos recorrentes de despesa)', async () => {
    const s = await setup('2026-12-08');
    s.tx('sandro', -50_000, '2026-12-02');
    // Salário fixo dia 15: ainda não gerado em dezembro.
    s.recurring(
      'sandro',
      'rec-salario',
      'Salário',
      600_000,
      15,
      '2026-12-15',
      '2026-11-15',
      'income',
    );
    s.recurring('sandro', 'rec-netflix', 'Netflix', 5_590, 20, '2026-12-20', '2026-11-20');
    // Receita recorrente de outra pessoa nunca entra.
    s.recurring('laura', 'rec-salario-laura', 'Salário', 999_999, 10, '2026-12-10', null, 'income');
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    const c = r.current;
    const n = r.next;
    if (!c || !n) throw new Error('current/next');
    expect(c.upcoming.recurringIncome).toMatchObject({ totalCents: 600_000, count: 1 });
    expect(c.upcoming.recurringIncome.items[0]?.chargeOn.toString()).toBe('2026-12-15');
    expect(c.upcoming.recurring).toMatchObject({ totalCents: 5_590, count: 1 });
    expect(c).toMatchObject({
      incomeCents: 600_000,
      launchedIncomeCents: 0,
      expenseCents: 50_000 + 5_590,
      hasIncome: true,
      todayBalanceCents: -50_000,
      closingCents: 600_000 - 55_590,
    });
    expect(c.upcoming.incomeCents).toBe(600_000);
    // Série: o salário entra no dia 15.
    const day = (iso: string) => r.daily.find((p) => p.date.toString() === iso)?.balanceCents;
    expect(day('2026-12-14')).toBe(-50_000);
    expect(day('2026-12-15')).toBe(550_000);
    expect(n).toMatchObject({
      incomeCents: 600_000,
      launchedIncomeCents: 0,
      expenseCents: 5_590,
      hasIncome: true,
      closingCents: 600_000 - 55_590 + 600_000 - 5_590,
    });
    expect(n.recurringIncome).toMatchObject({ totalCents: 600_000, count: 1 });
    expect(n.recurringIncome.items[0]?.chargeOn.toString()).toBe('2027-01-15');
    expect(n.recurring.totalCents).toBe(5_590);
  });

  it('receita recorrente já gerada no mês não é prevista de novo; só ela basta para não ficar vazio', async () => {
    const s = await setup('2026-12-20');
    s.recurring(
      'sandro',
      'rec-salario',
      'Salário',
      600_000,
      5,
      '2027-01-05',
      '2026-12-05',
      'income',
    );
    s.tx('sandro', 600_000, '2026-12-05', { description: 'Salário', recurringId: 'rec-salario' });
    const r = await s.status.execute(sandro);
    expectBalanced(r);
    expect(r.current?.upcoming.recurringIncome.count).toBe(0);
    expect(r.current?.incomeCents).toBe(600_000);
    expect(r.next?.recurringIncome.totalCents).toBe(600_000);

    const only = await setup('2026-12-08');
    only.recurring('sandro', 'rec-salario', 'Salário', 600_000, 5, '2027-01-05', null, 'income');
    const r2 = await only.status.execute(sandro);
    expect(r2.empty).toBe(false);
    expect(r2.countedFrom?.toString()).toBe('2027-01-01');
    expect(r2.next?.closingCents).toBe(600_000);
  });
});
