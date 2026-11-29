import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import {
  BATCH_FORBIDDEN_MESSAGE,
  UpdateTransaction,
} from '../../src/application/use-cases/transactions/update-transaction.js';
import { NotFoundError, ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { Transaction } from '../../src/domain/transaction.js';
import { InMemoryStore } from '../support/in-memory.js';

/** Edição em lote de parcelas (`scope` this/following/all) no UpdateTransaction. */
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
  const tv = async (scope: AccessScope, installments?: number) =>
    (
      await create.execute(scope, {
        context: 'personal',
        type: 'expense',
        amountCents: 300000,
        categoryId: cat(scope.userId, 'shopping'),
        occurredOn: '2026-11-10',
        description: 'TV',
        bank: 'nubank',
        paymentMethod: 'credit',
        ...(installments ? { installments } : {}),
      })
    ).map((v) => v.transaction);
  const sofa = async (installments: number) =>
    (
      await create.execute(sandro, {
        context: 'household',
        householdId: 'casa',
        type: 'expense',
        amountCents: 100000,
        categoryId: cat('casa', 'shopping'),
        occurredOn: '2026-11-10',
        description: 'Sofá',
        paidByUserId: 'sandro',
        installments,
      })
    ).map((v) => v.transaction);
  const byGroup = (first: Transaction | undefined) => {
    const groupId = first?.props.installment?.groupId ?? '';
    return store.transactions
      .filter((t) => t.props.installment?.groupId === groupId)
      .sort((a, b) => (a.props.installment?.number ?? 0) - (b.props.installment?.number ?? 0));
  };
  return { store, cat, tv, sofa, byGroup, update: new UpdateTransaction(store) };
}

const fill = (n: number, value: string): string[] => Array.from({ length: n }, () => value);

describe('UpdateTransaction com scope', () => {
  it('this (padrão): só a parcela pedida', async () => {
    const { tv, byGroup, update } = await setup();
    const parcels = await tv(sandro, 10);
    const r = await update.execute(sandro, parcels[2]?.id ?? '', { bank: 'itau' });
    expect(r.updatedCount).toBe(1);
    expect(byGroup(parcels[0]).map((t) => t.props.bank)).toEqual([
      ...fill(2, 'nubank'),
      'itau',
      ...fill(7, 'nubank'),
    ]);
  });

  it('all: banco, descrição, categoria e forma em todas as parcelas; devolve a pedida', async () => {
    const { tv, byGroup, update, cat } = await setup();
    const parcels = await tv(sandro, 10);
    const r = await update.execute(sandro, parcels[4]?.id ?? '', {
      scope: 'all',
      bank: 'itau',
      description: 'TV da sala',
      categoryId: cat('sandro', 'leisure'),
      paymentMethod: 'debit',
    });
    expect(r.updatedCount).toBe(10);
    expect(r.transaction.id).toBe(parcels[4]?.id);
    expect(r.category.systemKey).toBe('leisure');
    const all = byGroup(parcels[0]);
    expect(new Set(all.map((t) => t.props.bank))).toEqual(new Set(['itau']));
    expect(new Set(all.map((t) => t.props.description))).toEqual(new Set(['TV da sala']));
    expect(new Set(all.map((t) => t.props.paymentMethod))).toEqual(new Set(['debit']));
    expect(new Set(all.map((t) => t.categoryId))).toEqual(new Set([cat('sandro', 'leisure')]));
    // Valor e data de cada parcela não mudam.
    expect(all.map((t) => t.amount.cents)).toEqual(parcels.map((t) => t.amount.cents));
    expect(all.map((t) => t.props.occurredOn.toString())).toEqual(
      parcels.map((t) => t.props.occurredOn.toString()),
    );
  });

  it('following a partir da 3ª de 10: só 3..10', async () => {
    const { tv, byGroup, update } = await setup();
    const parcels = await tv(sandro, 10);
    const r = await update.execute(sandro, parcels[2]?.id ?? '', {
      scope: 'following',
      bank: 'bradesco',
    });
    expect(r.updatedCount).toBe(8);
    expect(byGroup(parcels[0]).map((t) => t.props.bank)).toEqual([
      ...fill(2, 'nubank'),
      ...fill(8, 'bradesco'),
    ]);
  });

  it.each([{ amountCents: 100 }, { occurredOn: '2026-12-01' }, { type: 'income' as const }])(
    'valor/data/tipo com scope ≠ this → ValidationError (%o) e nada muda',
    async (change) => {
      const { tv, byGroup, update } = await setup();
      const parcels = await tv(sandro, 3);
      for (const scope of ['all', 'following'] as const) {
        const error = await update
          .execute(sandro, parcels[0]?.id ?? '', { scope, bank: 'itau', ...change })
          .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toBe(BATCH_FORBIDDEN_MESSAGE);
        expect((error as ValidationError).issues[0]?.field).toBe('scope');
      }
      expect(byGroup(parcels[0]).map((t) => t.props.bank)).toEqual(fill(3, 'nubank'));
    },
  );

  it('não parcelado com scope all → vale como this (inclusive valor)', async () => {
    const { tv, update } = await setup();
    const [single] = await tv(sandro);
    const r = await update.execute(sandro, single?.id ?? '', { scope: 'all', amountCents: 5000 });
    expect(r.updatedCount).toBe(1);
    expect(r.transaction.amount.cents).toBe(5000);
  });

  it('casal: categoria e quem pagou em lote; banco recusado', async () => {
    const { sofa, byGroup, update, cat } = await setup();
    const parcels = await sofa(4);
    const r = await update.execute(laura, parcels[1]?.id ?? '', {
      scope: 'all',
      categoryId: cat('casa', 'housing'),
      paidByUserId: 'laura',
    });
    expect(r.updatedCount).toBe(4);
    const all = byGroup(parcels[0]);
    expect(new Set(all.map((t) => t.props.paidByUserId))).toEqual(new Set(['laura']));
    expect(new Set(all.map((t) => t.categoryId))).toEqual(new Set([cat('casa', 'housing')]));
    await expect(
      update.execute(laura, parcels[1]?.id ?? '', { scope: 'all', bank: 'itau' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('casal: quem pagou em lote não pode ser ex-membro', async () => {
    const { store, sofa, update } = await setup();
    const parcels = await sofa(3);
    const casa = store.households.get('casa');
    if (!casa) throw new Error('casa');
    store.households.set('casa', casa.leave('laura', new Date('2026-11-20')));
    await expect(
      update.execute(sandro, parcels[0]?.id ?? '', { scope: 'all', paidByUserId: 'laura' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('isolamento: outro usuário não altera parcelas alheias (nem em lote)', async () => {
    const { tv, sofa, byGroup, update } = await setup();
    const parcels = await tv(sandro, 3);
    for (const scope of [laura, ana]) {
      await expect(
        update.execute(scope, parcels[0]?.id ?? '', { scope: 'all', bank: 'itau' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    }
    const shared = await sofa(3);
    await expect(
      update.execute(ana, shared[0]?.id ?? '', { scope: 'all', description: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(new Set(byGroup(parcels[0]).map((t) => t.props.bank))).toEqual(new Set(['nubank']));
  });
});

describe('UpdateTransaction em lote: descrição com sufixo "(n/t)"', () => {
  /** Parcelas como as do seed: "Seguro do carro (n/10)". */
  async function seguro() {
    const env = await setup();
    const parcels = await env.tv(sandro, 10);
    for (const [i, t] of env.store.transactions.entries()) {
      const inst = t.props.installment;
      if (inst && inst.groupId === parcels[0]?.props.installment?.groupId) {
        env.store.transactions[i] = Transaction.restore({
          ...t.props,
          description: `Seguro do carro (${String(inst.number)}/10)`,
        });
      }
    }
    return { ...env, parcels };
  }
  const suffixed = (base: string, from = 1) =>
    Array.from({ length: 11 - from }, (_, i) => `${base} (${String(i + from)}/10)`);

  it('all com sufixo digitado: cada parcela mantém o próprio número', async () => {
    const { parcels, byGroup, update } = await seguro();
    const r = await update.execute(sandro, parcels[2]?.id ?? '', {
      scope: 'all',
      description: 'Seguro auto (3/10)',
    });
    expect(r.transaction.props.description).toBe('Seguro auto (3/10)');
    expect(byGroup(parcels[0]).map((t) => t.props.description)).toEqual(suffixed('Seguro auto'));
  });

  it('all sem sufixo digitado: mantém o sufixo de cada parcela', async () => {
    const { parcels, byGroup, update } = await seguro();
    await update.execute(sandro, parcels[0]?.id ?? '', {
      scope: 'all',
      description: 'Seguro auto',
    });
    expect(byGroup(parcels[0]).map((t) => t.props.description)).toEqual(suffixed('Seguro auto'));
  });

  it('following: só 3..10 com o sufixo delas; 1 e 2 intactas', async () => {
    const { parcels, byGroup, update } = await seguro();
    await update.execute(sandro, parcels[2]?.id ?? '', {
      scope: 'following',
      description: 'Seguro auto (3/10)',
    });
    expect(byGroup(parcels[0]).map((t) => t.props.description)).toEqual([
      'Seguro do carro (1/10)',
      'Seguro do carro (2/10)',
      ...suffixed('Seguro auto', 3),
    ]);
  });

  it('parcelas sem sufixo: o sufixo digitado não é copiado', async () => {
    const { tv, byGroup, update } = await setup();
    const parcels = await tv(sandro, 3);
    await update.execute(sandro, parcels[1]?.id ?? '', { scope: 'all', description: 'TV (2/3)' });
    expect(byGroup(parcels[0]).map((t) => t.props.description)).toEqual(fill(3, 'TV'));
  });

  it('this: a descrição vai como digitada', async () => {
    const { parcels, update } = await seguro();
    const r = await update.execute(sandro, parcels[2]?.id ?? '', { description: 'Seguro auto' });
    expect(r.transaction.props.description).toBe('Seguro auto');
  });
});
