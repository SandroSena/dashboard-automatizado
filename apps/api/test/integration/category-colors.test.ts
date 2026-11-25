/**
 * Cores das categorias (Fase 5, opção 3): só as 8 despesas principais têm cor; "Outros" e as
 * demais nascem neutras (`colorIndex: null`); a cor de "Outros" (8) foi para "Contas da casa".
 * Nas receitas, só "Outras receitas" fica neutra (como "Outros"); as demais mantêm a cor.
 * Cobre as categorias padrão de quem se cadastra (pessoal e casal), o contrato HTTP
 * (criar/alterar com `null`) e a migração de dados 0009 (up e down), que só mexe onde a cor
 * ainda é a original do padrão.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, LEGACY_DEFAULT_COLORS } from '../../src/domain/default-categories.js';
import { migrateDown, migrateUp, migrationStatus } from '../../src/infra/db/migrator.js';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createWorld,
  type World,
} from '../support/harness.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

const MIGRATION = '0009_category_colors_neutral';

/** Mapa aprovado (opção 3) para as despesas padrão. */
const NEW_EXPENSE_COLORS: Record<string, number | null> = {
  housing: 1,
  groceries: 2,
  restaurants: 3,
  transport: 4,
  health: 5,
  leisure: 6,
  subscriptions: 7,
  utilities: 8,
  other: null,
  education: null,
  shopping: null,
  pets: null,
  travel: null,
  gifts: null,
};

/** Receitas padrão (só no pessoal): "Outras receitas" neutra; as demais mantêm a cor. */
const NEW_INCOME_COLORS: Record<string, number | null> = {
  salary: 1,
  freelance: 2,
  investment_income: 3,
  refund: 4,
  other_income: null,
};
const LEGACY_INCOME_COLORS: Record<string, number | null> = {
  ...NEW_INCOME_COLORS,
  other_income: LEGACY_DEFAULT_COLORS.other_income ?? null,
};

type Where = { ownerId: string } | { householdId: string };

/** `system_key → color_index` das categorias padrão de um contexto e tipo (sem RLS). */
async function expenseColors(
  where: Where,
  kind: 'expense' | 'income' = 'expense',
): Promise<Record<string, number | null>> {
  const [col, value] =
    'ownerId' in where ? ['owner_id', where.ownerId] : ['household_id', where.householdId];
  const { rows } = await h.owner.pool.query<{ system_key: string; color_index: number | null }>(
    `select system_key, color_index from categories
      where ${col} = $1 and system_key is not null and kind = $2`,
    [value, kind],
  );
  return Object.fromEntries(rows.map((r) => [r.system_key, r.color_index]));
}

async function setColor(where: Where, systemKey: string, color: number | null): Promise<void> {
  await h.owner.pool.query('update categories set color_index = $1 where id = $2', [
    color,
    await categoryId(h, where, systemKey),
  ]);
}

async function migrate(direction: 'up' | 'down'): Promise<void> {
  const client = await h.owner.pool.connect();
  try {
    if (direction === 'down') {
      expect(await migrateDown(client, { steps: 1 })).toEqual([MIGRATION]);
    } else {
      expect(await migrateUp(client)).toEqual([MIGRATION]);
    }
  } finally {
    client.release();
  }
}

describe('categorias padrão (novos usuários e casais)', () => {
  it('8 principais com cor distinta 1..8; Outros e as demais neutras — pessoal e casal', async () => {
    expect(await expenseColors({ ownerId: w.ana.id })).toEqual(NEW_EXPENSE_COLORS);
    expect(await expenseColors({ householdId: w.ape })).toEqual(NEW_EXPENSE_COLORS);
    expect(await expenseColors({ ownerId: w.ana.id }, 'income')).toEqual(NEW_INCOME_COLORS);
    const colored = DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense' && c.colorIndex);
    expect(colored.map((c) => c.colorIndex).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('DTOs trazem `colorIndex: null` nas neutras (lista e agregação)', async () => {
    const list = (
      await call(h.server, 'GET', '/api/categories', { cookie: w.sandro.cookie })
    ).json<{ items: { systemKey: string | null; colorIndex: number | null }[] }>();
    const bySystemKey = new Map(list.items.map((c) => [c.systemKey, c.colorIndex]));
    expect(bySystemKey.get('other')).toBeNull();
    expect(bySystemKey.get('utilities')).toBe(8);
    expect(bySystemKey.get('other_income')).toBeNull();
    expect(bySystemKey.get('salary')).toBe(1);
    const spending = (
      await call(h.server, 'GET', '/api/dashboard/spending-by-category', {
        cookie: w.sandro.cookie,
        query: { month: '2026-11' },
      })
    ).json<{ items: { category: { systemKey: string | null; colorIndex: number | null } }[] }>();
    const other = spending.items.find((i) => i.category.systemKey === 'other');
    expect(other?.category.colorIndex).toBeNull();
  });
});

describe('contrato HTTP: colorIndex 1..8 ou null', () => {
  it('criar com null ou sem cor → neutra; alterar para null tira a cor; fora de 1..8 → 400', async () => {
    const post = (body: Record<string, unknown>) =>
      call(h.server, 'POST', '/api/categories', {
        cookie: w.sandro.cookie,
        body: { context: 'personal', kind: 'expense', ...body },
      });
    const withNull = await post({ name: 'Bike', colorIndex: null });
    expect(withNull.statusCode, withNull.body).toBe(201);
    expect(withNull.json<{ colorIndex: number | null }>().colorIndex).toBeNull();
    const omitted = await post({ name: 'Patins' });
    expect(omitted.statusCode, omitted.body).toBe(201);
    expect(omitted.json<{ colorIndex: number | null }>().colorIndex).toBeNull();
    expect((await post({ name: 'Skate', colorIndex: 9 })).statusCode).toBe(400);
    expect((await post({ name: 'Skate', colorIndex: 0 })).statusCode).toBe(400);

    const id = withNull.json<{ id: string }>().id;
    const patch = (colorIndex: number | null) =>
      call(h.server, 'PATCH', `/api/categories/${id}`, {
        cookie: w.sandro.cookie,
        body: { colorIndex },
      });
    const colored = await patch(3);
    expect(colored.statusCode, colored.body).toBe(200);
    expect(colored.json<{ colorIndex: number | null }>().colorIndex).toBe(3);
    const cleared = await patch(null);
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json<{ colorIndex: number | null }>().colorIndex).toBeNull();

    // Categoria padrão: pode receber cor ou ficar sem cor.
    const pets = await categoryId(h, { ownerId: w.sandro.id }, 'pets');
    const petsColored = await call(h.server, 'PATCH', `/api/categories/${pets}`, {
      cookie: w.sandro.cookie,
      body: { colorIndex: 5 },
    });
    expect(petsColored.json<{ colorIndex: number | null }>().colorIndex).toBe(5);
  });

  it('o banco recusa cor fora de 1..8 e aceita null', async () => {
    const id = await categoryId(h, { ownerId: w.sandro.id }, 'pets');
    await expect(
      h.owner.pool.query('update categories set color_index = 9 where id = $1', [id]),
    ).rejects.toThrow(/categories_color_index_chk/);
    await setColor({ ownerId: w.sandro.id }, 'pets', null);
  });
});

describe('migração 0009 (dados das categorias padrão)', () => {
  afterAll(async () => {
    // Garante o banco de teste migrado até o fim, mesmo se um teste falhar no meio.
    const client = await h.owner.pool.connect();
    try {
      await migrateUp(client);
    } finally {
      client.release();
    }
  });

  it('up: cor original → novo mapa; cor trocada pelo usuário fica intacta; down restaura', async () => {
    const sandro = { ownerId: w.sandro.id };
    const laura = { ownerId: w.laura.id };
    const casa = { householdId: w.casa };

    // Volta ao estado anterior à Fase 5: todas as padrão com a cor original.
    await migrate('down');
    const legacyExpense = Object.fromEntries(
      Object.keys(NEW_EXPENSE_COLORS).map((k) => [k, LEGACY_DEFAULT_COLORS[k]]),
    );
    expect(await expenseColors(sandro)).toEqual(legacyExpense);
    expect(await expenseColors(casa)).toEqual(legacyExpense);
    expect(await expenseColors(laura, 'income')).toEqual(LEGACY_INCOME_COLORS);

    // O Sandro tinha trocado algumas cores (incluindo uma das que viram neutras).
    await setColor(sandro, 'pets', 7);
    await setColor(sandro, 'utilities', 3);
    await setColor(sandro, 'housing', 6);
    // E o casal trocou "Outros".
    await setColor(casa, 'other', 2);
    // E a Laura trocou "Outras receitas".
    await setColor(laura, 'other_income', 5);

    await migrate('up');
    expect(await expenseColors(laura)).toEqual(NEW_EXPENSE_COLORS);
    expect(await expenseColors(sandro)).toEqual({
      ...NEW_EXPENSE_COLORS,
      pets: 7,
      utilities: 3,
      housing: 6,
    });
    expect(await expenseColors(casa)).toEqual({ ...NEW_EXPENSE_COLORS, other: 2 });
    // Receitas: só "Outras receitas" com a cor original vira neutra; a trocada fica.
    expect(await expenseColors(sandro, 'income')).toEqual(NEW_INCOME_COLORS);
    expect(await expenseColors(laura, 'income')).toEqual({ ...NEW_INCOME_COLORS, other_income: 5 });

    // Neutras criadas depois (pelo usuário e uma padrão sem cor por escolha).
    const bike = await call(h.server, 'POST', '/api/categories', {
      cookie: w.laura.cookie,
      body: { context: 'personal', kind: 'expense', name: 'Bike', colorIndex: null },
    });
    expect(bike.statusCode).toBe(201);
    await setColor(laura, 'housing', null);

    await migrate('down');
    expect(await expenseColors(laura)).toEqual(legacyExpense);
    expect(await expenseColors(sandro)).toEqual({
      ...legacyExpense,
      pets: 7,
      utilities: 3,
      housing: 6,
    });
    expect(await expenseColors(casa)).toEqual({ ...legacyExpense, other: 2 });
    expect(await expenseColors(sandro, 'income')).toEqual(LEGACY_INCOME_COLORS);
    expect(await expenseColors(laura, 'income')).toEqual({
      ...LEGACY_INCOME_COLORS,
      other_income: 5,
    });
    const { rows: custom } = await h.owner.pool.query<{ color_index: number }>(
      'select color_index from categories where id = $1',
      [bike.json<{ id: string }>().id],
    );
    expect(custom[0]?.color_index).toBe(8);

    await migrate('up');
    const client = await h.owner.pool.connect();
    try {
      expect((await migrationStatus(client)).every((m) => m.applied)).toBe(true);
    } finally {
      client.release();
    }
  });
});
