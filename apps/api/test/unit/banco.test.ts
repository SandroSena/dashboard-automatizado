import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { GetSpendingByBank } from '../../src/application/use-cases/dashboard/get-spending-by-bank.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { ListInstallmentPurchases } from '../../src/application/use-cases/transactions/list-installment-purchases.js';
import { ListTransactions } from '../../src/application/use-cases/transactions/list-transactions.js';
import { UpdateTransaction } from '../../src/application/use-cases/transactions/update-transaction.js';
import { ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { Transaction, type Bank } from '../../src/domain/transaction.js';
import { InMemoryStore } from '../support/in-memory.js';

/** Banco do lançamento: obrigatório nos novos, filtro, edição e gastos por banco. */
const clock = { now: () => new Date('2026-11-24T15:00:00Z') };
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

async function setup() {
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
  const create = new CreateTransaction(store, { next: store.nextId });
  const personal = (
    scope: AccessScope,
    amountCents: number,
    bank: Bank,
    extra: { occurredOn?: string; installments?: number; type?: 'income' } = {},
  ) =>
    create.execute(scope, {
      context: 'personal',
      type: extra.type ?? 'expense',
      amountCents,
      categoryId: cat(scope.userId, extra.type === 'income' ? 'salary' : 'groceries'),
      occurredOn: extra.occurredOn ?? '2026-11-10',
      description: 'x',
      bank,
      ...(extra.installments ? { installments: extra.installments } : {}),
    });
  const household = (scope: AccessScope, amountCents: number, occurredOn = '2026-11-10') =>
    create.execute(scope, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents,
      categoryId: cat('casa', 'groceries'),
      occurredOn,
      description: 'Mercado do casal',
      paidByUserId: scope.userId,
    });
  /** Simula lançamento antigo (anterior ao campo): banco `null`. */
  const makeLegacy = (id: string) => {
    const i = store.transactions.findIndex((t) => t.id === id);
    const t = store.transactions[i];
    if (!t) throw new Error(id);
    store.transactions[i] = Transaction.restore({ ...t.props, bank: null });
  };
  return { store, cat, create, personal, household, makeLegacy };
}

describe('CreateTransaction com banco', () => {
  it('sem banco → ValidationError no campo bank', async () => {
    const { create, cat } = await setup();
    const error = await create
      .execute(sandro, {
        context: 'personal',
        type: 'expense',
        amountCents: 100,
        categoryId: cat('sandro', 'groceries'),
        occurredOn: '2026-11-10',
        description: 'x',
      } as unknown as Parameters<CreateTransaction['execute']>[1])
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.field).toBe('bank');
  });

  it('parcelado: todas as parcelas com o mesmo banco; casal fica sem banco', async () => {
    const { personal, household } = await setup();
    const parcels = await personal(sandro, 900, 'itau', { installments: 3 });
    expect(parcels.map((v) => v.transaction.props.bank)).toEqual(['itau', 'itau', 'itau']);
    const [h] = await household(laura, 500);
    expect(h?.transaction.props).toMatchObject({ bank: null, paidByUserId: 'laura' });
  });

  it('casal com banco → ValidationError (criar e editar)', async () => {
    const { store, create, cat, household } = await setup();
    const error = await create
      .execute(sandro, {
        context: 'household',
        householdId: 'casa',
        type: 'expense',
        amountCents: 100,
        categoryId: cat('casa', 'groceries'),
        occurredOn: '2026-11-10',
        description: 'x',
        paidByUserId: 'sandro',
        bank: 'nubank',
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.field).toBe('bank');
    const [h] = await household(sandro, 100);
    await expect(
      new UpdateTransaction(store).execute(sandro, h?.transaction.id ?? '', { bank: 'itau' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('UpdateTransaction com banco', () => {
  it('troca o banco e mantém nos campos não alterados', async () => {
    const { store, personal } = await setup();
    const [v] = await personal(sandro, 100, 'nubank');
    const id = v?.transaction.id ?? '';
    const update = new UpdateTransaction(store);
    expect((await update.execute(sandro, id, { bank: 'other' })).transaction.props.bank).toBe(
      'other',
    );
    expect((await update.execute(sandro, id, { amountCents: 5 })).transaction.props.bank).toBe(
      'other',
    );
  });
});

describe('ListTransactions / ListInstallmentPurchases: filtro por banco', () => {
  it('um banco, "none" (só pessoais antigos, nunca o casal) e só o que o scope vê', async () => {
    const { store, personal, household, makeLegacy } = await setup();
    await personal(sandro, 100, 'nubank');
    const [old] = await personal(sandro, 200, 'itau');
    makeLegacy(old?.transaction.id ?? '');
    await household(laura, 300);
    await personal(laura, 400, 'nubank');
    const list = new ListTransactions(store);
    const nubank = await list.execute(sandro, { context: 'all', bank: 'nubank', limit: 50 });
    expect(nubank.items.map((v) => v.transaction.amount.cents)).toEqual([100]);
    const none = await list.execute(sandro, { context: 'all', bank: 'none', limit: 50 });
    expect(none.items.map((v) => v.transaction.amount.cents)).toEqual([200]);
    const coupleNone = await list.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      bank: 'none',
      limit: 50,
    });
    expect(coupleNone.items).toEqual([]);
  });

  it('compras parceladas filtram pelo banco da parcela de referência', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 900, 'itau', { installments: 3 });
    await personal(sandro, 600, 'nubank', { installments: 2 });
    const list = new ListInstallmentPurchases(store, clock);
    const r = await list.execute(sandro, { context: 'personal', bank: 'itau', limit: 20 });
    expect(r.items.map((p) => p.total.cents)).toEqual([900]);
    expect(r.items[0]?.reference.props.bank).toBe('itau');
  });
});

describe('GetSpendingByBank', () => {
  it('pessoal: só despesas do dono no mês até hoje, maior primeiro, bucket sem banco', async () => {
    const { store, personal, household, makeLegacy } = await setup();
    await personal(sandro, 1_000, 'nubank');
    await personal(sandro, 500, 'nubank', { occurredOn: '2026-11-01' });
    await personal(sandro, 3_000, 'itau');
    const [old] = await personal(sandro, 700, 'bradesco');
    makeLegacy(old?.transaction.id ?? '');
    await personal(sandro, 9_000, 'itau', { type: 'income' }); // receita não entra
    await personal(sandro, 8_000, 'itau', { occurredOn: '2026-11-25' }); // depois de hoje
    await personal(sandro, 8_000, 'itau', { occurredOn: '2026-10-31' }); // outro mês
    await personal(laura, 50_000, 'nubank'); // de outra pessoa
    await household(sandro, 20_000); // do casal: nunca entra (nem a metade)
    const r = await new GetSpendingByBank(store, clock).execute(sandro, {});
    expect(r.isPartialMonth).toBe(true);
    expect(r.totalCents).toBe(5_200);
    expect(r.items.map((i) => [i.bank, i.totalCents, i.count])).toEqual([
      ['itau', 3_000, 1],
      ['nubank', 1_500, 2],
      [null, 700, 1],
    ]);
    expect(r.items[0]?.share).toBeCloseTo(3_000 / 5_200);
  });

  it('só pessoal: Laura vê os dela; Ana (sem lançamentos) vê vazio; mês futuro conta o já lançado', async () => {
    const { store, personal, household } = await setup();
    await household(sandro, 1_001);
    await personal(laura, 2_000, 'itau');
    await personal(sandro, 9_999, 'nubank', { occurredOn: '2026-12-10' });
    const uc = new GetSpendingByBank(store, clock);
    const byLaura = await uc.execute(laura, {});
    expect(byLaura.items.map((i) => [i.bank, i.totalCents])).toEqual([['itau', 2_000]]);
    expect((await uc.execute(ana, {})).items).toEqual([]);
    const dec = await uc.execute(sandro, { month: '2026-12' });
    expect(dec.monthStatus).toBe('future');
    expect(dec.items.map((i) => [i.bank, i.totalCents])).toEqual([['nubank', 9_999]]);
  });
});
