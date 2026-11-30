/**
 * Fase 6 — parcelas e meses futuros: casos de uso com repositórios em memória (respeitam o
 * scope como o RLS). "Hoje" = 24/11/2026 (São Paulo).
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { GetBudgetVsActual } from '../../src/application/use-cases/dashboard/get-budget-vs-actual.js';
import { GetCashFlow } from '../../src/application/use-cases/dashboard/get-cash-flow.js';
import { GetConsolidatedPersonal } from '../../src/application/use-cases/dashboard/get-consolidated-personal.js';
import { GetMonthRange } from '../../src/application/use-cases/dashboard/get-month-range.js';
import { GetMonthlyEvolution } from '../../src/application/use-cases/dashboard/get-monthly-evolution.js';
import { GetMonthlySummary } from '../../src/application/use-cases/dashboard/get-monthly-summary.js';
import { GetSpendingByCategory } from '../../src/application/use-cases/dashboard/get-spending-by-category.js';
import { GetTopExpenses } from '../../src/application/use-cases/dashboard/get-top-expenses.js';
import { GetHouseholdBalance } from '../../src/application/use-cases/households/get-household-balance.js';
import { GetHouseholdSpendingByMember } from '../../src/application/use-cases/households/get-household-spending-by-member.js';
import { LeaveHousehold } from '../../src/application/use-cases/households/leave-household.js';
import { RegisterSettlement } from '../../src/application/use-cases/households/register-settlement.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { SetBudget } from '../../src/application/use-cases/budgets/set-budget.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { GetInstallmentPurchase } from '../../src/application/use-cases/transactions/get-installment-purchase.js';
import { ListInstallmentPurchases } from '../../src/application/use-cases/transactions/list-installment-purchases.js';
import { ListTransactions } from '../../src/application/use-cases/transactions/list-transactions.js';
import { SearchTransactions } from '../../src/application/use-cases/transactions/search-transactions.js';
import { ConflictError, NotFoundError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { searchDto } from '../../src/interfaces/http/dto.js';
import { InMemoryStore } from '../support/in-memory.js';

const clock = { now: () => new Date('2026-11-24T15:00:00Z') };
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

async function setup() {
  const store = new InMemoryStore();
  const ids = { next: store.nextId };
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
  const create = new CreateTransaction(store, ids);
  const personal = (
    scope: AccessScope,
    key: string,
    amountCents: number,
    occurredOn: string,
    extra: {
      installments?: number;
      description?: string;
      type?: 'income';
      paymentMethod?: 'credit' | 'pix';
    } = {},
  ) =>
    create.execute(scope, {
      context: 'personal',
      type: extra.type ?? 'expense',
      amountCents,
      categoryId: cat(scope.userId, key),
      occurredOn,
      description: extra.description ?? 'x',
      bank: 'nubank' as const,
      ...(extra.paymentMethod ? { paymentMethod: extra.paymentMethod } : {}),
      ...(extra.installments ? { installments: extra.installments } : {}),
    });
  const household = (
    scope: AccessScope,
    amountCents: number,
    occurredOn: string,
    extra: { installments?: number; paidBy?: string; description?: string } = {},
  ) =>
    create.execute(scope, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents,
      categoryId: cat('casa', 'housing'),
      occurredOn,
      description: extra.description ?? 'Geladeira',
      paidByUserId: extra.paidBy ?? scope.userId,
      ...(extra.installments ? { installments: extra.installments } : {}),
    });
  return { store, ids, cat, personal, household };
}

const groupOf = (
  views: { transaction: { props: { installment: { groupId: string } | null } } }[],
) => {
  const id = views[0]?.transaction.props.installment?.groupId;
  if (!id) throw new Error('sem grupo');
  return id;
};

describe('meses futuros nos resumos', () => {
  it('resumo de mês futuro: conta tudo o que já está lançado; monthStatus = future', async () => {
    const { store, personal } = await setup();
    // TV 3x de 24/11: 24/11 (hoje), 24/12, 24/01. E um lançamento avulso futuro em dezembro.
    await personal(sandro, 'shopping', 90_000, '2026-11-24', {
      installments: 3,
      description: 'TV',
    });
    await personal(sandro, 'groceries', 5_000, '2026-12-28');
    // Novembro depois de hoje (não conta no corrente).
    await personal(sandro, 'groceries', 7_000, '2026-11-30');
    const summary = new GetMonthlySummary(store, clock);

    const dec = await summary.execute(sandro, { context: 'personal', month: '2026-12' });
    expect(dec.monthStatus).toBe('future');
    expect(dec.isPartialMonth).toBe(false);
    expect(dec.period.start.toString()).toBe('2026-12-01');
    expect(dec.period.end.toString()).toBe('2026-12-31');
    expect(dec.expenseCents).toBe(30_000 + 5_000);
    // O anterior (novembro, o corrente) segue a regra dele: até hoje.
    expect(dec.previous.period.end.toString()).toBe('2026-11-24');
    expect(dec.previous.expenseCents).toBe(30_000);

    const nov = await summary.execute(sandro, { context: 'personal', month: '2026-11' });
    expect(nov).toMatchObject({
      monthStatus: 'current',
      isPartialMonth: true,
      expenseCents: 30_000,
    });
    const oct = await summary.execute(sandro, { context: 'personal', month: '2026-10' });
    expect(oct).toMatchObject({ monthStatus: 'past', isPartialMonth: false, expenseCents: 0 });

    // Dois meses à frente: anterior (dezembro, futuro) inteiro.
    const jan = await summary.execute(sandro, { context: 'personal', month: '2027-01' });
    expect(jan.expenseCents).toBe(30_000);
    expect(jan.previous.period.end.toString()).toBe('2026-12-31');
    expect(jan.previous.expenseCents).toBe(35_000);
  });

  it('por categoria, maiores despesas, orçado × realizado e consolidado no futuro', async () => {
    const { store, ids, cat, personal, household } = await setup();
    await personal(sandro, 'shopping', 90_000, '2026-12-10', { installments: 3 });
    await household(laura, 40_001, '2026-12-15', { installments: 2 });
    const query = { context: 'personal' as const, month: '2026-12' };

    const byCat = await new GetSpendingByCategory(store, clock).execute(sandro, query);
    expect(byCat).toMatchObject({ monthStatus: 'future', totalCents: 30_000 });

    const top = await new GetTopExpenses(store, clock).execute(sandro, { ...query, limit: 5 });
    expect(top.monthStatus).toBe('future');
    expect(top.items.map((i) => i.transaction.amount.cents)).toEqual([30_000]);

    await new SetBudget(store, ids).execute(sandro, {
      context: 'personal',
      categoryId: cat('sandro', 'shopping'),
      month: '2026-12',
      amountCents: 40_000,
    });
    const budget = await new GetBudgetVsActual(store, clock).execute(sandro, query);
    expect(budget.monthStatus).toBe('future');
    expect(budget.items[0]).toMatchObject({ spentCents: 30_000, status: 'ok' });

    const consolidated = await new GetConsolidatedPersonal(store, clock).execute(sandro, {
      month: '2026-12',
    });
    // Parte de Sandro na 1ª parcela da geladeira (20.001, Laura pagou): floor = 10.000.
    expect(consolidated).toMatchObject({
      monthStatus: 'future',
      personalExpenseCents: 30_000,
      householdShareCents: 10_000,
    });
  });

  it('séries que chegam ao futuro: corrente só até hoje; pontos com monthStatus', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-11-20');
    await personal(sandro, 'groceries', 2_000, '2026-11-30'); // depois de hoje
    await personal(sandro, 'shopping', 60_000, '2026-12-05', { installments: 2 });
    const evolution = await new GetMonthlyEvolution(store, clock).execute(sandro, {
      context: 'personal',
      month: '2027-01',
    });
    const last3 = evolution.months.slice(-3);
    expect(
      last3.map((m) => [
        m.month.toString(),
        m.monthStatus,
        m.expenseCents,
        m.period.end.toString(),
      ]),
    ).toEqual([
      ['2026-11', 'current', 1_000, '2026-11-24'],
      ['2026-12', 'future', 30_000, '2026-12-31'],
      ['2027-01', 'future', 30_000, '2027-01-31'],
    ]);
    expect(evolution.months[0]?.monthStatus).toBe('past');

    // Terminando no corrente: igual a antes (até hoje).
    const flow = await new GetCashFlow(store, clock).execute(sandro, { context: 'personal' });
    expect(flow.months.at(-1)).toMatchObject({ monthStatus: 'current', expenseCents: 1_000 });
  });

  it('gastos por pessoa até um mês futuro: só despesas do casal; corrente até hoje', async () => {
    const { store, personal, household } = await setup();
    await household(sandro, 10_000, '2026-11-10');
    await household(sandro, 9_999, '2026-11-28'); // depois de hoje, no corrente
    await household(laura, 40_001, '2026-12-15', { installments: 2 });
    // Pessoais (inclusive futuros) nunca entram no casal.
    await personal(laura, 'shopping', 90_000, '2026-12-01', { installments: 3 });
    await personal(sandro, 'shopping', 50_000, '2026-12-01');

    const r = await new GetHouseholdSpendingByMember(store, clock).execute(laura, 'casa', {
      from: '2026-11',
      to: '2027-01',
    });
    expect(r.byMonth.map((m) => [m.month.toString(), m.monthStatus, m.totalCents])).toEqual([
      ['2026-11', 'current', 10_000],
      ['2026-12', 'future', 20_001],
      ['2027-01', 'future', 20_000],
    ]);
    expect(r.totalCents).toBe(50_001);
    expect(r.members.find((m) => m.userId === 'laura')?.paidCents).toBe(40_001);
    expect(r.period.end.toString()).toBe('2027-01-31');
  });

  it('saldo do acerto: só despesas até hoje (ADR 0024) — parcela e avulsa futuras ficam de fora', async () => {
    const { store, household } = await setup();
    const balance = new GetHouseholdBalance(store, clock);
    // Laura pagou: 40.000 em 2x a partir de 24/10 → 24/10 e 24/11 (hoje) contam.
    await household(laura, 40_000, '2026-10-24', { installments: 2 });
    expect(await balance.execute(sandro, 'casa')).toMatchObject({
      status: 'owed',
      debtorUserId: 'sandro',
      amountCents: 20_000,
    });
    // Futuras (parcelas de dezembro e uma avulsa de janeiro): não mudam o saldo.
    await household(laura, 90_000, '2026-12-15', { installments: 3 });
    await household(sandro, 7_000, '2027-01-05');
    const b = await balance.execute(laura, 'casa');
    expect(b).toMatchObject({ amountCents: 20_000, viewerRole: 'creditor' });
    expect(b.members.find((m) => m.userId === 'laura')?.paidCents).toBe(40_000);
  });

  it('acerto com data futura só abate o saldo quando a data chegar (revisão 2026-11-30)', async () => {
    const { store, ids, household } = await setup();
    await household(laura, 40_000, '2026-11-20');
    const settle = new RegisterSettlement(store, ids);
    const pay = (settledOn: string) =>
      settle.execute(sandro, 'casa', {
        fromUserId: 'sandro',
        toUserId: 'laura',
        amountCents: 20_000,
        settledOn,
      });
    await pay('2026-12-05');
    expect(await new GetHouseholdBalance(store, clock).execute(sandro, 'casa')).toMatchObject({
      status: 'owed',
      amountCents: 20_000,
    });
    // E por isso não libera sair do casal antes da data.
    await expect(new LeaveHousehold(store, clock).execute(sandro, 'casa')).rejects.toBeInstanceOf(
      ConflictError,
    );
    const later = { now: () => new Date('2026-12-05T15:00:00Z') };
    expect((await new GetHouseholdBalance(store, later).execute(sandro, 'casa')).status).toBe(
      'settled',
    );
  });

  it('sair do casal: bloqueado com despesa futura (409 com as compras), mesmo com saldo zerado', async () => {
    const { store, ids, household } = await setup();
    const leave = new LeaveHousehold(store, clock);
    const fridge = await household(laura, 40_001, '2026-12-15', { installments: 2 });
    await household(sandro, 5_000, '2027-01-05', { description: 'Conserto' });
    // Saldo zerado (nada com data até hoje) e mesmo assim não pode sair.
    expect((await new GetHouseholdBalance(store, clock).execute(laura, 'casa')).status).toBe(
      'settled',
    );
    const err = await leave.execute(laura, 'casa').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictError);
    const c = err as ConflictError;
    expect(c.problemCode).toBe('household_has_future_expenses');
    expect(c.meta).toMatchObject({
      reason: 'future_expenses',
      purchaseCount: 2,
      expenseCount: 3,
      totalCents: 45_001,
      lastDate: '2027-01-15',
      purchases: [
        {
          installmentGroupId: groupOf(fridge),
          description: 'Geladeira',
          paidByUserId: 'laura',
          count: 2,
          totalCents: 40_001,
          nextDate: '2026-12-15',
          lastDate: '2027-01-15',
        },
        {
          installmentGroupId: null,
          description: 'Conserto',
          paidByUserId: 'sandro',
          count: 1,
          totalCents: 5_000,
          nextDate: '2027-01-05',
        },
      ],
    });
    // Sem as futuras (excluídas), volta a valer a regra do saldo; zerado → sai.
    store.transactions = store.transactions.filter(
      (t) => t.props.occurredOn.toString() <= '2026-11-24',
    );
    await household(laura, 10_000, '2026-11-20');
    const owed = await leave.execute(laura, 'casa').catch((e: unknown) => e);
    expect((owed as ConflictError).meta).toMatchObject({ reason: 'balance_pending' });
    await new RegisterSettlement(store, ids).execute(sandro, 'casa', {
      fromUserId: 'sandro',
      toUserId: 'laura',
      amountCents: 5_000,
      settledOn: '2026-11-24',
    });
    expect(await leave.execute(laura, 'casa')).toEqual({ archived: false });
  });
});

describe('GetMonthRange', () => {
  it('primeiro/último mês por contexto; pessoal de outra pessoa nunca entra', async () => {
    const { store, personal, household } = await setup();
    const range = new GetMonthRange(store, clock);
    expect(await range.execute(sandro, { context: 'all' })).toMatchObject({
      firstMonth: null,
      lastMonth: null,
    });
    await personal(sandro, 'groceries', 1_000, '2026-09-03');
    await personal(sandro, 'shopping', 30_000, '2026-11-10', { installments: 3 }); // até jan/27
    await household(sandro, 10_000, '2026-10-01', { installments: 6 }); // até mar/27
    await personal(laura, 'shopping', 120_000, '2026-11-01', { installments: 12 }); // até out/27

    const mine = await range.execute(sandro, { context: 'personal' });
    expect(mine.currentMonth.toString()).toBe('2026-11');
    expect(mine.maxSelectableMonth.toString()).toBe('2027-01');
    expect([mine.firstMonth?.toString(), mine.lastMonth?.toString()]).toEqual([
      '2026-09',
      '2027-01',
    ]);

    const casal = await range.execute(sandro, { context: 'household', householdId: 'casa' });
    expect([casal.firstMonth?.toString(), casal.lastMonth?.toString()]).toEqual([
      '2026-10',
      '2027-03',
    ]);
    const all = await range.execute(sandro, { context: 'all' });
    expect([all.firstMonth?.toString(), all.lastMonth?.toString()]).toEqual(['2026-09', '2027-03']);

    const lauraAll = await range.execute(laura, { context: 'all' });
    expect(lauraAll.lastMonth?.toString()).toBe('2027-10');
    const lauraCasal = await range.execute(laura, { context: 'household', householdId: 'casa' });
    expect(lauraCasal.lastMonth?.toString()).toBe('2027-03');

    await expect(
      range.execute(ana, { context: 'household', householdId: 'casa' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    const empty = await range.execute(ana, { context: 'all' });
    expect(empty.lastMonth).toBeNull();
    expect(empty.maxSelectableMonth.toString()).toBe('2026-11');
  });

  it('seletor: no máximo 24 meses à frente; passado não reduz abaixo do corrente', async () => {
    const { store, personal } = await setup();
    const range = new GetMonthRange(store, clock);
    await personal(ana, 'shopping', 120_000, '2026-11-01', { installments: 60 }); // até out/2031
    const r = await range.execute(ana, { context: 'personal' });
    expect(r.lastMonth?.toString()).toBe('2031-10');
    expect(r.maxSelectableMonth.toString()).toBe('2028-11');
    await personal(sandro, 'groceries', 1_000, '2026-03-10');
    expect(
      (await range.execute(sandro, { context: 'personal' })).maxSelectableMonth.toString(),
    ).toBe('2026-11');
  });
});

describe('GetInstallmentPurchase', () => {
  it('compra inteira pessoal: total exato, já pago (≤ hoje), restante, estados', async () => {
    const { store, personal } = await setup();
    const created = await personal(sandro, 'shopping', 100_001, '2026-10-24', {
      installments: 3,
      description: 'TV',
    });
    const r = await new GetInstallmentPurchase(store, clock).execute(sandro, groupOf(created));
    expect(r).toMatchObject({ description: 'TV', installmentTotal: 3 });
    expect(r.category.systemKey).toBe('shopping');
    expect(r.lines.map((l) => [l.number, l.transaction.amount.cents, l.status])).toEqual([
      [1, 33_335, 'past'],
      [2, 33_333, 'today'],
      [3, 33_333, 'upcoming'],
    ]);
    expect([r.total.cents, r.paid.cents, r.remaining.cents]).toEqual([100_001, 66_668, 33_333]);
    expect(r.missingNumbers).toEqual([]);
  });

  it('privacidade: pessoal de Laura → 404 para Sandro; casal visível aos dois; ex-membro → 404', async () => {
    const { store, personal, household } = await setup();
    const get = new GetInstallmentPurchase(store, clock);
    const lauras = groupOf(
      await personal(laura, 'shopping', 90_000, '2026-11-24', { installments: 3 }),
    );
    await expect(get.execute(sandro, lauras)).rejects.toBeInstanceOf(NotFoundError);
    await expect(get.execute(ana, lauras)).rejects.toBeInstanceOf(NotFoundError);
    expect((await get.execute(laura, lauras)).total.cents).toBe(90_000);

    const fridge = groupOf(await household(laura, 40_001, '2026-12-15', { installments: 2 }));
    for (const scope of [sandro, laura]) {
      const r = await get.execute(scope, fridge);
      expect(r.reference.props.paidByUserId).toBe('laura');
      expect(r.total.cents).toBe(40_001);
      expect(r.paid.cents).toBe(0);
    }
    await expect(get.execute(ana, fridge)).rejects.toBeInstanceOf(NotFoundError);

    // Laura sai do casal: perde o acesso à compra do casal.
    const h = store.households.get('casa');
    if (!h) throw new Error('casa');
    store.households.set('casa', h.leave('laura', new Date('2026-11-24T16:00:00Z')));
    await expect(get.execute(laura, fridge)).rejects.toBeInstanceOf(NotFoundError);
    await expect(get.execute({ userId: 'laura', householdIds: [] }, fridge)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect((await get.execute(sandro, fridge)).lines).toHaveLength(2);
  });

  it('id que não é grupo de parcelas (lançamento avulso) → 404', async () => {
    const { store, personal } = await setup();
    const [single] = await personal(sandro, 'groceries', 1_000, '2026-11-10');
    if (!single) throw new Error('sem lançamento');
    await expect(
      new GetInstallmentPurchase(store, clock).execute(sandro, single.transaction.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('ListTransactions installments=only', () => {
  it('só parcelados (inclusive futuros), combinável com contexto/categoria/período', async () => {
    const { store, cat, personal, household } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-11-10');
    await personal(sandro, 'shopping', 30_000, '2026-11-10', { installments: 3 });
    await household(sandro, 10_000, '2026-12-01', { installments: 2 });
    await personal(laura, 'shopping', 90_000, '2026-11-24', { installments: 3 });
    const list = new ListTransactions(store);

    const all = await list.execute(sandro, { context: 'all', installments: 'only', limit: 50 });
    expect(all.items).toHaveLength(5);
    expect(all.items.every((i) => i.transaction.props.installment !== null)).toBe(true);
    expect(all.items[0]?.transaction.props.occurredOn.toString()).toBe('2027-01-10');

    const dec = await list.execute(sandro, {
      context: 'personal',
      installments: 'only',
      categoryId: cat('sandro', 'shopping'),
      from: '2026-12-01',
      to: '2026-12-31',
      limit: 50,
    });
    expect(dec.items.map((i) => i.transaction.props.installment?.number)).toEqual([2]);

    const casal = await list.execute(laura, {
      context: 'household',
      householdId: 'casa',
      installments: 'only',
      limit: 50,
    });
    expect(casal.items).toHaveLength(2);

    const without = await list.execute(sandro, { context: 'personal', limit: 50 });
    expect(without.items).toHaveLength(4);
  });
});

/**
 * Cenário das compras agregadas (hoje = 24/11): TV 3x de 24/10 (passou, hoje, 24/12), Notebook
 * 2x de 05/12 (as duas futuras), Freela (receita) 2x de 01/11, avulso "TV a cabo", Geladeira do
 * casal 2x de 15/12 (Laura pagou) e o Celular pessoal de Laura 3x de 24/11.
 */
async function purchasesWorld() {
  const w = await setup();
  const { personal, household } = w;
  const tv = groupOf(
    await personal(sandro, 'shopping', 100_001, '2026-10-24', {
      installments: 3,
      description: 'TV',
      paymentMethod: 'credit',
    }),
  );
  const notebook = groupOf(
    await personal(sandro, 'shopping', 60_000, '2026-12-05', {
      installments: 2,
      description: 'Notebook (1/2)',
      paymentMethod: 'pix',
    }),
  );
  const freela = groupOf(
    await personal(sandro, 'freelance', 20_000, '2026-11-01', {
      installments: 2,
      description: 'Freela',
      type: 'income',
    }),
  );
  await personal(sandro, 'groceries', 1_000, '2026-11-10', { description: 'TV a cabo' });
  const fridge = groupOf(
    await household(laura, 40_001, '2026-12-15', { installments: 2, description: 'Geladeira' }),
  );
  const phone = groupOf(
    await personal(laura, 'shopping', 90_000, '2026-11-24', {
      installments: 3,
      description: 'Celular',
      paymentMethod: 'credit',
    }),
  );
  return { ...w, tv, notebook, freela, fridge, phone };
}

describe('ListInstallmentPurchases', () => {
  it('uma linha por compra, mesmas regras da compra inteira; agregado de todas as páginas', async () => {
    const w = await purchasesWorld();
    const uc = new ListInstallmentPurchases(w.store, clock);
    const all = await uc.execute(sandro, { context: 'all', limit: 20 });
    // Sem período: pela data da parcela de referência (≈ compra), desc.
    expect(all.items.map((p) => p.groupId)).toEqual([w.fridge, w.notebook, w.freela, w.tv]);
    expect(all.purchaseCount).toBe(4);
    // Falta pagar: TV 33.333 + Notebook 60.000 + Geladeira 40.001 (receita parcelada não entra).
    expect(all.remainingCentsTotal).toBe(133_334);
    expect(all.nextCursor).toBeNull();

    const tv = all.items.find((p) => p.groupId === w.tv);
    expect(tv).toMatchObject({ description: 'TV', installmentTotal: 3, paidCount: 2 });
    expect([tv?.total.cents, tv?.paid.cents, tv?.remaining.cents]).toEqual([
      100_001, 66_668, 33_333,
    ]);
    expect(tv?.category.systemKey).toBe('shopping');
    expect(tv?.periodLines).toEqual([]);
    expect([tv?.next?.number, tv?.next?.transaction.props.occurredOn.toString()]).toEqual([
      3,
      '2026-12-24',
    ]);
    const nb = all.items.find((p) => p.groupId === w.notebook);
    expect(nb?.description).toBe('Notebook');
    expect(nb?.next?.number).toBe(1);
    const fridge = all.items.find((p) => p.groupId === w.fridge);
    expect(fridge?.reference.props.paidByUserId).toBe('laura');
  });

  it('com período: só compras com parcela nele, parcelas do período e ordem pela data delas', async () => {
    const w = await purchasesWorld();
    const uc = new ListInstallmentPurchases(w.store, clock);
    const dec = await uc.execute(sandro, {
      context: 'all',
      from: '2026-12-01',
      to: '2026-12-31',
      limit: 20,
    });
    expect(dec.items.map((p) => p.groupId)).toEqual([w.tv, w.fridge, w.notebook, w.freela]);
    expect(dec.items[0]?.periodLines.map((l) => l.number)).toEqual([3]);
    const oct = await uc.execute(sandro, {
      context: 'personal',
      from: '2026-10-01',
      to: '2026-10-31',
      limit: 20,
    });
    expect(oct.items.map((p) => p.groupId)).toEqual([w.tv]);
    expect(oct.purchaseCount).toBe(1);
    expect(oct.remainingCentsTotal).toBe(33_333);
  });

  it('filtros (contexto, categoria, tipo, texto) e cursor sem repetir nem pular', async () => {
    const w = await purchasesWorld();
    const uc = new ListInstallmentPurchases(w.store, clock);
    const shopping = await uc.execute(sandro, {
      context: 'personal',
      categoryId: w.cat('sandro', 'shopping'),
      limit: 20,
    });
    expect(shopping.items.map((p) => p.groupId)).toEqual([w.notebook, w.tv]);
    expect(shopping.remainingCentsTotal).toBe(93_333);
    const income = await uc.execute(sandro, { context: 'personal', type: 'income', limit: 20 });
    expect(income.items.map((p) => p.groupId)).toEqual([w.freela]);
    expect(income.remainingCentsTotal).toBe(0);
    const q = await uc.execute(sandro, { context: 'all', search: 'NOTE', limit: 20 });
    expect(q.items.map((p) => p.groupId)).toEqual([w.notebook]);
    const casal = await uc.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      limit: 20,
    });
    expect(casal.items.map((p) => p.groupId)).toEqual([w.fridge]);

    const p1 = await uc.execute(sandro, { context: 'all', limit: 2 });
    expect(p1.items.map((p) => p.groupId)).toEqual([w.fridge, w.notebook]);
    expect(p1.nextCursor).toEqual({ occurredOn: '2026-12-05', id: w.notebook });
    expect(p1.remainingCentsTotal).toBe(133_334);
    const p2 = await uc.execute(sandro, {
      context: 'all',
      limit: 2,
      cursor: p1.nextCursor ?? undefined,
    });
    expect(p2.items.map((p) => p.groupId)).toEqual([w.freela, w.tv]);
    expect(p2.nextCursor).toBeNull();
    expect(p2.purchaseCount).toBe(4);
  });

  it('paymentMethod: pela parcela de referência; agregados respeitam; nada de outra pessoa', async () => {
    const w = await purchasesWorld();
    const uc = new ListInstallmentPurchases(w.store, clock);
    const credit = await uc.execute(sandro, { context: 'all', paymentMethod: 'credit', limit: 20 });
    // Celular de Laura também é crédito, mas é pessoal dela.
    expect(credit.items.map((p) => p.groupId)).toEqual([w.tv]);
    expect([credit.purchaseCount, credit.remainingCentsTotal]).toEqual([1, 33_333]);
    const pix = await uc.execute(sandro, {
      context: 'personal',
      paymentMethod: 'pix',
      from: '2026-12-01',
      to: '2026-12-31',
      limit: 20,
    });
    expect(pix.items.map((p) => p.groupId)).toEqual([w.notebook]);
    expect(pix.remainingCentsTotal).toBe(60_000);
    const none = await uc.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      paymentMethod: 'credit',
      limit: 20,
    });
    expect([none.items, none.purchaseCount, none.remainingCentsTotal]).toEqual([[], 0, 0]);
    const l = await uc.execute(laura, { context: 'all', paymentMethod: 'credit', limit: 20 });
    expect(l.items.map((p) => p.groupId)).toEqual([w.phone]);
    expect(l.remainingCentsTotal).toBe(60_000);
    const a = await uc.execute(ana, { context: 'all', paymentMethod: 'credit', limit: 20 });
    expect([a.items, a.purchaseCount]).toEqual([[], 0]);
  });

  it('privacidade: pessoais só do dono, casal só de membro ativo; casal fora do scope → 404', async () => {
    const w = await purchasesWorld();
    const uc = new ListInstallmentPurchases(w.store, clock);
    const l = await uc.execute(laura, { context: 'all', limit: 20 });
    expect(l.items.map((p) => p.groupId)).toEqual([w.fridge, w.phone]);
    expect(l.remainingCentsTotal).toBe(40_001 + 60_000);
    const a = await uc.execute(ana, { context: 'all', limit: 20 });
    expect([a.items, a.purchaseCount, a.remainingCentsTotal]).toEqual([[], 0, 0]);
    await expect(
      uc.execute(ana, { context: 'household', householdId: 'casa', limit: 20 }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const h = w.store.households.get('casa');
    if (!h) throw new Error('casa');
    w.store.households.set('casa', h.leave('laura', new Date('2026-11-24T16:00:00Z')));
    const exMember = { userId: 'laura', householdIds: [] };
    const after = await uc.execute(exMember, { context: 'all', limit: 20 });
    expect(after.items.map((p) => p.groupId)).toEqual([w.phone]);
    expect(after.remainingCentsTotal).toBe(60_000);
  });
});

describe('SearchTransactions agrupada', () => {
  it('parcelas da mesma compra = 1 resultado (total, próxima); lista antiga intacta', async () => {
    const w = await purchasesWorld();
    const search = new SearchTransactions(w.store, clock);
    const r = await search.execute(sandro, { query: 'tv', limit: 5 });
    expect(r.personal.total).toBe(4); // 3 parcelas + avulso
    expect(r.personal.items).toHaveLength(4);
    expect(r.personal.resultTotal).toBe(2);
    expect(r.resultTotal).toBe(2);
    const [first, second] = r.personal.results;
    // Representante = a encontrada mais recente até hoje (a de hoje, 2/3).
    expect(first?.view.transaction.props.installment?.number).toBe(2);
    expect(first?.purchase).toMatchObject({ groupId: w.tv, matchedCount: 3, installmentTotal: 3 });
    expect([
      first?.purchase?.total.cents,
      first?.purchase?.remaining.cents,
      first?.purchase?.next?.number,
    ]).toEqual([100_001, 33_333, 3]);
    expect(second?.purchase).toBeNull();
    expect(second?.view.transaction.props.description).toBe('TV a cabo');

    // DTO: 1ª e última parcela existentes ("de 24 out a 24 dez").
    const dto = searchDto(r).personal.results;
    expect([dto[0]?.purchase?.firstDate, dto[0]?.purchase?.lastDate]).toEqual([
      '2026-10-24',
      '2026-12-24',
    ]);
    expect(dto[1]?.purchase).toBeNull();

    const limited = await search.execute(sandro, { query: 'tv', limit: 1 });
    expect(limited.personal.results).toHaveLength(1);
    expect(limited.personal.resultTotal).toBe(2);

    // Todas futuras: representante = a mais próxima (1/2).
    const nb = await search.execute(sandro, { query: 'notebook', limit: 5 });
    expect(nb.personal.results[0]?.view.transaction.props.installment?.number).toBe(1);
  });

  it('privacidade: Laura não acha a TV de Sandro; acha a geladeira do casal agrupada', async () => {
    const w = await purchasesWorld();
    const search = new SearchTransactions(w.store, clock);
    const tv = await search.execute(laura, { query: 'tv', limit: 5 });
    expect([tv.total, tv.resultTotal, tv.personal.results]).toEqual([0, 0, []]);
    const g = await search.execute(laura, { query: 'geladeira', limit: 5 });
    expect(g.households[0]?.results).toHaveLength(1);
    expect(g.households[0]?.results[0]?.purchase?.groupId).toBe(w.fridge);
    const other = await search.execute(ana, { query: 'geladeira', limit: 5 });
    expect([other.total, other.households]).toEqual([0, []]);
  });
});
