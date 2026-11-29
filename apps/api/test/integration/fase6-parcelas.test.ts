/**
 * Fase 6 — parcelas e meses futuros, contra o Postgres de teste (RLS ligado) com os dados de
 * exemplo do seed e "hoje" = 24/11/2026. Seguro do carro de Sandro: 10x de R$ 312,90 de
 * 08/09/2026 a 08/06/2027 (parcela 3/10 em novembro).
 */
import {
  consolidatedSchema,
  installmentPurchaseSchema,
  listInstallmentPurchasesResponseSchema,
  listTransactionsResponseSchema,
  monthRangeResponseSchema,
  monthlySeriesSchema,
  monthlySummarySchema,
  searchResponseSchema,
  spendingByCategorySchema,
  spendingByMemberSchema,
  topExpensesSchema,
  upcomingInstallmentsResponseSchema,
} from '@repo/shared';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';
import { callTool, mcpClient } from '../support/mcp.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;
const clients: Client[] = [];

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
});
afterAll(() => h.close());

const SEGURO = 31_290;

const get = (who: Person | { token: string }, url: string, query: Record<string, string> = {}) =>
  call(h.server, 'GET', url, {
    ...('token' in who ? { token: who.token } : { cookie: who.cookie }),
    query,
  });

async function ok<T>(
  schema: { parse: (v: unknown) => T },
  who: Person | { token: string },
  url: string,
  query: Record<string, string> = {},
): Promise<T> {
  const res = await get(who, url, query);
  expect([url, res.statusCode, res.statusCode === 200 ? '' : res.body]).toEqual([url, 200, '']);
  return schema.parse(res.json());
}

async function create(person: Person, body: Record<string, unknown>) {
  const res = await call(h.server, 'POST', '/api/transactions', { cookie: person.cookie, body });
  expect([res.statusCode, res.body]).toEqual([201, expect.any(String)]);
  return res.json<{ items: { id: string; installment: { groupId: string } | null }[] }>().items;
}

/** Celular de Laura (pessoal): 12x de R$ 100,00 a partir de hoje → até out/2027. */
async function lauraPhone(): Promise<string> {
  const items = await create(w.laura, {
    context: 'personal',
    type: 'expense',
    amountCents: 120_000,
    categoryId: await categoryId(h, { ownerId: w.laura.id }, 'shopping'),
    occurredOn: '2026-11-24',
    description: 'Celular',
    bank: 'nubank',
    installments: 12,
  });
  const groupId = items[0]?.installment?.groupId;
  if (!groupId) throw new Error('sem grupo');
  return groupId;
}

/** Geladeira do casal: 2x de R$ 4.000,01 a partir de 15/12 (dez 200.001, jan 200.000). */
async function fridge(paidBy: Person, by: Person = paidBy): Promise<string> {
  const items = await create(by, {
    context: 'household',
    householdId: w.casa,
    type: 'expense',
    amountCents: 400_001,
    categoryId: await categoryId(h, { householdId: w.casa }, 'housing'),
    occurredOn: '2026-12-15',
    description: 'Geladeira',
    paidByUserId: paidBy.id,
    installments: 2,
  });
  const groupId = items[0]?.installment?.groupId;
  if (!groupId) throw new Error('sem grupo');
  return groupId;
}

async function seguroGroup(): Promise<string> {
  const { rows } = await h.owner.pool.query<{ g: string }>(
    `select distinct installment_group_id g from transactions
     where owner_id = $1 and installment_group_id is not null`,
    [w.sandro.id],
  );
  const g = rows[0]?.g;
  if (!g || rows.length !== 1) throw new Error('seguro');
  return g;
}

const hh = () => ({ context: 'household', householdId: w.casa });

describe('meses futuros no painel', () => {
  it('pessoal: dezembro conta o já lançado (parcela 4/10); monthStatus em todos os resumos', async () => {
    await lauraPhone();
    const dec = { month: '2026-12' };
    const s = await ok(monthlySummarySchema, w.sandro, '/api/dashboard/summary', dec);
    expect(s).toMatchObject({
      month: '2026-12',
      monthStatus: 'future',
      isPartialMonth: false,
      period: { from: '2026-12-01', to: '2026-12-31' },
      expenseCents: SEGURO,
      incomeCents: 0,
      savingsRate: null,
      // Anterior = novembro (corrente), contado até hoje, como no painel de novembro.
      previous: { month: '2026-11', period: { from: '2026-11-01', to: '2026-11-24' } },
    });
    expect(s.previous.expenseCents).toBe(891_347);

    const cats = await ok(
      spendingByCategorySchema,
      w.sandro,
      '/api/dashboard/spending-by-category',
      dec,
    );
    expect(cats).toMatchObject({ monthStatus: 'future', totalCents: SEGURO });
    expect(cats.items.map((i) => i.category.systemKey)).toEqual(['transport']);

    const top = await ok(topExpensesSchema, w.sandro, '/api/dashboard/top-expenses', dec);
    expect(top.monthStatus).toBe('future');
    expect(top.items.map((i) => i.description)).toEqual(['Seguro do carro (4/10)']);

    // Laura vê só a parcela dela (pessoal), nada do seguro de Sandro.
    const lauraDec = await ok(monthlySummarySchema, w.laura, '/api/dashboard/summary', dec);
    expect(lauraDec.expenseCents).toBe(10_000);

    // Passado e corrente: sem mudança (valores dos testes do dashboard).
    const nov = await ok(monthlySummarySchema, w.sandro, '/api/dashboard/summary', {
      month: '2026-11',
    });
    expect(nov).toMatchObject({
      monthStatus: 'current',
      isPartialMonth: true,
      expenseCents: 891_347,
    });
    const oct = await ok(monthlySummarySchema, w.sandro, '/api/dashboard/summary', {
      month: '2026-10',
    });
    expect(oct).toMatchObject({ monthStatus: 'past', expenseCents: 855_000 });
  });

  it('séries até jun/2027: corrente até hoje, futuros com as parcelas', async () => {
    const evo = await ok(monthlySeriesSchema, w.sandro, '/api/dashboard/evolution', {
      month: '2027-06',
    });
    expect(evo.months).toHaveLength(12);
    const byMonth = new Map(evo.months.map((m) => [m.month, m]));
    expect(byMonth.get('2026-11')).toMatchObject({
      monthStatus: 'current',
      period: { from: '2026-11-01', to: '2026-11-24' },
      expenseCents: 891_347,
    });
    expect(byMonth.get('2026-10')).toMatchObject({ monthStatus: 'past', expenseCents: 855_000 });
    for (const m of ['2026-12', '2027-01', '2027-06']) {
      expect(byMonth.get(m)).toMatchObject({ monthStatus: 'future', expenseCents: SEGURO });
    }
    const flow = await ok(monthlySeriesSchema, w.sandro, '/api/dashboard/cash-flow');
    expect(flow.months.at(-1)).toMatchObject({ month: '2026-11', monthStatus: 'current' });
  });

  it('casal: mês futuro só com despesas do casal; consolidado com a parte dele', async () => {
    await lauraPhone();
    await fridge(w.laura);
    const dec = { ...hh(), month: '2026-12' };
    for (const person of [w.sandro, w.laura]) {
      const s = await ok(monthlySummarySchema, person, '/api/dashboard/summary', dec);
      // Nem o seguro de Sandro nem o celular de Laura (pessoais) entram no casal.
      expect(s).toMatchObject({ monthStatus: 'future', expenseCents: 200_001, incomeCents: 0 });
    }
    const byMember = await ok(
      spendingByMemberSchema,
      w.sandro,
      `/api/households/${w.casa}/spending-by-member`,
      { from: '2026-11', to: '2027-01' },
    );
    expect(byMember.byMonth.map((m) => [m.month, m.monthStatus, m.totalCents])).toEqual([
      ['2026-11', 'current', 154_950],
      ['2026-12', 'future', 200_001],
      ['2027-01', 'future', 200_000],
    ]);
    expect(byMember.members.find((m) => m.userId === w.laura.id)?.paidCents).toBeGreaterThanOrEqual(
      400_001,
    );

    const consolidated = await ok(consolidatedSchema, w.sandro, '/api/dashboard/consolidated', {
      month: '2026-12',
    });
    expect(consolidated).toMatchObject({
      monthStatus: 'future',
      personalExpenseCents: SEGURO,
      householdShareCents: 100_000,
    });
  });
});

describe('GET /api/dashboard/month-range', () => {
  it('último mês por contexto; pessoal de Laura nunca estende o seletor de Sandro', async () => {
    await lauraPhone(); // pessoal de Laura até out/2027
    await fridge(w.laura); // casal até jan/2027
    const range = (who: Person | { token: string }, q: Record<string, string> = {}) =>
      ok(monthRangeResponseSchema, who, '/api/dashboard/month-range', q);

    const { rows } = await h.owner.pool.query<{ first: string }>(
      `select to_char(min(occurred_on), 'YYYY-MM') first from transactions where household_id = $1`,
      [w.casa],
    );
    expect(await range(w.sandro, { context: 'personal' })).toEqual({
      context: 'personal',
      householdId: null,
      currentMonth: '2026-11',
      firstMonth: '2026-09',
      lastMonth: '2027-06',
      maxSelectableMonth: '2027-06',
    });
    expect(await range(w.sandro, hh())).toMatchObject({
      context: 'household',
      householdId: w.casa,
      firstMonth: rows[0]?.first,
      lastMonth: '2027-01',
    });
    expect(await range(w.sandro)).toMatchObject({ context: 'all', lastMonth: '2027-06' });
    expect((await range(w.laura, { context: 'personal' })).lastMonth).toBe('2027-10');
    expect((await range(w.laura)).lastMonth).toBe('2027-10');
    expect((await range(w.laura, hh())).lastMonth).toBe('2027-01');

    // Token de Sandro: o mesmo que a sessão.
    const { token } = await createToken(h, w.sandro, ['read']);
    expect((await range({ token })).lastMonth).toBe('2027-06');

    // Ana: casal dela vazio; o "Casa" não existe para ela.
    expect(await range(w.ana, { context: 'household', householdId: w.ape })).toMatchObject({
      firstMonth: null,
      lastMonth: null,
      maxSelectableMonth: '2026-11',
    });
    expect((await range(w.ana)).lastMonth).toBeNull();
    expect((await get(w.ana, '/api/dashboard/month-range', hh())).statusCode).toBe(404);
    expect(
      (await get(w.sandro, '/api/dashboard/month-range', { context: 'household' })).statusCode,
    ).toBe(400);
  });
});

describe('GET /api/transactions/installments/:groupId', () => {
  it('seguro do carro: total exato, já pago (3/10), restante, estados e descrição base', async () => {
    const r = await ok(
      installmentPurchaseSchema,
      w.sandro,
      `/api/transactions/installments/${await seguroGroup()}`,
    );
    expect(r).toMatchObject({
      context: 'personal',
      householdId: null,
      type: 'expense',
      description: 'Seguro do carro',
      paymentMethod: 'credit',
      paidByUserId: null,
      installmentTotal: 10,
      missingNumbers: [],
      totalCents: 312_900,
      paidCents: 3 * SEGURO,
      remainingCents: 7 * SEGURO,
      category: { systemKey: 'transport' },
    });
    expect(r.items.map((i) => [i.number, i.occurredOn, i.status])).toEqual([
      [1, '2026-09-08', 'past'],
      [2, '2026-10-08', 'past'],
      [3, '2026-11-08', 'past'],
      [4, '2026-12-08', 'upcoming'],
      [5, '2027-01-08', 'upcoming'],
      [6, '2027-02-08', 'upcoming'],
      [7, '2027-03-08', 'upcoming'],
      [8, '2027-04-08', 'upcoming'],
      [9, '2027-05-08', 'upcoming'],
      [10, '2027-06-08', 'upcoming'],
    ]);
  });

  it('privacidade: pessoal de Laura → 404 para Sandro (sessão e token) e para Ana; casal para os dois', async () => {
    const phone = await lauraPhone();
    const url = `/api/transactions/installments/${phone}`;
    const mine = await ok(installmentPurchaseSchema, w.laura, url);
    expect(mine).toMatchObject({ totalCents: 120_000, paidCents: 10_000, remainingCents: 110_000 });
    expect(mine.items[0]).toMatchObject({ number: 1, status: 'today' });

    const { token } = await createToken(h, w.sandro, ['read']);
    for (const who of [w.sandro, w.ana, { token }]) {
      const res = await get(who, url);
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }

    const fr = `/api/transactions/installments/${await fridge(w.laura)}`;
    for (const person of [w.sandro, w.laura]) {
      const r = await ok(installmentPurchaseSchema, person, fr);
      expect(r).toMatchObject({
        context: 'household',
        householdId: w.casa,
        paidByUserId: w.laura.id,
        totalCents: 400_001,
        paidCents: 0,
        remainingCents: 400_001,
      });
      expect(r.items.map((i) => [i.amountCents, i.status, i.paidByUserId])).toEqual([
        [200_001, 'upcoming', w.laura.id],
        [200_000, 'upcoming', w.laura.id],
      ]);
    }
    expect((await get(w.ana, fr)).statusCode).toBe(404);
  });

  it('ex-membro não vê a compra do casal (nem o mês futuro do casal); quem ficou vê', async () => {
    // Compra do casal sem parcela futura (24/10 e 24/11 = hoje): Sandro pagou 100.000.
    const items = await create(w.sandro, {
      context: 'household',
      householdId: w.casa,
      type: 'expense',
      amountCents: 100_000,
      categoryId: await categoryId(h, { householdId: w.casa }, 'housing'),
      occurredOn: '2026-10-24',
      description: 'Sofá',
      paidByUserId: w.sandro.id,
      installments: 2,
    });
    const group = items[0]?.installment?.groupId ?? '';
    // Seed: Laura deve 61.235; com o sofá (as duas já passaram/hoje), 111.235 → zera e sai.
    const settle = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 111_235,
        settledOn: '2026-11-24',
      },
    });
    expect(settle.statusCode).toBe(201);
    const left = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect([left.statusCode, left.body]).toEqual([200, expect.any(String)]);

    const url = `/api/transactions/installments/${group}`;
    expect((await get(w.laura, url)).statusCode).toBe(404);
    const kept = await ok(installmentPurchaseSchema, w.sandro, url);
    expect(kept).toMatchObject({ totalCents: 100_000, paidCents: 100_000, remainingCents: 0 });
    for (const [path, q] of [
      ['/api/dashboard/month-range', hh()],
      ['/api/dashboard/summary', { ...hh(), month: '2026-12' }],
      ['/api/transactions', { ...hh(), installments: 'only' }],
      ['/api/transactions/installment-purchases', hh()],
    ] as const) {
      expect([path, (await get(w.laura, path, q)).statusCode]).toEqual([path, 404]);
    }
    const lauraAll = await ok(listTransactionsResponseSchema, w.laura, '/api/transactions', {
      installments: 'only',
    });
    expect(lauraAll.items).toEqual([]);
    const lauraPurchases = await ok(
      listInstallmentPurchasesResponseSchema,
      w.laura,
      '/api/transactions/installment-purchases',
    );
    expect([lauraPurchases.items, lauraPurchases.remainingCentsTotal]).toEqual([[], 0]);
    const kept2 = await ok(
      listInstallmentPurchasesResponseSchema,
      w.sandro,
      '/api/transactions/installment-purchases',
      hh(),
    );
    expect(kept2.items.map((p) => p.groupId)).toEqual([group]);
    const lauraSearch = await ok(searchResponseSchema, w.laura, '/api/search', { q: 'sofá' });
    expect([lauraSearch.total, lauraSearch.resultTotal, lauraSearch.households]).toEqual([
      0,
      0,
      [],
    ]);
    expect(
      (await ok(monthRangeResponseSchema, w.laura, '/api/dashboard/month-range')).lastMonth,
    ).toBe('2026-11');
  });

  it('parcela excluída: total das que existem e missingNumbers', async () => {
    const group = await seguroGroup();
    const { rows } = await h.owner.pool.query<{ id: string }>(
      'select id from transactions where installment_group_id = $1 and installment_number = 5',
      [group],
    );
    const del = await call(h.server, 'DELETE', `/api/transactions/${rows[0]?.id}`, {
      cookie: w.sandro.cookie,
      query: { scope: 'this' },
    });
    expect(del.statusCode).toBe(200);
    const r = await ok(
      installmentPurchaseSchema,
      w.sandro,
      `/api/transactions/installments/${group}`,
    );
    expect(r).toMatchObject({
      installmentTotal: 10,
      missingNumbers: [5],
      totalCents: 9 * SEGURO,
      paidCents: 3 * SEGURO,
      remainingCents: 6 * SEGURO,
    });
    expect(r.items).toHaveLength(9);
  });

  it('validação: id inválido → 400; inexistente ou lançamento avulso → 404; sem sessão → 401', async () => {
    expect((await get(w.sandro, '/api/transactions/installments/nao-e-uuid')).statusCode).toBe(400);
    expect(
      (await get(w.sandro, '/api/transactions/installments/01900000-0000-7000-8000-000000000000'))
        .statusCode,
    ).toBe(404);
    const { rows } = await h.owner.pool.query<{ id: string }>(
      'select id from transactions where owner_id = $1 and installment_group_id is null limit 1',
      [w.sandro.id],
    );
    expect((await get(w.sandro, `/api/transactions/installments/${rows[0]?.id}`)).statusCode).toBe(
      404,
    );
    expect(
      (await call(h.server, 'GET', `/api/transactions/installments/${await seguroGroup()}`))
        .statusCode,
    ).toBe(401);
  });
});

describe('saldo do acerto e sair do casal com despesas futuras (ADR 0024)', () => {
  const balance = async (who: Person) => {
    const res = await get(who, `/api/households/${w.casa}/balance`);
    expect(res.statusCode).toBe(200);
    return res.json<{ amountCents: number; debtorUserId: string | null }>();
  };

  it('parcelas e avulsas futuras não entram no saldo; a de hoje entra', async () => {
    // Seed: Laura deve 61.235 a Sandro (antes e depois da regra — o seed não tem datas futuras).
    expect(await balance(w.sandro)).toMatchObject({
      amountCents: 61_235,
      debtorUserId: w.laura.id,
    });
    await fridge(w.sandro); // dez/jan, Sandro pagou: fora do saldo
    await create(w.sandro, {
      context: 'household',
      householdId: w.casa,
      type: 'expense',
      amountCents: 9_000,
      categoryId: await categoryId(h, { householdId: w.casa }, 'utilities'),
      occurredOn: '2026-12-01',
      description: 'Internet',
      paidByUserId: w.sandro.id,
    });
    expect(await balance(w.laura)).toMatchObject({ amountCents: 61_235, debtorUserId: w.laura.id });
    // Lançada hoje (24/11): entra.
    await create(w.sandro, {
      context: 'household',
      householdId: w.casa,
      type: 'expense',
      amountCents: 1_000,
      categoryId: await categoryId(h, { householdId: w.casa }, 'utilities'),
      occurredOn: '2026-11-24',
      description: 'Gás',
      paidByUserId: w.sandro.id,
    });
    expect((await balance(w.laura)).amountCents).toBe(61_735);

    // MCP (mesmo caso de uso): mesma regra.
    const { token } = await createToken(h, w.laura, ['read']);
    const client = await mcpClient(h.server, token);
    clients.push(client);
    const r = await callTool(client, 'get_household_balance', {});
    expect(r.isError).toBe(false);
    expect(r.text).toContain('617,35');
  });

  it('sair com despesa futura → 409 household_has_future_expenses com as compras; excluir conta herda', async () => {
    const group = await fridge(w.laura);
    const res = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({
      code: 'household_has_future_expenses',
      meta: {
        reason: 'future_expenses',
        purchaseCount: 1,
        expenseCount: 2,
        totalCents: 400_001,
        lastDate: '2027-01-15',
        purchases: [
          {
            installmentGroupId: group,
            description: 'Geladeira',
            paidByUserId: w.laura.id,
            count: 2,
            totalCents: 400_001,
            nextDate: '2026-12-15',
            lastDate: '2027-01-15',
          },
        ],
      },
    });
    // Excluir conta exige sair antes (continua 409 por casal ativo).
    const del = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.laura.cookie,
      body: { confirmEmail: 'laura@exemplo.com' },
    });
    expect(del.statusCode).toBe(409);

    // Excluídas as parcelas futuras ("esta e as próximas"), volta a regra do saldo.
    const first = (
      await ok(installmentPurchaseSchema, w.laura, `/api/transactions/installments/${group}`)
    ).items[0]?.id;
    const removed = await call(h.server, 'DELETE', `/api/transactions/${first}`, {
      cookie: w.laura.cookie,
      query: { scope: 'following' },
    });
    expect(removed.statusCode).toBe(200);
    const again = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(again.json()).toMatchObject({ code: 'conflict', meta: { reason: 'balance_pending' } });
  });
});

describe('GET /api/transactions?installments=only', () => {
  it('só parcelados (inclusive futuros), combinável; nada pessoal de outra pessoa', async () => {
    await lauraPhone();
    await fridge(w.laura);
    const list = (who: Person, q: Record<string, string>) =>
      ok(listTransactionsResponseSchema, who, '/api/transactions', { limit: '100', ...q });

    const all = await list(w.sandro, { installments: 'only' });
    expect(all.items).toHaveLength(12); // seguro 10 + geladeira 2
    expect(all.items.every((i) => i.installment !== null)).toBe(true);
    expect(all.items.some((i) => i.description === 'Celular')).toBe(false);
    expect(all.items[0]?.occurredOn).toBe('2027-06-08');

    const dec = await list(w.sandro, {
      context: 'personal',
      installments: 'only',
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(dec.items.map((i) => i.installment?.number)).toEqual([4]);
    const transport = await list(w.sandro, {
      context: 'personal',
      installments: 'only',
      categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'transport'),
      q: 'seguro',
    });
    expect(transport.items).toHaveLength(10);
    const casal = await list(w.sandro, { ...hh(), installments: 'only' });
    expect(casal.items.map((i) => i.description)).toEqual(['Geladeira', 'Geladeira']);
    const lauraAll = await list(w.laura, { installments: 'only' });
    expect(lauraAll.items).toHaveLength(14); // celular 12 + geladeira 2; nada do seguro
    expect(lauraAll.items.some((i) => i.description.startsWith('Seguro'))).toBe(false);

    // Paginação por cursor continua valendo com o filtro.
    const page = await list(w.sandro, { installments: 'only', limit: '5' });
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).not.toBeNull();

    expect((await get(w.sandro, '/api/transactions', { installments: 'all' })).statusCode).toBe(
      400,
    );
  });
});

describe('MCP: mês futuro com o scope do token', () => {
  it('get_summary de dezembro: só o seguro de Sandro, rotulado como futuro', async () => {
    await lauraPhone();
    const { token } = await createToken(h, w.sandro, ['read']);
    const client = await mcpClient(h.server, token);
    clients.push(client);
    const r = await callTool(client, 'get_summary', { month: '2026-12' });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('mês futuro');
    expect(r.text).toContain('previsto R$ 312,90');
    expect(r.text).not.toContain('Celular');
    expect(r.data.summary as { expenseCents: number; monthStatus: string }).toMatchObject({
      expenseCents: SEGURO,
      monthStatus: 'future',
    });
  });
});

describe('índices', () => {
  it('compra inteira usa o índice único (grupo, número); filtro de parcelados usa o do contexto', async () => {
    await h.owner.pool.query('analyze transactions');
    const plan = async (query: string, params: unknown[]): Promise<string> => {
      const client = await h.owner.pool.connect();
      try {
        await client.query('begin');
        await client.query('set local enable_seqscan = off');
        const { rows } = await client.query<{ 'QUERY PLAN': string }>(
          `explain (costs off) ${query}`,
          params,
        );
        await client.query('rollback');
        return rows.map((r) => r['QUERY PLAN']).join(' | ');
      } finally {
        client.release();
      }
    };
    expect(
      await plan(
        `select * from transactions where installment_group_id = $1 and installment_number >= 1
         and (owner_id = $2 or household_id in ($3)) order by installment_number`,
        [await seguroGroup(), w.sandro.id, w.casa],
      ),
    ).toMatch(/transactions_installment_uq/);
    expect(
      await plan(
        `select * from transactions where owner_id = $1 and installment_group_id is not null
         order by occurred_on desc, id desc limit 51`,
        [w.sandro.id],
      ),
      // Parcelas são minoria: o índice único (grupo, número) filtra `is not null`; com muitas,
      // o (owner_id, occurred_on desc). Os dois evitam varrer a tabela — sem índice novo.
    ).toMatch(/transactions_(installment_uq|owner_occurred_idx)/);
    expect(
      await plan(`select max(occurred_on) from transactions where owner_id = $1`, [w.sandro.id]),
    ).toMatch(/transactions_owner_\w+_idx/);
    // Compras agregadas (uma linha por grupo): mesmas parcelas do filtro de parcelados.
    expect(
      await plan(
        `select installment_group_id, (array_agg(occurred_on order by installment_number))[1]
         from transactions where owner_id = $1 and installment_group_id is not null
         group by installment_group_id`,
        [w.sandro.id],
      ),
    ).toMatch(/transactions_(installment_uq|owner_occurred_idx)/);
  });
});

describe('GET /api/dashboard/upcoming-installments: groupId por item', () => {
  it('cada parcela traz o grupo da compra; casal só a geladeira', async () => {
    const fr = await fridge(w.laura);
    const seguro = await seguroGroup();
    const mine = await ok(
      upcomingInstallmentsResponseSchema,
      w.sandro,
      '/api/dashboard/upcoming-installments',
      { context: 'personal' },
    );
    expect(mine.items.length).toBeGreaterThan(0);
    expect(new Set(mine.items.map((i) => i.groupId))).toEqual(new Set([seguro]));
    const casal = await ok(
      upcomingInstallmentsResponseSchema,
      w.laura,
      '/api/dashboard/upcoming-installments',
      hh(),
    );
    expect(casal.items.map((i) => [i.groupId, i.installment.number])).toEqual([
      [fr, 1],
      [fr, 2],
    ]);
  });
});

describe('GET /api/transactions/installment-purchases', () => {
  const PURCHASES = '/api/transactions/installment-purchases';

  it('uma linha por compra com as regras da compra inteira e o falta pagar de todas', async () => {
    const fr = await fridge(w.laura);
    await lauraPhone();
    const seguro = await seguroGroup();
    const all = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES);
    // Sem período: pela data da compra (parcela de referência) desc.
    expect(all.items.map((p) => p.groupId)).toEqual([fr, seguro]);
    expect(all).toMatchObject({
      purchaseCount: 2,
      nextCursor: null,
      remainingCentsTotal: 7 * SEGURO + 400_001,
    });
    expect(all.items[1]).toMatchObject({
      groupId: seguro,
      context: 'personal',
      householdId: null,
      type: 'expense',
      installmentTotal: 10,
      parcelCount: 10,
      paidCount: 3,
      missingNumbers: [],
      totalCents: 10 * SEGURO,
      paidCents: 3 * SEGURO,
      remainingCents: 7 * SEGURO,
      firstDate: '2026-09-08',
      lastDate: '2027-06-08',
      periodItems: [],
      next: { number: 4, occurredOn: '2026-12-08', amountCents: SEGURO, status: 'upcoming' },
    });
    expect(all.items[1]?.category.systemKey).toBe('transport');
    expect(all.items[0]).toMatchObject({
      context: 'household',
      householdId: w.casa,
      paidByUserId: w.laura.id,
      description: 'Geladeira',
      paidCount: 0,
      next: { number: 1, amountCents: 200_001, paidByUserId: w.laura.id },
    });

    // Com período: só compras com parcela nele; periodItems = as do período.
    const nov = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, {
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(nov.items.map((p) => p.groupId)).toEqual([seguro]);
    expect(nov.items[0]?.periodItems.map((i) => [i.number, i.status])).toEqual([[3, 'past']]);
    expect(nov.remainingCentsTotal).toBe(7 * SEGURO);
    const dec = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(dec.items.map((p) => [p.groupId, p.periodItems.map((i) => i.number)])).toEqual([
      [fr, [1]],
      [seguro, [4]],
    ]);

    // Filtros: contexto, categoria (da referência), texto.
    const casal = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, hh());
    expect(casal.items.map((p) => p.groupId)).toEqual([fr]);
    const transport = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, {
      context: 'personal',
      categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'transport'),
      q: 'SEGURO',
    });
    expect(transport.items.map((p) => p.groupId)).toEqual([seguro]);

    // Cursor: páginas sem repetir; o agregado é sempre de todas.
    const p1 = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, {
      limit: '1',
    });
    expect(p1.items.map((p) => p.groupId)).toEqual([fr]);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await ok(listInstallmentPurchasesResponseSchema, w.sandro, PURCHASES, {
      limit: '1',
      cursor: p1.nextCursor ?? '',
    });
    expect(p2.items.map((p) => p.groupId)).toEqual([seguro]);
    expect(p2.nextCursor).toBeNull();
    expect([p1.remainingCentsTotal, p2.remainingCentsTotal]).toEqual([
      all.remainingCentsTotal,
      all.remainingCentsTotal,
    ]);
  });

  it('privacidade: pessoais só do dono (sessão e token), casal só de membro, outro casal → 404', async () => {
    const fr = await fridge(w.sandro);
    const phone = await lauraPhone();
    const seguro = await seguroGroup();

    const laura = await ok(listInstallmentPurchasesResponseSchema, w.laura, PURCHASES);
    expect(laura.items.map((p) => p.groupId)).toEqual([fr, phone]);
    expect(laura.remainingCentsTotal).toBe(400_001 + 110_000);
    expect(JSON.stringify(laura)).not.toContain(seguro);

    const { token } = await createToken(h, w.sandro, ['read']);
    const viaToken = await ok(listInstallmentPurchasesResponseSchema, { token }, PURCHASES);
    expect(viaToken.items.map((p) => p.groupId)).toEqual([fr, seguro]);
    expect(JSON.stringify(viaToken)).not.toContain(phone);

    const ana = await ok(listInstallmentPurchasesResponseSchema, w.ana, PURCHASES);
    expect([ana.items, ana.purchaseCount, ana.remainingCentsTotal]).toEqual([[], 0, 0]);
    const foreign = await get(w.ana, PURCHASES, hh());
    expect(foreign.statusCode).toBe(404);
    expect(foreign.headers['content-type']).toContain('application/problem+json');
  });

  it('paymentMethod: pela parcela de referência; agregados respeitam; nada de outra pessoa', async () => {
    const fr = await fridge(w.laura); // sem forma de pagamento
    const seguro = await seguroGroup(); // crédito em todas as parcelas
    const phoneItems = await create(w.laura, {
      context: 'personal',
      type: 'expense',
      amountCents: 120_000,
      categoryId: await categoryId(h, { ownerId: w.laura.id }, 'shopping'),
      occurredOn: '2026-11-24',
      description: 'Celular',
      bank: 'nubank',
      paymentMethod: 'credit',
      installments: 12,
    });
    const phone = phoneItems[0]?.installment?.groupId;
    if (!phone) throw new Error('sem grupo');

    const byMethod = (who: Person | { token: string }, paymentMethod: string, extra = {}) =>
      ok(listInstallmentPurchasesResponseSchema, who, PURCHASES, { paymentMethod, ...extra });

    const credit = await byMethod(w.sandro, 'credit');
    expect(credit.items.map((p) => p.groupId)).toEqual([seguro]);
    expect([credit.purchaseCount, credit.remainingCentsTotal]).toEqual([1, 7 * SEGURO]);
    expect(JSON.stringify(credit)).not.toContain(phone);
    expect(JSON.stringify(credit)).not.toContain(fr);
    const pix = await byMethod(w.sandro, 'pix');
    expect([pix.items, pix.purchaseCount, pix.remainingCentsTotal]).toEqual([[], 0, 0]);

    // Só a parcela de referência (menor número) decide: 1/10 vira pix, 5/10 vira boleto.
    await h.owner.pool.query(
      `update transactions set payment_method = case installment_number when 1 then 'pix' else 'boleto' end
       where installment_group_id = $1 and installment_number in (1, 5)`,
      [seguro],
    );
    expect((await byMethod(w.sandro, 'credit')).items).toEqual([]);
    expect((await byMethod(w.sandro, 'boleto')).purchaseCount).toBe(0);
    const pixNow = await byMethod(w.sandro, 'pix');
    expect(pixNow.items.map((p) => p.groupId)).toEqual([seguro]);
    expect([pixNow.purchaseCount, pixNow.remainingCentsTotal]).toEqual([1, 7 * SEGURO]);
    expect(pixNow.items[0]?.paymentMethod).toBe('pix');
    // Combina com período, contexto e tipo (novembro: parcela 3/10, crédito; referência pix).
    const novPix = await byMethod(w.sandro, 'pix', {
      context: 'personal',
      type: 'expense',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(novPix.items.map((p) => [p.groupId, p.periodItems.map((i) => i.number)])).toEqual([
      [seguro, [3]],
    ]);
    expect((await byMethod(w.sandro, 'pix', hh())).items).toEqual([]);

    // Isolamento: Laura (sessão) e Sandro (token) só veem o que é deles; Ana nada.
    const lauraCredit = await byMethod(w.laura, 'credit');
    expect(lauraCredit.items.map((p) => p.groupId)).toEqual([phone]);
    expect([lauraCredit.purchaseCount, lauraCredit.remainingCentsTotal]).toEqual([1, 110_000]);
    const lauraPix = await byMethod(w.laura, 'pix');
    expect([lauraPix.items, lauraPix.purchaseCount, lauraPix.remainingCentsTotal]).toEqual([
      [],
      0,
      0,
    ]);
    const { token } = await createToken(h, w.sandro, ['read']);
    const viaToken = await byMethod({ token }, 'pix');
    expect(viaToken.items.map((p) => p.groupId)).toEqual([seguro]);
    expect(JSON.stringify(await byMethod({ token }, 'credit'))).not.toContain(phone);
    const ana = await byMethod(w.ana, 'credit');
    expect([ana.items, ana.purchaseCount, ana.remainingCentsTotal]).toEqual([[], 0, 0]);
    expect((await get(w.ana, PURCHASES, { paymentMethod: 'credit', ...hh() })).statusCode).toBe(
      404,
    );
  });

  it('validação: limite, cursor, casal sem id, período invertido → 400; sem sessão → 401', async () => {
    const invalid: Record<string, string>[] = [
      { paymentMethod: 'cheque' },
      { limit: '0' },
      { limit: '101' },
      { cursor: 'nao-e-cursor!' },
      { context: 'household' },
      { householdId: w.casa },
      { from: '2026-12-01', to: '2026-11-01' },
    ];
    for (const q of invalid) {
      expect([q, (await get(w.sandro, PURCHASES, q)).statusCode]).toEqual([q, 400]);
    }
    // Cursor bem formado mas que não decodifica: 422 (igual a GET /api/transactions).
    expect((await get(w.sandro, PURCHASES, { cursor: 'bm9wZQ' })).statusCode).toBe(422);
    expect((await call(h.server, 'GET', PURCHASES)).statusCode).toBe(401);
  });
});

describe('GET /api/search agrupada por compra', () => {
  it('parcelas da mesma compra = 1 resultado com total e próxima; items antigos intactos', async () => {
    const seguro = await seguroGroup();
    const r = await ok(searchResponseSchema, w.sandro, '/api/search', { q: 'seguro' });
    expect(r.personal.total).toBe(10);
    expect(r.personal.items).toHaveLength(5); // contrato anterior: limite por grupo
    expect([r.personal.resultTotal, r.resultTotal]).toEqual([1, 1]);
    expect(r.personal.results).toHaveLength(1);
    const [hit] = r.personal.results;
    // Representante = a parcela encontrada mais recente até hoje (3/10, 08/11).
    expect(hit?.transaction.installment).toMatchObject({ groupId: seguro, number: 3 });
    expect(hit?.purchase).toMatchObject({
      groupId: seguro,
      installmentTotal: 10,
      parcelCount: 10,
      matchedCount: 10,
      totalCents: 10 * SEGURO,
      paidCents: 3 * SEGURO,
      remainingCents: 7 * SEGURO,
      firstDate: '2026-09-08',
      lastDate: '2027-06-08',
      next: { number: 4, occurredOn: '2026-12-08' },
    });
  });

  it('privacidade: Laura não acha o seguro de Sandro; casal agrupado para os dois; Ana nada', async () => {
    const fr = await fridge(w.laura);
    const none = await ok(searchResponseSchema, w.laura, '/api/search', { q: 'seguro' });
    expect([none.total, none.resultTotal, none.personal.results]).toEqual([0, 0, []]);
    for (const person of [w.sandro, w.laura]) {
      const r = await ok(searchResponseSchema, person, '/api/search', { q: 'geladeira' });
      const g = r.households.find((x) => x.householdId === w.casa);
      expect(
        g?.results.map((x) => [
          x.purchase?.groupId,
          x.purchase?.matchedCount,
          x.purchase?.firstDate,
          x.purchase?.lastDate,
        ]),
      ).toEqual([[fr, 2, '2026-12-15', '2027-01-15']]);
      expect(g?.resultTotal).toBe(1);
    }
    const ana = await ok(searchResponseSchema, w.ana, '/api/search', { q: 'geladeira' });
    expect([ana.total, ana.resultTotal]).toEqual([0, 0]);
    expect(JSON.stringify(ana)).not.toContain(fr);
  });
});

describe('MCP: parcelas com o scope do token', () => {
  it('get_installment_purchase por texto/id; pessoal de outra pessoa → não encontrada', async () => {
    const phone = await lauraPhone();
    const seguro = await seguroGroup();
    const sandroToken = (await createToken(h, w.sandro, ['read'])).token;
    const client = await mcpClient(h.server, sandroToken);
    clients.push(client);
    const r = await callTool(client, 'get_installment_purchase', { search: 'seguro' });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('já passaram 3 de 10');
    expect(r.text).toContain('falta R$ 2.190,30');
    expect(r.text).toContain('Próxima: 08/12 · 4/10 · R$ 312,90');
    expect(r.data.purchase as { groupId: string }).toMatchObject({ groupId: seguro });

    const other = await callTool(client, 'get_installment_purchase', { group_id: phone });
    expect(other.isError).toBe(true);
    expect(other.text).not.toContain('Celular');
    const celular = await callTool(client, 'get_installment_purchase', { search: 'celular' });
    expect(celular.isError).toBe(true);
    expect(celular.text).toContain('Nenhuma compra parcelada');

    const lauraClient = await mcpClient(h.server, (await createToken(h, w.laura, ['read'])).token);
    clients.push(lauraClient);
    const list = await callTool(lauraClient, 'list_transactions', {
      installments_only: true,
      limit: 50,
    });
    expect(list.isError).toBe(false);
    expect(list.text).toContain('Celular');
    expect(list.text).not.toContain('Seguro');
    const items = list.data.items as { installment: unknown }[];
    expect(items).toHaveLength(12);
    expect(items.every((i) => i.installment !== null)).toBe(true);
  });
});
