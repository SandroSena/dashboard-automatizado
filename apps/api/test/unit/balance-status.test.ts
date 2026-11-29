/**
 * "Status financeiro" (ADR 0028) — domínio e caso de uso com repositórios em memória: o exemplo
 * aprovado no design (docs/design/opcoes/tools/gen-status-financeiro.mjs: veio −R$ 6.395,53, hoje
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
  ) =>
    store.recurring.push(
      RecurringExpense.restore({
        id,
        context: { kind: 'personal', ownerId: owner },
        description,
        amount: Money.ofCents(cents),
        categoryId: cat(owner, 'subscriptions'),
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

  it('tabela mês a mês só até o mês corrente (parcelas de janeiro não entram)', async () => {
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
    expect(r.months.map((m) => m.month.toString())).toEqual(['2026-12']);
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
    expect(r.months).toHaveLength(1);
  });
});

describe('privacidade', () => {
  it('Laura vê só o dela; casal (nem a metade) nunca entra', async () => {
    const { status } = await designExample();
    const r = await status.execute(laura);
    expect(r.months.map((m) => [m.month.toString(), m.incomeCents, m.expenseCents])).toEqual([
      ['2026-11', 0, 123_456],
      ['2026-12', 999_999, 9_900],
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
  expect(r.months.map((m) => m.status)).toEqual(['past', 'current']);
});
