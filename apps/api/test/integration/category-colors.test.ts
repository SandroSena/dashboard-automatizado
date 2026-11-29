/**
 * Cores das categorias (Fase 5). Histórico:
 * - 0009 (opção 3): só as 8 despesas principais com cor; as demais neutras (`null`).
 * - 0010 (opção C): paleta de 16 (`colorIndex` 1..16) + cor livre (`customColor` `#rrggbb`),
 *   exclusivas; Pets 10, Compras 11, Viagem 12, Educação 14, Presentes 16. "Outros" e "Outras
 *   receitas" seguem neutras.
 * Cobre as categorias padrão de quem se cadastra (pessoal e casal), o contrato HTTP
 * (criar/alterar, normalização e exclusividade), as agregações e as migrações de dados 0009 e
 * 0010 (up e down), que só mexem onde a cor ainda é a do padrão.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  LEGACY_DEFAULT_COLORS,
  OPTION_C_BACKFILL_COLORS,
} from '../../src/domain/default-categories.js';
import {
  migrateDown,
  migrateUp,
  migrationStatus,
  readMigrations,
} from '../../src/infra/db/migrator.js';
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

const M0009 = '0009_category_colors_neutral';
const M0010 = '0010_category_colors_custom';

type ColorMap = Record<string, number | null>;
const defaultsOf = (kind: 'expense' | 'income'): ColorMap =>
  Object.fromEntries(
    DEFAULT_CATEGORIES.filter((c) => c.kind === kind).map((c) => [c.systemKey, c.colorIndex]),
  );

/** Mapa aprovado (opção C) para as despesas padrão. */
const NEW_EXPENSE_COLORS: ColorMap = {
  housing: 1,
  groceries: 2,
  restaurants: 3,
  transport: 4,
  health: 5,
  leisure: 6,
  subscriptions: 7,
  utilities: 8,
  pets: 10,
  shopping: 11,
  travel: 12,
  education: 14,
  gifts: 16,
  other: null,
};
/** Despesas no estado da 0009 (antes do preenchimento da 0010). */
const EXPENSE_COLORS_0009: ColorMap = {
  ...NEW_EXPENSE_COLORS,
  ...Object.fromEntries(Object.keys(OPTION_C_BACKFILL_COLORS).map((k) => [k, null])),
};
const LEGACY_EXPENSE_COLORS: ColorMap = Object.fromEntries(
  Object.keys(NEW_EXPENSE_COLORS).map((k) => [k, LEGACY_DEFAULT_COLORS[k] ?? null]),
);

/** Receitas padrão (só no pessoal): "Outras receitas" neutra; as demais mantêm 1..4. */
const NEW_INCOME_COLORS: ColorMap = {
  salary: 1,
  freelance: 2,
  investment_income: 3,
  refund: 4,
  other_income: null,
};
const LEGACY_INCOME_COLORS: ColorMap = {
  ...NEW_INCOME_COLORS,
  other_income: LEGACY_DEFAULT_COLORS.other_income ?? null,
};

type Where = { ownerId: string } | { householdId: string };

/** `system_key → color_index` das categorias padrão de um contexto e tipo (sem RLS). */
async function colorsOf(where: Where, kind: 'expense' | 'income' = 'expense'): Promise<ColorMap> {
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

async function colorRow(id: string): Promise<Record<string, unknown> | undefined> {
  const { rows } = await h.owner.pool.query<Record<string, unknown>>(
    'select * from categories where id = $1',
    [id],
  );
  return rows[0];
}

async function hasCustomColorColumn(): Promise<boolean> {
  const { rows } = await h.owner.pool.query(
    `select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'categories' and column_name = 'custom_color'`,
  );
  return rows.length === 1;
}

/** Migrações posteriores à 0010 (ex.: 0011): descem antes e sobem depois, junto com as testadas. */
const LATER = readMigrations()
  .map((m) => m.tag)
  .filter((tag) => tag > M0010);

async function migrate(direction: 'up' | 'down', tags: string[]): Promise<void> {
  const client = await h.owner.pool.connect();
  try {
    if (direction === 'down') {
      expect(await migrateDown(client, { steps: LATER.length + tags.length })).toEqual([
        ...[...LATER].reverse(),
        ...tags,
      ]);
    } else {
      expect(await migrateUp(client)).toEqual([...tags, ...LATER]);
    }
  } finally {
    client.release();
  }
}

const postCategory = (cookie: string, body: Record<string, unknown>) =>
  call(h.server, 'POST', '/api/categories', {
    cookie,
    body: { context: 'personal', kind: 'expense', ...body },
  });

type ColorDto = { colorIndex: number | null; customColor: string | null };
const colorOf = (dto: ColorDto): ColorDto => ({
  colorIndex: dto.colorIndex,
  customColor: dto.customColor,
});

describe('categorias padrão (novos usuários e casais)', () => {
  it('mapa da opção C: 13 despesas com índices distintos; Outros/Outras receitas neutras', async () => {
    expect(defaultsOf('expense')).toEqual(NEW_EXPENSE_COLORS);
    expect(await colorsOf({ ownerId: w.ana.id })).toEqual(NEW_EXPENSE_COLORS);
    expect(await colorsOf({ householdId: w.ape })).toEqual(NEW_EXPENSE_COLORS);
    expect(await colorsOf({ ownerId: w.ana.id }, 'income')).toEqual(NEW_INCOME_COLORS);
    const { rows } = await h.owner.pool.query(
      'select 1 from categories where custom_color is not null',
    );
    expect(rows).toHaveLength(0);
  });

  it('DTOs trazem colorIndex e customColor (lista e agregação)', async () => {
    const list = (
      await call(h.server, 'GET', '/api/categories', { cookie: w.sandro.cookie })
    ).json<{
      items: ({ systemKey: string | null } & ColorDto)[];
    }>();
    const bySystemKey = new Map(list.items.map((c) => [c.systemKey, colorOf(c)]));
    expect(bySystemKey.get('other')).toEqual({ colorIndex: null, customColor: null });
    expect(bySystemKey.get('gifts')).toEqual({ colorIndex: 16, customColor: null });
    expect(bySystemKey.get('other_income')).toEqual({ colorIndex: null, customColor: null });
    const spending = (
      await call(h.server, 'GET', '/api/dashboard/spending-by-category', {
        cookie: w.sandro.cookie,
        query: { month: '2026-11' },
      })
    ).json<{ items: { category: { systemKey: string | null } & ColorDto }[] }>();
    const other = spending.items.find((i) => i.category.systemKey === 'other');
    expect(other && colorOf(other.category)).toEqual({ colorIndex: null, customColor: null });
  });
});

describe('contrato HTTP: colorIndex 1..16 | customColor #rrggbb | os dois null', () => {
  it('criar: paleta 1..16, cor livre normalizada, sem cor; inválidos e os dois juntos → 400', async () => {
    const c = w.sandro.cookie;
    const neutral = await postCategory(c, { name: 'Bike', colorIndex: null });
    expect(neutral.statusCode, neutral.body).toBe(201);
    expect(colorOf(neutral.json())).toEqual({ colorIndex: null, customColor: null });
    const omitted = await postCategory(c, { name: 'Patins' });
    expect(colorOf(omitted.json())).toEqual({ colorIndex: null, customColor: null });
    const palette = await postCategory(c, { name: 'Surfe', colorIndex: 16 });
    expect(colorOf(palette.json())).toEqual({ colorIndex: 16, customColor: null });
    const custom = await postCategory(c, { name: 'Vela', customColor: '#A1B2C3' });
    expect(custom.statusCode, custom.body).toBe(201);
    expect(colorOf(custom.json())).toEqual({ colorIndex: null, customColor: '#a1b2c3' });
    const explicitNulls = await postCategory(c, {
      name: 'Remo',
      colorIndex: null,
      customColor: null,
    });
    expect(colorOf(explicitNulls.json())).toEqual({ colorIndex: null, customColor: null });

    for (const bad of [
      { colorIndex: 0 },
      { colorIndex: 17 },
      { customColor: '#abc' },
      { customColor: 'a1b2c3' },
      { customColor: 'red' },
      { customColor: '#a1b2c3ff' },
      { colorIndex: 3, customColor: '#a1b2c3' },
    ]) {
      const res = await postCategory(c, { name: 'Skate', ...bad });
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    }
  });

  it('alterar: escolher uma zera a outra; null tira a cor; outros campos mantêm a cor', async () => {
    const id = (await postCategory(w.sandro.cookie, { name: 'Bike', colorIndex: 3 })).json<{
      id: string;
    }>().id;
    const patch = (body: Record<string, unknown>) =>
      call(h.server, 'PATCH', `/api/categories/${id}`, { cookie: w.sandro.cookie, body });

    const custom = await patch({ customColor: '#00FF88' });
    expect(custom.statusCode, custom.body).toBe(200);
    expect(colorOf(custom.json())).toEqual({ colorIndex: null, customColor: '#00ff88' });
    expect(colorOf((await patch({ name: 'Bicicleta' })).json())).toEqual({
      colorIndex: null,
      customColor: '#00ff88',
    });
    expect(colorOf((await patch({ colorIndex: 9 })).json())).toEqual({
      colorIndex: 9,
      customColor: null,
    });
    expect(colorOf((await patch({ colorIndex: null })).json())).toEqual({
      colorIndex: null,
      customColor: null,
    });
    await patch({ customColor: '#123456' });
    expect(colorOf((await patch({ colorIndex: null, customColor: null })).json())).toEqual({
      colorIndex: null,
      customColor: null,
    });
    expect((await patch({ colorIndex: 2, customColor: '#123456' })).statusCode).toBe(400);
    expect((await patch({ customColor: 'rgb(1,2,3)' })).statusCode).toBe(400);
    expect((await patch({ colorIndex: 17 })).statusCode).toBe(400);

    // Categoria padrão também aceita cor livre.
    const pets = await categoryId(h, { ownerId: w.sandro.id }, 'pets');
    const petsCustom = await call(h.server, 'PATCH', `/api/categories/${pets}`, {
      cookie: w.sandro.cookie,
      body: { customColor: '#ABCDEF' },
    });
    expect(colorOf(petsCustom.json())).toEqual({ colorIndex: null, customColor: '#abcdef' });
  });

  it('isolamento: trocar a cor de categoria pessoal de outra pessoa → 404, nada muda', async () => {
    const id = (await postCategory(w.sandro.cookie, { name: 'Bike', colorIndex: 3 })).json<{
      id: string;
    }>().id;
    const res = await call(h.server, 'PATCH', `/api/categories/${id}`, {
      cookie: w.laura.cookie,
      body: { customColor: '#000000' },
    });
    expect(res.statusCode).toBe(404);
    expect(await colorRow(id)).toMatchObject({ color_index: 3, custom_color: null });
  });

  it('agregações levam customColor (gastos por categoria, lançamentos e consolidado)', async () => {
    const created = await postCategory(w.sandro.cookie, { name: 'Vela', customColor: '#A1B2C3' });
    const id = created.json<{ id: string }>().id;
    const tx = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: {
        context: 'personal',
        type: 'expense',
        amountCents: 1234,
        categoryId: id,
        occurredOn: '2026-11-10',
        description: 'Aula de vela',
        bank: 'nubank',
      },
    });
    expect(tx.statusCode, tx.body).toBe(201);
    const [lancado] = tx.json<{ items: { category: ColorDto }[] }>().items;
    expect(lancado && colorOf(lancado.category)).toEqual({
      colorIndex: null,
      customColor: '#a1b2c3',
    });

    const spending = (
      await call(h.server, 'GET', '/api/dashboard/spending-by-category', {
        cookie: w.sandro.cookie,
        query: { month: '2026-11' },
      })
    ).json<{ items: { category: { id: string } & ColorDto }[] }>();
    const item = spending.items.find((i) => i.category.id === id);
    expect(item && colorOf(item.category)).toEqual({ colorIndex: null, customColor: '#a1b2c3' });

    const consolidated = await call(h.server, 'GET', '/api/dashboard/consolidated', {
      cookie: w.sandro.cookie,
      query: { month: '2026-11' },
    });
    expect(consolidated.statusCode, consolidated.body).toBe(200);
    const items = consolidated.json<{ items: ({ key: string } & ColorDto)[] }>().items;
    const mine = items.find((i) => i.key === `category:${id}`);
    expect(mine && colorOf(mine)).toEqual({ colorIndex: null, customColor: '#a1b2c3' });
    const gifts = items.find((i) => i.key === 'gifts');
    if (gifts) expect(colorOf(gifts)).toEqual({ colorIndex: 16, customColor: null });
  });

  it('o banco recusa cor fora de 1..16, hex fora do formato e as duas juntas', async () => {
    const id = await categoryId(h, { ownerId: w.sandro.id }, 'pets');
    const q = (sql: string) => h.owner.pool.query(sql, [id]);
    await expect(q('update categories set color_index = 17 where id = $1')).rejects.toThrow(
      /categories_color_index_chk/,
    );
    await expect(
      q("update categories set color_index = null, custom_color = '#ABCDEF' where id = $1"),
    ).rejects.toThrow(/categories_custom_color_chk/);
    await expect(
      q("update categories set color_index = 3, custom_color = '#abcdef' where id = $1"),
    ).rejects.toThrow(/categories_color_exclusive_chk/);
    await q("update categories set color_index = null, custom_color = '#abcdef' where id = $1");
    await setColor({ ownerId: w.sandro.id }, 'pets', null);
  });
});

describe('migrações de dados das cores', () => {
  afterAll(async () => {
    // Garante o banco de teste migrado até o fim, mesmo se um teste falhar no meio.
    const client = await h.owner.pool.connect();
    try {
      await migrateUp(client);
    } finally {
      client.release();
    }
  });

  async function expectAllApplied(): Promise<void> {
    const client = await h.owner.pool.connect();
    try {
      expect((await migrationStatus(client)).every((m) => m.applied)).toBe(true);
    } finally {
      client.release();
    }
  }

  it('0010 down: volta ao estado da 0009 (cor livre e índices > 8 viram null, coluna some)', async () => {
    const sandro = { ownerId: w.sandro.id };
    const laura = { ownerId: w.laura.id };
    const casa = { householdId: w.casa };

    const custom = (
      await postCategory(w.sandro.cookie, { name: 'Vela', customColor: '#a1b2c3' })
    ).json<{ id: string }>().id;
    const palette = (await postCategory(w.sandro.cookie, { name: 'Remo', colorIndex: 5 })).json<{
      id: string;
    }>().id;
    await setColor(sandro, 'leisure', 13);
    await setColor(laura, 'housing', 9);

    await migrate('down', [M0010]);
    expect(await hasCustomColorColumn()).toBe(false);
    expect(await colorsOf(sandro)).toEqual({ ...EXPENSE_COLORS_0009, leisure: null });
    expect(await colorsOf(laura)).toEqual({ ...EXPENSE_COLORS_0009, housing: null });
    expect(await colorsOf(casa)).toEqual(EXPENSE_COLORS_0009);
    expect(await colorsOf(sandro, 'income')).toEqual(NEW_INCOME_COLORS);
    expect(await colorRow(custom)).toMatchObject({ color_index: null });
    expect(await colorRow(palette)).toMatchObject({ color_index: 5 });
    await expect(
      h.owner.pool.query('update categories set color_index = 9 where id = $1', [palette]),
    ).rejects.toThrow(/categories_color_index_chk/);

    // Entre o deploy da 0009 e o da 0010, alguém deu cor a uma das neutras.
    await setColor(sandro, 'pets', 3);
    await setColor(casa, 'gifts', 5);

    await migrate('up', [M0010]);
    expect(await hasCustomColorColumn()).toBe(true);
    // Preenche só onde a cor é null: a cor dada pelo usuário fica intacta.
    expect(await colorsOf(sandro)).toEqual({ ...NEW_EXPENSE_COLORS, pets: 3, leisure: null });
    expect(await colorsOf(casa)).toEqual({ ...NEW_EXPENSE_COLORS, gifts: 5 });
    expect(await colorsOf(laura)).toEqual({ ...NEW_EXPENSE_COLORS, housing: null });
    // Receitas e "Outros" não são tocados.
    expect(await colorsOf(laura, 'income')).toEqual(NEW_INCOME_COLORS);
    // Criadas pelo usuário (sem system_key) não recebem cor.
    expect(await colorRow(custom)).toMatchObject({ color_index: null, custom_color: null });
    await expectAllApplied();
  });

  it('0009 + 0010: do estado anterior à Fase 5 ao mapa novo, preservando cores trocadas', async () => {
    const sandro = { ownerId: w.sandro.id };
    const laura = { ownerId: w.laura.id };
    const casa = { householdId: w.casa };

    // Volta ao estado anterior à Fase 5: todas as padrão com a cor original.
    await migrate('down', [M0010, M0009]);
    expect(await colorsOf(sandro)).toEqual(LEGACY_EXPENSE_COLORS);
    expect(await colorsOf(casa)).toEqual(LEGACY_EXPENSE_COLORS);
    expect(await colorsOf(laura, 'income')).toEqual(LEGACY_INCOME_COLORS);

    // O Sandro tinha trocado algumas cores (incluindo uma das que viram neutras na 0009).
    await setColor(sandro, 'pets', 7);
    await setColor(sandro, 'utilities', 3);
    await setColor(sandro, 'housing', 6);
    await setColor(casa, 'other', 2);
    await setColor(laura, 'other_income', 5);

    await migrate('up', [M0009, M0010]);
    expect(await colorsOf(laura)).toEqual(NEW_EXPENSE_COLORS);
    expect(await colorsOf(sandro)).toEqual({
      ...NEW_EXPENSE_COLORS,
      pets: 7,
      utilities: 3,
      housing: 6,
    });
    expect(await colorsOf(casa)).toEqual({ ...NEW_EXPENSE_COLORS, other: 2 });
    expect(await colorsOf(sandro, 'income')).toEqual(NEW_INCOME_COLORS);
    expect(await colorsOf(laura, 'income')).toEqual({ ...NEW_INCOME_COLORS, other_income: 5 });

    // Neutras criadas depois (pelo usuário e uma padrão sem cor por escolha).
    const bike = await postCategory(w.laura.cookie, { name: 'Bike', colorIndex: null });
    expect(bike.statusCode).toBe(201);
    await setColor(laura, 'housing', null);

    await migrate('down', [M0010, M0009]);
    expect(await colorsOf(laura)).toEqual(LEGACY_EXPENSE_COLORS);
    expect(await colorsOf(sandro)).toEqual({
      ...LEGACY_EXPENSE_COLORS,
      pets: 7,
      utilities: 3,
      housing: 6,
    });
    expect(await colorsOf(casa)).toEqual({ ...LEGACY_EXPENSE_COLORS, other: 2 });
    expect(await colorsOf(sandro, 'income')).toEqual(LEGACY_INCOME_COLORS);
    expect(await colorsOf(laura, 'income')).toEqual({
      ...LEGACY_INCOME_COLORS,
      other_income: 5,
    });
    expect(await colorRow(bike.json<{ id: string }>().id)).toMatchObject({ color_index: 8 });

    await migrate('up', [M0009, M0010]);
    await expectAllApplied();
  });
});
