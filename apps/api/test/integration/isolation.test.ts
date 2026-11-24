/**
 * Suíte de isolamento (ADR 0006/0014): mesmo com SQL direto pelo papel da API, o RLS impede que
 * um usuário leia/altere/agregue dados de outro; CHECKs/FKs garantem as regras do casal.
 */
import { randomUUIDv7 } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resolveAccessScope } from '../../src/infra/repositories/drizzle-repositories.js';
import {
  categories,
  householdInvites,
  householdMembers,
  households,
  transactions,
} from '../../src/infra/db/schema/index.js';
import { withInviteScope, withScope } from '../../src/infra/db/scope.js';
import {
  categoryId,
  createHarness,
  createHouseholdFixture,
  registerUser,
} from '../support/harness.js';

const h = createHarness();

let sandro: string;
let laura: string;
let ana: string;
let bruno: string;
let casa: string; // Sandro + Laura
let ape: string; // Ana + Bruno

beforeEach(async () => {
  await h.reset();
  sandro = (await registerUser(h.server, 'sandro@exemplo.com', 'Sandro')).id;
  laura = (await registerUser(h.server, 'laura@exemplo.com', 'Laura')).id;
  ana = (await registerUser(h.server, 'ana@exemplo.com', 'Ana')).id;
  bruno = (await registerUser(h.server, 'bruno@exemplo.com', 'Bruno')).id;
  casa = await createHouseholdFixture(h, 'Casa', [sandro, laura]);
  ape = await createHouseholdFixture(h, 'Apê', [ana, bruno]);
});
afterAll(() => h.close());

type NewTx = typeof transactions.$inferInsert;

async function personalExpense(ownerId: string, amountCents = 4500): Promise<string> {
  const id = randomUUIDv7();
  const cat = await categoryId(h, { ownerId }, 'restaurants');
  await withScope(h.app.db, ownerId, (tx) =>
    tx.insert(transactions).values({
      id,
      ownerId,
      type: 'expense',
      amountCents,
      occurredOn: '2026-11-23',
      description: 'iFood',
      categoryId: cat,
      createdByUserId: ownerId,
    }),
  );
  return id;
}

async function householdExpense(
  householdId: string,
  by: string,
  paidBy: string,
  amountCents: number,
): Promise<string> {
  const id = randomUUIDv7();
  const cat = await categoryId(h, { householdId }, 'groceries');
  await withScope(h.app.db, by, (tx) =>
    tx.insert(transactions).values({
      id,
      householdId,
      type: 'expense',
      amountCents,
      occurredOn: '2026-11-20',
      description: 'Mercado do mês',
      categoryId: cat,
      paidByUserId: paidBy,
      createdByUserId: by,
    }),
  );
  return id;
}

/** Insere como dono do banco (sem RLS) para isolar o efeito de CHECK/FK. */
async function rawInsert(values: Partial<NewTx>): Promise<void> {
  await h.owner.db.insert(transactions).values({
    id: randomUUIDv7(),
    type: 'expense',
    amountCents: 100,
    occurredOn: '2026-11-01',
    description: 'x',
    createdByUserId: sandro,
    categoryId: await categoryId(h, { ownerId: sandro }, 'other'),
    ...values,
  });
}

/** Erro do Postgres (o Drizzle embrulha o erro do pg em `cause`). */
const pgError = (code: string, constraint?: string): unknown => {
  const cause: unknown = expect.objectContaining({ code, ...(constraint ? { constraint } : {}) });
  return expect.objectContaining({ cause });
};

describe('papel da API', () => {
  it('não é superusuário nem tem BYPASSRLS', async () => {
    const { rows } = await h.app.pool.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      'select rolsuper, rolbypassrls from pg_roles where rolname = current_user',
    );
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('tabelas financeiras com RLS enable + force', async () => {
    const { rows } = await h.owner.pool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `select relname, relrowsecurity, relforcerowsecurity from pg_class
       where relname in ('transactions','categories','budgets','settlements','dashboard_layouts')
       order by relname`,
    );
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.relrowsecurity && r.relforcerowsecurity)).toBe(true);
  });

  it('não acessa a tabela de controle de migrações', async () => {
    await expect(h.app.pool.query('select * from app_migrations.applied')).rejects.toMatchObject({
      code: '42501',
    });
  });
});

describe('RLS: transações pessoais', () => {
  it('B não lê as transações pessoais de A (nem em agregação)', async () => {
    const id = await personalExpense(sandro, 4500);
    const asLaura = await withScope(h.app.db, laura, async (tx) => ({
      rows: await tx.select().from(transactions).where(eq(transactions.id, id)),
      total: await tx.execute<{ total: string | null }>(
        sql`select sum(amount_cents) as total from transactions where owner_id = ${sandro}`,
      ),
    }));
    expect(asLaura.rows).toHaveLength(0);
    expect(asLaura.total.rows[0]?.total).toBeNull();

    const asSandro = await withScope(h.app.db, sandro, (tx) =>
      tx.select().from(transactions).where(eq(transactions.id, id)),
    );
    expect(asSandro).toHaveLength(1);
  });

  it('B não altera nem apaga transações de A', async () => {
    const id = await personalExpense(sandro, 4500);
    await withScope(h.app.db, laura, async (tx) => {
      const updated = await tx
        .update(transactions)
        .set({ amountCents: 1 })
        .where(eq(transactions.id, id))
        .returning({ id: transactions.id });
      const deleted = await tx
        .delete(transactions)
        .where(eq(transactions.id, id))
        .returning({ id: transactions.id });
      expect(updated).toHaveLength(0);
      expect(deleted).toHaveLength(0);
    });
    const { rows } = await h.owner.pool.query<{ amount_cents: string }>(
      'select amount_cents from transactions where id = $1',
      [id],
    );
    expect(rows[0]?.amount_cents).toBe('4500');
  });

  it('B não cria transação em nome de A (WITH CHECK)', async () => {
    const cat = await categoryId(h, { ownerId: sandro }, 'restaurants');
    await expect(
      withScope(h.app.db, laura, (tx) =>
        tx.insert(transactions).values({
          id: randomUUIDv7(),
          ownerId: sandro,
          type: 'expense',
          amountCents: 100,
          occurredOn: '2026-11-01',
          description: 'forjada',
          categoryId: cat,
          createdByUserId: laura,
        }),
      ),
    ).rejects.toEqual(pgError('42501'));
  });

  it('sem app.user_id (fora de withScope) nada é visível — falha fechada', async () => {
    await personalExpense(sandro);
    const { rows } = await h.app.pool.query('select * from transactions');
    expect(rows).toHaveLength(0);
    const cats = await h.app.pool.query('select * from categories');
    expect(cats.rows).toHaveLength(0);
  });

  it('o escopo é local à transação (não vaza para a próxima conexão do pool)', async () => {
    await personalExpense(sandro);
    await withScope(h.app.db, sandro, () => Promise.resolve());
    const { rows } = await h.app.pool.query<{ v: string | null }>(
      "select nullif(current_setting('app.user_id', true), '') as v",
    );
    expect(rows[0]?.v).toBeNull();
  });

  it('categorias pessoais de A são invisíveis para B', async () => {
    const asLaura = await withScope(h.app.db, laura, (tx) =>
      tx.select().from(categories).where(eq(categories.ownerId, sandro)),
    );
    expect(asLaura).toHaveLength(0);
  });
});

describe('RLS: casal', () => {
  it('membros veem as despesas do casal; dados pessoais do parceiro não', async () => {
    await personalExpense(sandro, 4500);
    const shared = await householdExpense(casa, sandro, laura, 12000);
    const visible = await withScope(h.app.db, laura, (tx) =>
      tx.select({ id: transactions.id }).from(transactions),
    );
    expect(visible.map((r) => r.id)).toEqual([shared]);
  });

  it('membro de outro casal não vê o casal, os membros, as categorias nem as despesas', async () => {
    await householdExpense(casa, sandro, sandro, 30000);
    const seen = await withScope(h.app.db, ana, async (tx) => ({
      households: await tx.select().from(households),
      members: await tx.select().from(householdMembers),
      categories: await tx.select().from(categories).where(eq(categories.householdId, casa)),
      transactions: await tx.select().from(transactions).where(eq(transactions.householdId, casa)),
    }));
    expect(seen.households.map((x) => x.id)).toEqual([ape]);
    expect(new Set(seen.members.map((m) => m.householdId))).toEqual(new Set([ape]));
    expect(seen.categories).toHaveLength(0);
    expect(seen.transactions).toHaveLength(0);
  });

  it('AccessScope resolvido da sessão só contém os casais do usuário', async () => {
    expect(await resolveAccessScope(h.app.db, ana)).toEqual({ userId: ana, householdIds: [ape] });
    expect(await resolveAccessScope(h.app.db, sandro)).toEqual({
      userId: sandro,
      householdIds: [casa],
    });
  });

  it('ninguém entra num casal alheio sem convite (política de insert)', async () => {
    await expect(
      withScope(h.app.db, ana, (tx) =>
        tx.insert(householdMembers).values({ householdId: casa, userId: ana, role: 'member' }),
      ),
    ).rejects.toEqual(pgError('42501'));
  });

  it('não-membro não lança no casal, nem com SQL direto', async () => {
    const cat = await categoryId(h, { householdId: casa }, 'groceries');
    await expect(
      withScope(h.app.db, ana, (tx) =>
        tx.insert(transactions).values({
          id: randomUUIDv7(),
          householdId: casa,
          type: 'expense',
          amountCents: 100,
          occurredOn: '2026-11-01',
          description: 'invasão',
          categoryId: cat,
          paidByUserId: sandro,
          createdByUserId: ana,
        }),
      ),
    ).rejects.toEqual(pgError('42501'));
  });

  it('convites: invisíveis sem o hash; com o hash, só aquele convite', async () => {
    const hash = 'b'.repeat(64);
    await h.owner.pool.query(
      `insert into household_invites (id, household_id, invited_by_user_id, token_hash, expires_at)
       values ($1, $2, $3, $4, now() + interval '7 days'), ($5, $6, $7, $8, now() + interval '7 days')`,
      [randomUUIDv7(), casa, sandro, hash, randomUUIDv7(), ape, ana, 'c'.repeat(64)],
    );
    const { rows } = await h.app.pool.query('select * from household_invites');
    expect(rows).toHaveLength(0);
    const withHash = await withInviteScope(h.app.db, { tokenHash: hash }, (tx) =>
      tx.select().from(householdInvites),
    );
    expect(withHash.map((i) => i.householdId)).toEqual([casa]);
  });
});

describe('CHECKs e FKs (regras no banco)', () => {
  it('owner XOR household: nenhum dos dois ou os dois → violação', async () => {
    await expect(rawInsert({ ownerId: null, householdId: null })).rejects.toEqual(
      pgError('23514', 'transactions_owner_xor_household_chk'),
    );
    await expect(
      rawInsert({ ownerId: sandro, householdId: casa, paidByUserId: sandro }),
    ).rejects.toEqual(pgError('23514', 'transactions_owner_xor_household_chk'));
  });

  it('casal só aceita despesa', async () => {
    const cat = await categoryId(h, { householdId: casa }, 'groceries');
    await expect(
      rawInsert({ householdId: casa, type: 'income', categoryId: cat, paidByUserId: sandro }),
    ).rejects.toEqual(pgError('23514', 'transactions_household_expense_only_chk'));
  });

  it('paid_by obrigatório no casal e proibido no pessoal', async () => {
    const cat = await categoryId(h, { householdId: casa }, 'groceries');
    await expect(rawInsert({ householdId: casa, categoryId: cat })).rejects.toEqual(
      pgError('23514', 'transactions_paid_by_household_only_chk'),
    );
    await expect(rawInsert({ ownerId: sandro, paidByUserId: sandro })).rejects.toEqual(
      pgError('23514', 'transactions_paid_by_household_only_chk'),
    );
  });

  it('paid_by precisa ser membro do casal', async () => {
    const cat = await categoryId(h, { householdId: casa }, 'groceries');
    await expect(
      rawInsert({ householdId: casa, categoryId: cat, paidByUserId: ana }),
    ).rejects.toEqual(pgError('23503', 'transactions_paid_by_member_fk'));
  });

  it('categoria precisa ser do mesmo contexto e do mesmo tipo', async () => {
    const lauraCat = await categoryId(h, { ownerId: laura }, 'restaurants');
    await expect(rawInsert({ ownerId: sandro, categoryId: lauraCat })).rejects.toEqual(
      pgError('23503', 'transactions_owner_category_fk'),
    );
    const salary = await categoryId(h, { ownerId: sandro }, 'salary');
    await expect(rawInsert({ ownerId: sandro, categoryId: salary })).rejects.toEqual(
      pgError('23503', 'transactions_owner_category_fk'),
    );
    const apeCat = await categoryId(h, { householdId: ape }, 'groceries');
    await expect(
      rawInsert({ householdId: casa, categoryId: apeCat, paidByUserId: sandro }),
    ).rejects.toEqual(pgError('23503', 'transactions_household_category_fk'));
  });

  it('valor precisa ser positivo', async () => {
    await expect(rawInsert({ ownerId: sandro, amountCents: 0 })).rejects.toEqual(
      pgError('23514', 'transactions_amount_positive_chk'),
    );
  });

  it('categorias do casal só de despesa', async () => {
    await expect(
      h.owner.pool.query(
        `insert into categories (id, household_id, kind, name, color_index) values ($1, $2, 'income', 'Salário', 1)`,
        [randomUUIDv7(), casa],
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'categories_household_expense_only_chk' });
  });

  it('seed de categorias é idempotente', async () => {
    const before = await h.owner.pool.query('select count(*)::int as n from categories');
    const { SeedDefaultCategories } =
      await import('../../src/application/use-cases/seed-default-categories.js');
    const { DrizzleUnitOfWork } =
      await import('../../src/infra/repositories/drizzle-repositories.js');
    const { uuidV7 } = await import('../../src/infra/system.js');
    const seed = new SeedDefaultCategories(new DrizzleUnitOfWork(h.app.db, uuidV7));
    expect(
      await seed.execute(
        { userId: sandro, householdIds: [] },
        { kind: 'personal', ownerId: sandro },
      ),
    ).toBe(0);
    const after = await h.owner.pool.query('select count(*)::int as n from categories');
    expect(after.rows[0]).toEqual(before.rows[0]);
    // 4 usuários × 19 + 2 casais × 14
    expect(after.rows[0]).toEqual({ n: 4 * 19 + 2 * 14 });
  });
});
