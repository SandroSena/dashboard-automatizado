/** Lançamentos, busca, categorias, orçamentos e layout pela API (Postgres real). */
import {
  categorySchema,
  createTransactionResponseSchema,
  dashboardLayoutResponseSchema,
  listBudgetsResponseSchema,
  listCategoriesResponseSchema,
  listTransactionsResponseSchema,
  searchResponseSchema,
  transactionSchema,
} from '@repo/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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

const personalExpense = async (extra: Record<string, unknown> = {}) => ({
  context: 'personal',
  type: 'expense',
  amountCents: 4_500,
  categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'restaurants'),
  occurredOn: '2026-11-23',
  description: 'iFood',
  bank: 'nubank',
  paymentMethod: 'credit',
  ...extra,
});

describe('POST /api/transactions', () => {
  it('pessoal: 201 com categoria embutida', async () => {
    const res = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense(),
    });
    expect(res.statusCode).toBe(201);
    const [t] = createTransactionResponseSchema.parse(res.json()).items;
    expect(t).toMatchObject({
      context: 'personal',
      amountCents: 4_500,
      category: { systemKey: 'restaurants', name: 'Restaurantes e delivery' },
      paidByUserId: null,
      createdByUserId: w.sandro.id,
      installment: null,
    });
  });

  it('parcelado 10x: resto na 1ª, mesmo dia ou último dia do mês, vinculados', async () => {
    const res = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({
        amountCents: 300_005,
        occurredOn: '2026-01-31',
        installments: 10,
        description: 'TV',
        categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'shopping'),
      }),
    });
    expect(res.statusCode).toBe(201);
    const { items } = createTransactionResponseSchema.parse(res.json());
    expect(items).toHaveLength(10);
    expect(items.map((t) => t.amountCents)).toEqual([30_005, ...Array<number>(9).fill(30_000)]);
    expect(items.slice(0, 3).map((t) => t.occurredOn)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
    const group = items[0]?.installment?.groupId;
    expect(items.every((t) => t.installment?.groupId === group)).toBe(true);
    expect(items.map((t) => t.installment?.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('casal: só despesa, paidBy obrigatório e membro; qualquer membro lança por outro', async () => {
    const cat = await categoryId(h, { householdId: w.casa }, 'groceries');
    const base = {
      context: 'household',
      householdId: w.casa,
      type: 'expense',
      amountCents: 12_000,
      categoryId: cat,
      occurredOn: '2026-11-24',
      description: 'Feira',
    };
    const ok = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: { ...base, paidByUserId: w.laura.id },
    });
    expect(ok.statusCode).toBe(201);
    expect(createTransactionResponseSchema.parse(ok.json()).items[0]?.paidByUserId).toBe(
      w.laura.id,
    );

    const income = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: { ...base, type: 'income', paidByUserId: w.sandro.id },
    });
    expect(income.statusCode).toBe(400);
    const noPayer = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: base,
    });
    expect(noPayer.statusCode).toBe(400);
    expect(noPayer.json()).toMatchObject({ code: 'validation_failed' });
    const outsider = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: { ...base, paidByUserId: w.ana.id },
    });
    expect(outsider.statusCode).toBe(422);
    expect(outsider.json()).toMatchObject({ errors: [{ path: 'paidByUserId' }] });
  });

  it('categoria de outro contexto/tipo → 422/404; casal alheio → 404', async () => {
    const lauraCat = await categoryId(h, { ownerId: w.laura.id }, 'restaurants');
    const foreign = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ categoryId: lauraCat }),
    });
    expect(foreign.statusCode).toBe(404);
    const salary = await categoryId(h, { ownerId: w.sandro.id }, 'salary');
    const wrongType = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ categoryId: salary }),
    });
    expect(wrongType.statusCode).toBe(422);
    const otherHousehold = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: {
        context: 'household',
        householdId: w.ape,
        type: 'expense',
        amountCents: 100,
        categoryId: await categoryId(h, { householdId: w.ape }, 'groceries'),
        occurredOn: '2026-11-24',
        description: 'invasão',
        paidByUserId: w.ana.id,
      },
    });
    expect(otherHousehold.statusCode).toBe(404);
    const { rows } = await h.owner.pool.query(
      "select 1 from transactions where description = 'invasão'",
    );
    expect(rows).toHaveLength(0);
  });

  it('valor em float, data inválida e campos extras de dono são rejeitados/ignorados', async () => {
    const float = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ amountCents: 45.5 }),
    });
    expect(float.statusCode).toBe(400);
    const badDate = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ occurredOn: '2026-02-30' }),
    });
    expect([400, 422]).toContain(badDate.statusCode);
    // owner_id vindo do cliente nunca é fonte de autorização.
    const forged = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.laura.cookie,
      body: {
        ...(await personalExpense({
          categoryId: await categoryId(h, { ownerId: w.laura.id }, 'restaurants'),
        })),
        ownerId: w.sandro.id,
      },
    });
    expect(forged.statusCode).toBe(201);
    expect(createTransactionResponseSchema.parse(forged.json()).items[0]?.createdByUserId).toBe(
      w.laura.id,
    );
    const { rows } = await h.owner.pool.query<{ owner_id: string }>(
      'select owner_id from transactions where id = $1',
      [createTransactionResponseSchema.parse(forged.json()).items[0]?.id],
    );
    expect(rows[0]?.owner_id).toBe(w.laura.id);
  });
});

describe('editar e excluir', () => {
  it('PATCH altera só o lançamento; outro usuário recebe 404', async () => {
    const created = createTransactionResponseSchema.parse(
      (
        await call(h.server, 'POST', '/api/transactions', {
          cookie: w.sandro.cookie,
          body: await personalExpense(),
        })
      ).json(),
    ).items[0];
    const id = created?.id ?? '';
    const res = await call(h.server, 'PATCH', `/api/transactions/${id}`, {
      cookie: w.sandro.cookie,
      body: { amountCents: 5_000, description: 'iFood jantar' },
    });
    expect(res.statusCode).toBe(200);
    expect(transactionSchema.parse(res.json())).toMatchObject({
      amountCents: 5_000,
      description: 'iFood jantar',
    });
    const other = await call(h.server, 'PATCH', `/api/transactions/${id}`, {
      cookie: w.laura.cookie,
      body: { amountCents: 1 },
    });
    expect(other.statusCode).toBe(404);
    expect(
      (await call(h.server, 'GET', `/api/transactions/${id}`, { cookie: w.laura.cookie }))
        .statusCode,
    ).toBe(404);
    expect(
      (await call(h.server, 'DELETE', `/api/transactions/${id}`, { cookie: w.ana.cookie }))
        .statusCode,
    ).toBe(404);
  });

  it('parcelado: excluir "esta e as próximas" e "só esta"', async () => {
    const { items } = createTransactionResponseSchema.parse(
      (
        await call(h.server, 'POST', '/api/transactions', {
          cookie: w.sandro.cookie,
          body: await personalExpense({ amountCents: 60_000, installments: 6 }),
        })
      ).json(),
    );
    const third = items[2]?.id ?? '';
    const following = await call(h.server, 'DELETE', `/api/transactions/${third}`, {
      cookie: w.sandro.cookie,
      query: { scope: 'following' },
    });
    expect(following.statusCode).toBe(200);
    expect(following.json<{ deletedIds: string[] }>().deletedIds.sort()).toEqual(
      items
        .slice(2)
        .map((t) => t.id)
        .sort(),
    );
    const only = await call(h.server, 'DELETE', `/api/transactions/${items[0]?.id ?? ''}`, {
      cookie: w.sandro.cookie,
    });
    expect(only.json()).toEqual({ deletedIds: [items[0]?.id] });
    const { rows } = await h.owner.pool.query(
      'select installment_number from transactions where installment_group_id = $1',
      [items[0]?.installment?.groupId],
    );
    expect(rows).toEqual([{ installment_number: 2 }]);
  });
});

describe('GET /api/transactions', () => {
  it('ordem por data desc, paginação por cursor sem repetir nem pular', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res = await call(h.server, 'GET', '/api/transactions', {
        cookie: w.sandro.cookie,
        query: { context: 'personal', limit: 10, cursor: cursor ?? undefined },
      });
      expect(res.statusCode).toBe(200);
      const page = listTransactionsResponseSchema.parse(res.json());
      seen.push(...page.items.map((t) => t.id));
      const dates = page.items.map((t) => t.occurredOn);
      expect([...dates].sort().reverse()).toEqual(dates);
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 20);
    const { rows } = await h.owner.pool.query<{ n: number }>(
      'select count(*)::int as n from transactions where owner_id = $1',
      [w.sandro.id],
    );
    expect(seen).toHaveLength(rows[0]?.n ?? -1);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('filtros: período, categoria, tipo, forma de pagamento, busca; "all" = pessoal + casal', async () => {
    const q = (query: Record<string, string>) =>
      call(h.server, 'GET', '/api/transactions', { cookie: w.sandro.cookie, query }).then((r) =>
        listTransactionsResponseSchema.parse(r.json()),
      );
    const nov = await q({
      context: 'personal',
      from: '2026-11-01',
      to: '2026-11-30',
      type: 'income',
    });
    expect(nov.items.map((t) => t.amountCents).sort()).toEqual([1_100_000, 148_000].sort());
    const cash = await q({ context: 'personal', paymentMethod: 'cash' });
    expect(cash.items.map((t) => t.description)).toEqual(['Saque']);
    const groceries = await categoryId(h, { ownerId: w.sandro.id }, 'groceries');
    const byCat = await q({ context: 'personal', categoryId: groceries, from: '2026-11-01' });
    expect(byCat.items.reduce((s, t) => s + t.amountCents, 0)).toBe(134_218);
    const search = await q({ q: 'pão de açúcar' });
    expect(search.items.map((t) => [t.context, t.description])).toEqual(
      expect.arrayContaining([
        ['household', 'Pão de Açúcar — compra do mês'],
        ['personal', 'Pão de Açúcar'],
      ]),
    );
    const all = await q({ limit: '100' });
    expect(new Set(all.items.map((t) => t.context))).toEqual(new Set(['personal', 'household']));
    // "%" é literal (não curinga).
    expect((await q({ q: '%' })).items).toEqual([]);
  });

  it('Laura nunca vê os pessoais de Sandro (lista, busca, detalhe)', async () => {
    const res = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.laura.cookie,
      query: { limit: 100 },
    });
    const page = listTransactionsResponseSchema.parse(res.json());
    expect(
      page.items.some((t) => t.context === 'personal' && t.createdByUserId === w.sandro.id),
    ).toBe(false);
    const search = searchResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/search', {
          cookie: w.laura.cookie,
          query: { q: 'aluguel' },
        })
      ).json(),
    );
    expect(search.total).toBe(0);
    const ana = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.ana.cookie,
      query: { context: 'household', householdId: w.casa },
    });
    expect(ana.statusCode).toBe(404);
  });
});

describe('GET /api/search', () => {
  it('grupos Pessoal e Casal com limite por grupo e total', async () => {
    const res = await call(h.server, 'GET', '/api/search', {
      cookie: w.sandro.cookie,
      query: { q: 'ifood', limit: 2 },
    });
    expect(res.statusCode).toBe(200);
    const r = searchResponseSchema.parse(res.json());
    expect(r.personal.total).toBe(3); // iFood Mercado, iFood ×2
    expect(r.personal.items).toHaveLength(2);
    expect(r.households).toEqual([
      expect.objectContaining({ householdId: w.casa, householdName: 'Casa', total: 1 }),
    ]);
    expect(r.total).toBe(4);
  });

  it('termo curto → 400; sem sessão → 401; nunca cria nada', async () => {
    expect(
      (await call(h.server, 'GET', '/api/search', { cookie: w.sandro.cookie, query: { q: 'a' } }))
        .statusCode,
    ).toBe(400);
    expect((await call(h.server, 'GET', '/api/search', { query: { q: 'ifood' } })).statusCode).toBe(
      401,
    );
    const before = await h.owner.pool.query('select count(*) from transactions');
    await call(h.server, 'GET', '/api/search', {
      cookie: w.sandro.cookie,
      query: { q: 'gastei 45 no ifood' },
    });
    const after = await h.owner.pool.query('select count(*) from transactions');
    expect(after.rows).toEqual(before.rows);
  });

  it('Ana (outro casal) não encontra nada de Sandro/Laura', async () => {
    const r = searchResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/search', {
          cookie: w.ana.cookie,
          query: { q: 'mercado' },
        })
      ).json(),
    );
    expect(r.total).toBe(0);
    expect(r.households.map((g) => g.householdId)).toEqual([w.ape]);
  });
});

describe('categorias', () => {
  it('lista por contexto (ativas; arquivadas opcional) e casal só despesas', async () => {
    const res = await call(h.server, 'GET', '/api/categories', {
      cookie: w.laura.cookie,
      query: { context: 'household', householdId: w.casa },
    });
    const { items } = listCategoriesResponseSchema.parse(res.json());
    expect(items).toHaveLength(14);
    expect(items.every((c) => c.kind === 'expense')).toBe(true);
    expect(
      (
        await call(h.server, 'GET', '/api/categories', {
          cookie: w.ana.cookie,
          query: { context: 'household', householdId: w.casa },
        })
      ).statusCode,
    ).toBe(404);
  });

  it('criar, renomear (system_key mantida), arquivar/reativar, apagar só sem lançamentos', async () => {
    const created = await call(h.server, 'POST', '/api/categories', {
      cookie: w.sandro.cookie,
      body: { context: 'personal', kind: 'expense', name: 'Bicicleta', colorIndex: 4 },
    });
    expect(created.statusCode).toBe(201);
    const bike = categorySchema.parse(created.json());
    expect(bike.systemKey).toBeNull();
    const dup = await call(h.server, 'POST', '/api/categories', {
      cookie: w.sandro.cookie,
      body: { context: 'personal', kind: 'expense', name: 'bicicleta', colorIndex: 4 },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'category_name_taken' });

    const groceries = await categoryId(h, { ownerId: w.sandro.id }, 'groceries');
    const renamed = await call(h.server, 'PATCH', `/api/categories/${groceries}`, {
      cookie: w.sandro.cookie,
      body: { name: 'Supermercado' },
    });
    expect(categorySchema.parse(renamed.json())).toMatchObject({
      name: 'Supermercado',
      systemKey: 'groceries',
    });

    const delSystem = await call(h.server, 'DELETE', `/api/categories/${groceries}`, {
      cookie: w.sandro.cookie,
    });
    expect(delSystem.statusCode).toBe(409);
    expect(delSystem.json()).toMatchObject({
      code: 'category_is_default',
      detail: 'Categorias padrão não podem ser apagadas; arquive-a.',
    });
    const skates = categorySchema.parse(
      (
        await call(h.server, 'POST', '/api/categories', {
          cookie: w.sandro.cookie,
          body: { context: 'personal', kind: 'expense', name: 'Patins', colorIndex: 2 },
        })
      ).json(),
    );
    await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ categoryId: skates.id }),
    });
    const delUsed = await call(h.server, 'DELETE', `/api/categories/${skates.id}`, {
      cookie: w.sandro.cookie,
    });
    expect(delUsed.statusCode).toBe(409);
    expect(delUsed.json()).toMatchObject({ code: 'category_has_transactions' });
    const archived = await call(h.server, 'POST', `/api/categories/${groceries}/archive`, {
      cookie: w.sandro.cookie,
    });
    expect(categorySchema.parse(archived.json()).archived).toBe(true);
    const listed = listCategoriesResponseSchema.parse(
      (await call(h.server, 'GET', '/api/categories', { cookie: w.sandro.cookie })).json(),
    );
    expect(listed.items.some((c) => c.id === groceries)).toBe(false);
    // Lançar em categoria arquivada → 422; o histórico continua nos resumos.
    const onArchived = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: await personalExpense({ categoryId: groceries }),
    });
    expect(onArchived.statusCode).toBe(422);
    const unarchived = await call(h.server, 'POST', `/api/categories/${groceries}/unarchive`, {
      cookie: w.sandro.cookie,
    });
    expect(categorySchema.parse(unarchived.json()).archived).toBe(false);

    expect(
      (await call(h.server, 'DELETE', `/api/categories/${bike.id}`, { cookie: w.laura.cookie }))
        .statusCode,
    ).toBe(404);
    expect(
      (await call(h.server, 'DELETE', `/api/categories/${bike.id}`, { cookie: w.sandro.cookie }))
        .statusCode,
    ).toBe(204);
  });

  it('casal não aceita categoria de receita', async () => {
    const res = await call(h.server, 'POST', '/api/categories', {
      cookie: w.sandro.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        kind: 'income',
        name: 'Bônus',
        colorIndex: 1,
      },
    });
    expect(res.statusCode).toBe(422);
  });
});

describe('orçamentos e layout', () => {
  it('lista do mês, upsert e remoção; outro usuário não vê nem apaga', async () => {
    const list = listBudgetsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/budgets', {
          cookie: w.sandro.cookie,
          query: { month: '2026-11' },
        })
      ).json(),
    );
    expect(list.items).toHaveLength(4);
    const restaurants = await categoryId(h, { ownerId: w.sandro.id }, 'restaurants');
    const put = await call(h.server, 'PUT', '/api/budgets', {
      cookie: w.sandro.cookie,
      body: { context: 'personal', categoryId: restaurants, month: '2026-11', amountCents: 95_000 },
    });
    expect(put.statusCode).toBe(200);
    const id = put.json<{ id: string }>().id;
    expect(list.items.find((b) => b.category.id === restaurants)?.id).toBe(id);
    const lauraList = listBudgetsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/budgets', {
          cookie: w.laura.cookie,
          query: { month: '2026-11' },
        })
      ).json(),
    );
    expect(lauraList.items).toHaveLength(0);
    expect(
      (await call(h.server, 'DELETE', `/api/budgets/${id}`, { cookie: w.laura.cookie })).statusCode,
    ).toBe(404);
    expect(
      (await call(h.server, 'DELETE', `/api/budgets/${id}`, { cookie: w.sandro.cookie }))
        .statusCode,
    ).toBe(204);
    const salary = await categoryId(h, { ownerId: w.sandro.id }, 'salary');
    const incomeBudget = await call(h.server, 'PUT', '/api/budgets', {
      cookie: w.sandro.cookie,
      body: { context: 'personal', categoryId: salary, month: '2026-11', amountCents: 1 },
    });
    expect(incomeBudget.statusCode).toBe(422);
  });

  it('layout por contexto: padrão null, salva e lê; casal alheio 404', async () => {
    const empty = dashboardLayoutResponseSchema.parse(
      (await call(h.server, 'GET', '/api/dashboard/layout', { cookie: w.sandro.cookie })).json(),
    );
    expect(empty.layout).toBeNull();
    const layout = {
      version: 1,
      widgets: [
        { id: 'household-summary', visible: true, size: 'lg' },
        { id: 'settlements', visible: false, size: 'md' },
      ],
    };
    const saved = await call(h.server, 'PUT', '/api/dashboard/layout', {
      cookie: w.sandro.cookie,
      body: { context: 'household', householdId: w.casa, layout },
    });
    expect(saved.statusCode).toBe(200);
    const read = dashboardLayoutResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/dashboard/layout', {
          cookie: w.sandro.cookie,
          query: { context: 'household', householdId: w.casa },
        })
      ).json(),
    );
    expect(read.layout).toEqual(layout);
    // Layout é por usuário: Laura não herda o de Sandro.
    const laura = dashboardLayoutResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/dashboard/layout', {
          cookie: w.laura.cookie,
          query: { context: 'household', householdId: w.casa },
        })
      ).json(),
    );
    expect(laura.layout).toBeNull();
    expect(
      (
        await call(h.server, 'PUT', '/api/dashboard/layout', {
          cookie: w.ana.cookie,
          body: { context: 'household', householdId: w.casa, layout },
        })
      ).statusCode,
    ).toBe(404);
  });
});

describe('layout: validação por contexto (Fase 5)', () => {
  const put = (body: unknown) =>
    call(h.server, 'PUT', '/api/dashboard/layout', { cookie: w.sandro.cookie, body });

  it('pessoal parcial com tamanhos permitidos → 200 (blocos faltando são permitidos)', async () => {
    const layout = {
      version: 1,
      widgets: [
        { id: 'upcoming-installments', visible: true, size: 'sm' },
        { id: 'summary', visible: true, size: 'lg' },
        { id: 'evolution', visible: false },
      ],
    };
    const res = await put({ context: 'personal', layout });
    expect(res.statusCode).toBe(200);
    expect(dashboardLayoutResponseSchema.parse(res.json()).layout).toEqual(layout);
  });

  it('bloco de outro contexto, repetido ou tamanho proibido → 400 problem+json', async () => {
    const cases: [unknown, string][] = [
      [
        {
          context: 'personal',
          layout: { version: 1, widgets: [{ id: 'settlements', visible: true }] },
        },
        'body.layout.widgets.0.id',
      ],
      [
        {
          context: 'household',
          householdId: w.casa,
          layout: { version: 1, widgets: [{ id: 'summary', visible: true }] },
        },
        'body.layout.widgets.0.id',
      ],
      [
        {
          context: 'personal',
          layout: {
            version: 1,
            widgets: [
              { id: 'cash-flow', visible: true },
              { id: 'cash-flow', visible: true },
            ],
          },
        },
        'body.layout.widgets.1.id',
      ],
      [
        {
          context: 'personal',
          layout: { version: 1, widgets: [{ id: 'summary', visible: true, size: 'md' }] },
        },
        'body.layout.widgets.0.size',
      ],
      [
        {
          context: 'household',
          householdId: w.casa,
          layout: { version: 1, widgets: [{ id: 'paid-by-month', visible: true, size: 'sm' }] },
        },
        'body.layout.widgets.0.size',
      ],
      [{ context: 'personal', layout: { version: 2, widgets: [] } }, 'body.layout.version'],
    ];
    for (const [body, path] of cases) {
      const res = await put(body);
      expect([path, res.statusCode]).toEqual([path, 400]);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json<{ errors: { path: string }[] }>().errors.map((e) => e.path)).toContain(path);
    }
    // Nada foi salvo.
    const { rows } = await h.owner.pool.query(
      'select 1 from dashboard_layouts where user_id = $1',
      [w.sandro.id],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('CSRF (Origin) com rotas reais', () => {
  it('mutação com cookie: outra origem → 403; sem Origin/Referer → 403; própria → 201', async () => {
    const body = await personalExpense();
    const evil = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      origin: 'https://evil.example',
      body,
    });
    expect(evil.statusCode).toBe(403);
    expect(evil.json()).toMatchObject({ code: 'invalid_origin' });
    const none = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      origin: null,
      body,
    });
    expect(none.statusCode).toBe(403);
    for (const [method, url] of [
      ['DELETE', `/api/households/${w.casa}/settlements/${w.casa}`],
      ['PUT', '/api/budgets'],
      ['PATCH', '/api/me'],
    ] as const) {
      const r = await call(h.server, method, url, {
        cookie: w.sandro.cookie,
        origin: 'https://evil.example',
        body: {},
      });
      expect(r.statusCode).toBe(403);
    }
    const ok = await call(h.server, 'POST', '/api/transactions', { cookie: w.sandro.cookie, body });
    expect(ok.statusCode).toBe(201);
    const { rows } = await h.owner.pool.query<{ n: number }>(
      "select count(*)::int as n from transactions where owner_id = $1 and description = 'iFood' and occurred_on = '2026-11-23'",
      [w.sandro.id],
    );
    expect(rows[0]?.n).toBe(2); // seed + o válido
  });

  it('mutação só em JSON: text/plain → 415', async () => {
    const res = await h.server.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: {
        cookie: w.sandro.cookie,
        origin: 'http://localhost:5173',
        'content-type': 'text/plain',
      },
      payload: '{}',
    });
    expect(res.statusCode).toBe(415);
  });
});

describe('filtro "quem pagou" (paidByUserId)', () => {
  it('só no casal, por membro; pessoal ou não membro → 422', async () => {
    const res = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { context: 'household', householdId: w.casa, paidByUserId: w.laura.id, limit: 100 },
    });
    expect(res.statusCode).toBe(200);
    const items = listTransactionsResponseSchema.parse(res.json()).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((t) => t.paidByUserId === w.laura.id)).toBe(true);
    const personal = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { context: 'personal', paidByUserId: w.laura.id },
    });
    expect(personal.statusCode).toBe(422);
    const stranger = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { context: 'household', householdId: w.casa, paidByUserId: w.bruno.id },
    });
    expect(stranger.statusCode).toBe(422);
    const otherHousehold = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.bruno.cookie,
      query: { context: 'household', householdId: w.casa, paidByUserId: w.laura.id },
    });
    expect(otherHousehold.statusCode).toBe(404);
  });
});
