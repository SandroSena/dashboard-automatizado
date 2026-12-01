/**
 * Gastos recorrentes (ADR 0027) contra o Postgres real (papel da API sem BYPASSRLS, RLS forçado):
 * rotas `/api/recurring`, rotina diária (`createRecurringCharges`), unicidade no banco, sem
 * retroativo, dia 31, cancelamento, mudança de valor, apagar gerado não regera, sair do casal,
 * excluir conta, seed, resumo ("sua metade"), prévia de datas e isolamento (HTTP, RLS direto e
 * MCP). "Hoje" começa em 24/11/2026.
 */
import type { Client } from '@modelcontextprotocol/client';
import {
  listRecurringResponseSchema,
  listTransactionsResponseSchema,
  recurringForecastSchema,
  previewRecurringResponseSchema,
  recurringChangeResponseSchema,
  recurringSchema,
  searchResponseSchema,
  type RecurringDto,
} from '@repo/shared';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Clock } from '../../src/application/ports/system.js';
import { createRecurringCharges } from '../../src/cleanup.js';
import { withScope } from '../../src/infra/db/scope.js';
import { SEED_RECURRING } from '../../src/infra/db/seed/dev-data.js';
import {
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';
import { callTool, mcpClient } from '../support/mcp.js';

let now = new Date('2026-11-24T15:00:00Z');
const clock: Clock = { now: () => now };
const at = (iso: string): void => {
  now = new Date(`${iso}T15:00:00Z`);
};

const h = createHarness({}, { clock });
let w: World;
const open: Client[] = [];

beforeEach(async () => {
  at('2026-11-24');
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of open.splice(0)) await c.close();
});
afterAll(() => h.close());

const job = () => createRecurringCharges({ db: h.app.db, clock, log: { info: () => undefined } });

const post = (person: Person, body: Record<string, unknown>) =>
  call(h.server, 'POST', '/api/recurring', { cookie: person.cookie, body });

const netflixBody = async (person: Person, extra: Record<string, unknown> = {}) => ({
  context: 'personal',
  description: 'Max',
  amountCents: 3_490,
  categoryId: await categoryId(h, { ownerId: person.id }, 'subscriptions'),
  bank: 'nubank',
  paymentMethod: 'credit',
  dayOfMonth: 15,
  ...extra,
});

const householdBody = async (householdId: string, extra: Record<string, unknown> = {}) => ({
  context: 'household',
  householdId,
  description: 'Aluguel',
  amountCents: 250_000,
  categoryId: await categoryId(h, { householdId }, 'housing'),
  dayOfMonth: 5,
  ...extra,
});

async function create(person: Person, body: Record<string, unknown>) {
  const res = await post(person, body);
  expect([res.statusCode, res.statusCode === 201 ? '' : res.body]).toEqual([201, '']);
  return recurringChangeResponseSchema.parse(res.json());
}

/** Datas dos lançamentos de um recorrente (lidas como dono do schema, sem RLS). */
async function chargesOf(recurringId: string): Promise<string[]> {
  const { rows } = await h.owner.pool.query<{ d: string }>(
    `select occurred_on::text as d from transactions where recurring_id = $1 order by occurred_on`,
    [recurringId],
  );
  return rows.map((r) => r.d);
}

describe('POST /api/recurring', () => {
  it('pessoal: 201 com próximas datas, nada gerado quando o dia já passou', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro));
    expect(r.recurring).toMatchObject({
      context: 'personal',
      householdId: null,
      amountCents: 3_490,
      dayOfMonth: 15,
      bank: 'nubank',
      status: 'active',
      startsOn: '2026-11-24',
      nextOccurrenceOn: '2026-12-15',
      nextOccurrences: ['2026-12-15', '2027-01-15', '2027-02-15'],
      lastOccurrenceOn: null,
      generatedCount: 0,
      paidByUserId: null,
      createdByUserId: w.sandro.id,
    });
    expect(r.generated).toEqual([]);
  });

  it('cobrança hoje sai na criação; lançamento normal marcado com recurringId (lista e busca)', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 24 }));
    expect(r.generated).toHaveLength(1);
    expect(r.generated[0]).toMatchObject({
      occurredOn: '2026-11-24',
      amountCents: 3_490,
      bank: 'nubank',
      recurringId: r.recurring.id,
    });
    expect(r.recurring).toMatchObject({ generatedCount: 1, lastOccurrenceOn: '2026-11-24' });
    const list = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { q: 'Max' },
    });
    const items = listTransactionsResponseSchema.parse(list.json()).items;
    expect(items.map((t) => t.recurringId)).toEqual([r.recurring.id]);
    const search = await call(h.server, 'GET', '/api/search', {
      cookie: w.sandro.cookie,
      query: { q: 'Max' },
    });
    expect(searchResponseSchema.parse(search.json()).personal.items[0]?.recurringId).toBe(
      r.recurring.id,
    );
  });

  it('sem retroativo: início no passado não lança meses anteriores', async () => {
    const r = await create(
      w.sandro,
      await netflixBody(w.sandro, { startsOn: '2025-01-10', dayOfMonth: 10 }),
    );
    expect(r.generated).toEqual([]);
    expect(r.recurring.nextOccurrenceOn).toBe('2026-12-10');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual([]);
  });

  it('receita no casal → 400 claro; categoria de outro tipo → 422; banco no casal / falta no pessoal → 400', async () => {
    const income = await post(w.sandro, await householdBody(w.casa, { type: 'income' }));
    expect(income.statusCode).toBe(400);
    expect(income.body).toContain('No casal, recorrente é só despesa');
    const salary = await post(
      w.sandro,
      await netflixBody(w.sandro, {
        categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'salary'),
      }),
    );
    expect(salary.statusCode).toBe(422);
    expect(salary.body).toContain('categoria de despesa');
    // Receita pessoal com categoria de despesa → 422.
    const wrongKind = await post(w.sandro, await netflixBody(w.sandro, { type: 'income' }));
    expect(wrongKind.statusCode).toBe(422);
    expect(wrongKind.body).toContain('categoria de receita');
    const bank = await post(w.sandro, await householdBody(w.casa, { bank: 'itau' }));
    expect(bank.statusCode).toBe(400);
    expect(bank.json<{ errors: { path: string }[] }>().errors[0]?.path).toBe('body.bank');
    const noBank: Record<string, unknown> = { ...(await netflixBody(w.sandro)), bank: undefined };
    expect((await post(w.sandro, noBank)).statusCode).toBe(400);
    const day = await post(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 32 }));
    expect(day.statusCode).toBe(400);
  });

  it('casal: membro cria, pago por quem criou; não-membro → 404', async () => {
    at('2026-12-05');
    const r = await create(w.laura, await householdBody(w.casa));
    expect(r.recurring).toMatchObject({
      context: 'household',
      bank: null,
      paidByUserId: w.laura.id,
    });
    expect(r.generated[0]).toMatchObject({ paidByUserId: w.laura.id, bank: null });
    expect((await post(w.ana, await householdBody(w.casa))).statusCode).toBe(404);
  });
});

describe('rotina diária', () => {
  it('gera no dia, faz catch-up e não duplica (2× e em paralelo)', async () => {
    const a = await create(w.sandro, await netflixBody(w.sandro));
    const b = await create(w.ana, await householdBody(w.ape));
    at('2027-02-20');
    const [x, y] = await Promise.all([job().execute(), job().execute()]);
    // 6 destes + 3 meses (dez–fev) de cada recorrente do seed.
    expect(x.generated + y.generated).toBe(6 + SEED_RECURRING.length * 3);
    expect((await job().execute()).generated).toBe(0);
    expect(await chargesOf(a.recurring.id)).toEqual(['2026-12-15', '2027-01-15', '2027-02-15']);
    expect(await chargesOf(b.recurring.id)).toEqual(['2026-12-05', '2027-01-05', '2027-02-05']);
    const got = await call(h.server, 'GET', `/api/recurring/${a.recurring.id}`, {
      cookie: w.sandro.cookie,
    });
    expect(recurringSchema.parse(got.json())).toMatchObject({
      generatedCount: 3,
      lastOccurrenceOn: '2027-02-15',
      nextOccurrenceOn: '2027-03-15',
    });
    // Casal: gerado como despesa do casal paga por quem criou.
    const { rows } = await h.owner.pool.query<{ paid: string; hh: string }>(
      'select paid_by_user_id as paid, household_id as hh from transactions where recurring_id = $1',
      [b.recurring.id],
    );
    expect(rows.every((r) => r.paid === w.ana.id && r.hh === w.ape)).toBe(true);
  });

  it('dia 31 em fevereiro e em meses de 30 → último dia', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 31 }));
    expect(r.recurring.nextOccurrenceOn).toBe('2026-11-30');
    at('2027-04-30');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual([
      '2026-11-30',
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('apagar ou mudar a data de um gerado não o faz ser gerado de novo', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro));
    at('2027-01-20');
    await job().execute();
    const { rows } = await h.owner.pool.query<{ id: string }>(
      'select id from transactions where recurring_id = $1 order by occurred_on',
      [r.recurring.id],
    );
    const [dec, jan] = rows;
    const del = await call(h.server, 'DELETE', `/api/transactions/${dec?.id ?? ''}`, {
      cookie: w.sandro.cookie,
    });
    expect(del.statusCode).toBe(200);
    const moved = await call(h.server, 'PATCH', `/api/transactions/${jan?.id ?? ''}`, {
      cookie: w.sandro.cookie,
      body: { occurredOn: '2027-01-02', amountCents: 1_000 },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ recurringId: string }>().recurringId).toBe(r.recurring.id);
    await job().execute();
    at('2027-01-31');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual(['2027-01-02']);
  });

  it('unicidade no banco: (recurring_id, mês) não se repete', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 24 }));
    const dup = h.owner.pool.query(
      `insert into transactions (id, owner_id, type, amount_cents, occurred_on, description, bank,
         category_id, created_by_user_id, recurring_id, recurring_month)
       select gen_random_uuid(), owner_id, type, amount_cents, occurred_on + 1, description, bank,
         category_id, created_by_user_id, recurring_id, recurring_month
       from transactions where recurring_id = $1`,
      [r.recurring.id],
    );
    await expect(dup).rejects.toThrow(/transactions_recurring_month_uq/);
  });
});

describe('PATCH e cancelamento', () => {
  it('novo valor vale para o mês ainda não gerado; os gerados não mudam', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro));
    at('2026-12-10');
    const up = await call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
      cookie: w.sandro.cookie,
      body: { amountCents: 3_990 },
    });
    expect(up.statusCode).toBe(200);
    expect(recurringChangeResponseSchema.parse(up.json()).recurring.nextOccurrenceOn).toBe(
      '2026-12-15',
    );
    at('2026-12-15');
    await job().execute();
    at('2026-12-20');
    await call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
      cookie: w.sandro.cookie,
      body: { amountCents: 4_490 },
    });
    at('2027-01-15');
    await job().execute();
    const { rows } = await h.owner.pool.query<{ d: string; c: string }>(
      'select occurred_on::text as d, amount_cents::text as c from transactions where recurring_id = $1 order by 1',
      [r.recurring.id],
    );
    expect(rows).toEqual([
      { d: '2026-12-15', c: '3990' },
      { d: '2027-01-15', c: '4490' },
    ]);
  });

  it('cancelar: para os futuros, mantém os gerados, idempotente; alterar depois → 409', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 24 }));
    const c1 = await call(h.server, 'POST', `/api/recurring/${r.recurring.id}/cancel`, {
      cookie: w.sandro.cookie,
    });
    expect(c1.statusCode).toBe(200);
    const canceled = recurringSchema.parse(c1.json());
    expect(canceled).toMatchObject({
      status: 'canceled',
      nextOccurrenceOn: null,
      nextOccurrences: [],
    });
    const c2 = await call(h.server, 'POST', `/api/recurring/${r.recurring.id}/cancel`, {
      cookie: w.sandro.cookie,
    });
    expect(recurringSchema.parse(c2.json()).canceledAt).toBe(canceled.canceledAt);
    at('2027-03-01');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual(['2026-11-24']);
    const patch = await call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
      cookie: w.sandro.cookie,
      body: { amountCents: 1 },
    });
    expect(patch.statusCode).toBe(409);
    expect(patch.json<{ code: string }>().code).toBe('recurring_canceled');
    const active = await call(h.server, 'GET', '/api/recurring', {
      cookie: w.sandro.cookie,
      query: { context: 'personal' },
    });
    const names = listRecurringResponseSchema.parse(active.json()).items.map((i) => i.description);
    expect(names).not.toContain('Max');
  });

  it('casal: o outro membro altera e cancela', async () => {
    const r = await create(w.ana, await householdBody(w.ape));
    const up = await call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
      cookie: w.bruno.cookie,
      body: { amountCents: 260_000 },
    });
    expect(up.statusCode).toBe(200);
    const c = await call(h.server, 'POST', `/api/recurring/${r.recurring.id}/cancel`, {
      cookie: w.bruno.cookie,
    });
    expect(recurringSchema.parse(c.json()).status).toBe('canceled');
  });

  it('categoria usada por recorrente não pode ser excluída (409)', async () => {
    const cat = await call(h.server, 'POST', '/api/categories', {
      cookie: w.sandro.cookie,
      body: { context: 'personal', kind: 'expense', name: 'Streaming' },
    });
    const categoryIdNew = cat.json<{ id: string }>().id;
    await create(w.sandro, await netflixBody(w.sandro, { categoryId: categoryIdNew }));
    const del = await call(h.server, 'DELETE', `/api/categories/${categoryIdNew}`, {
      cookie: w.sandro.cookie,
    });
    expect(del.statusCode).toBe(409);
    expect(del.json<{ code: string }>().code).toBe('category_has_recurring');
  });
});

describe('sair do casal e excluir conta', () => {
  it('sair cancela os recorrentes do casal; gerados ficam; ex-membro não vê mais', async () => {
    const r = await create(w.ana, await householdBody(w.ape, { dayOfMonth: 28 }));
    const mine = await create(w.bruno, await netflixBody(w.bruno));
    const left = await call(h.server, 'POST', `/api/households/${w.ape}/leave`, {
      cookie: w.bruno.cookie,
    });
    expect(left.statusCode).toBe(200);
    const ana = await call(h.server, 'GET', '/api/recurring', {
      cookie: w.ana.cookie,
      query: { status: 'all' },
    });
    const items = listRecurringResponseSchema.parse(ana.json()).items;
    expect(items.find((i) => i.id === r.recurring.id)?.status).toBe('canceled');
    const brunoGet = await call(h.server, 'GET', `/api/recurring/${r.recurring.id}`, {
      cookie: w.bruno.cookie,
    });
    expect(brunoGet.statusCode).toBe(404);
    at('2026-12-31');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual([]);
    expect(await chargesOf(mine.recurring.id)).toEqual(['2026-12-15']);

    // Excluir conta apaga os recorrentes pessoais (e os lançamentos pessoais).
    const del = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.bruno.cookie,
      body: { confirmEmail: 'bruno@exemplo.com' },
    });
    expect(del.statusCode).toBe(204);
    const { rows } = await h.owner.pool.query<{ n: number }>(
      'select count(*)::int as n from recurring_expenses where owner_id = $1',
      [w.bruno.id],
    );
    expect(rows[0]?.n).toBe(0);
    expect((await job().execute()).failures).toBe(0);
  });
});

describe('isolamento', () => {
  it('seed: cada um vê os seus + os do casal', async () => {
    const list = async (p: Person) =>
      listRecurringResponseSchema
        .parse((await call(h.server, 'GET', '/api/recurring', { cookie: p.cookie })).json())
        .items.map((i) => i.description)
        .sort();
    expect(SEED_RECURRING).toHaveLength(6);
    expect(SEED_RECURRING.filter((r) => r.who === 'casa')).toHaveLength(1);
    expect(await list(w.sandro)).toEqual(['Aluguel', 'Internet', 'Netflix', 'Seguro residencial']);
    expect(await list(w.laura)).toEqual(['Aluguel', 'Pilates', 'Seguro residencial']);
    expect(await list(w.ana)).toEqual([]);
  });

  it('HTTP: pessoal alheio e casal alheio → 404; sem sessão → 401; token read não escreve', async () => {
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    const casa = await create(w.sandro, await householdBody(w.casa, { dayOfMonth: 28 }));
    for (const [person, id] of [
      [w.laura, mine.recurring.id],
      [w.ana, mine.recurring.id],
      [w.ana, casa.recurring.id],
    ] as const) {
      const get = await call(h.server, 'GET', `/api/recurring/${id}`, { cookie: person.cookie });
      expect(get.statusCode).toBe(404);
      const patch = await call(h.server, 'PATCH', `/api/recurring/${id}`, {
        cookie: person.cookie,
        body: { amountCents: 1 },
      });
      expect(patch.statusCode).toBe(404);
      const cancel = await call(h.server, 'POST', `/api/recurring/${id}/cancel`, {
        cookie: person.cookie,
      });
      expect(cancel.statusCode).toBe(404);
    }
    const lauraPersonal = await call(h.server, 'GET', '/api/recurring', {
      cookie: w.laura.cookie,
      query: { context: 'personal', status: 'all' },
    });
    expect(
      listRecurringResponseSchema.parse(lauraPersonal.json()).items.map((i) => i.description),
    ).toEqual(['Aluguel', 'Pilates']);
    const anaCasa = await call(h.server, 'GET', '/api/recurring', {
      cookie: w.ana.cookie,
      query: { context: 'household', householdId: w.casa },
    });
    expect(anaCasa.statusCode).toBe(404);
    expect((await call(h.server, 'GET', '/api/recurring')).statusCode).toBe(401);
    const read = await createToken(h, w.sandro, ['read']);
    expect((await call(h.server, 'GET', '/api/recurring', { token: read.token })).statusCode).toBe(
      200,
    );
    const denied = await call(h.server, 'POST', `/api/recurring/${mine.recurring.id}/cancel`, {
      token: read.token,
    });
    expect(denied.statusCode).toBe(403);
    // Nada mudou.
    expect(await chargesOf(mine.recurring.id)).toEqual([]);
  });

  it('RLS direto: o papel da API não vê recorrente alheio nem sem escopo', async () => {
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    const count = (userId: string) =>
      withScope(h.app.db, userId, async (tx) => {
        const r = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from recurring_expenses where id = ${mine.recurring.id}`,
        );
        return r.rows[0]?.n;
      });
    expect(await count(w.sandro.id)).toBe(1);
    expect(await count(w.laura.id)).toBe(0);
    expect(await count(w.ana.id)).toBe(0);
    const { rows } = await h.app.pool.query<{ n: number }>(
      'select count(*)::int as n from recurring_expenses',
    );
    expect(rows[0]?.n).toBe(0);
    // Inserir em nome de outra pessoa é barrado pela política.
    const forged = withScope(h.app.db, w.laura.id, (tx) =>
      tx.execute(
        sql`update recurring_expenses set amount_cents = 1 where id = ${mine.recurring.id}`,
      ),
    );
    await expect(forged).resolves.toMatchObject({ rowCount: 0 });
  });

  it('MCP: list/update/cancel só do que a pessoa vê', async () => {
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    const laura = await mcpClient(h.server, (await createToken(h, w.laura)).token);
    const ana = await mcpClient(h.server, (await createToken(h, w.ana)).token);
    open.push(laura, ana);
    const lauraList = await callTool(laura, 'list_recurring', { status: 'all' });
    const lauraItems = (lauraList.data.items as RecurringDto[]).map((i) => i.description).sort();
    expect(lauraItems).toEqual(['Aluguel', 'Pilates', 'Seguro residencial']);
    expect(lauraList.text).not.toContain('Max');
    expect(lauraList.text).not.toContain('Netflix');
    const lauraCasa = await callTool(laura, 'list_recurring', { context: 'household' });
    expect(lauraCasa.text).toContain('Total por mês: R$ 89,75 · sua metade: R$ 44,87.');
    const anaList = await callTool(ana, 'list_recurring', {});
    expect(anaList.data.items).toEqual([]);
    for (const name of ['update_recurring', 'cancel_recurring']) {
      const r = await callTool(laura, name, {
        id: mine.recurring.id,
        ...(name === 'update_recurring' ? { amount_cents: 1 } : {}),
      });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('não encontrado');
    }
    const sandro = await mcpClient(h.server, (await createToken(h, w.sandro)).token);
    open.push(sandro);
    const added = await callTool(sandro, 'add_recurring', {
      description: 'Spotify',
      amount_cents: 2_190,
      category: 'spotify',
      day_of_month: 24,
      bank: 'itau',
    });
    expect(added.isError, added.text).toBe(false);
    expect(added.text).toContain('Já lancei o de 24/11.');
    const listed = await callTool(sandro, 'list_transactions', { search: 'Spotify' });
    expect(listed.text).toContain('· recorrente ·');
    const lauraTx = await callTool(laura, 'list_transactions', { search: 'Spotify' });
    expect(lauraTx.text).toContain('Nenhum lançamento');
  });
});

describe('GET /api/recurring — summary', () => {
  const list = (p: Person, query: Record<string, string>) =>
    call(h.server, 'GET', '/api/recurring', { cookie: p.cookie, query });

  it('casal com valor ímpar: cada membro vê a sua metade (ímpar com quem criou)', async () => {
    // Seed: "Seguro residencial" 89,75 criado pelo Sandro. Laura cria um de 10,00.
    await create(w.laura, await householdBody(w.casa, { amountCents: 1_000, description: 'Gás' }));
    // Fora do resumo: começa no futuro / cancelado.
    await create(w.sandro, await householdBody(w.casa, { startsOn: '2026-12-01' }));
    const c = await create(w.sandro, await householdBody(w.casa, { amountCents: 333 }));
    await call(h.server, 'POST', `/api/recurring/${c.recurring.id}/cancel`, {
      cookie: w.sandro.cookie,
    });
    const q = { context: 'household', householdId: w.casa, status: 'all' };
    const sandro = listRecurringResponseSchema.parse((await list(w.sandro, q)).json());
    const laura = listRecurringResponseSchema.parse((await list(w.laura, q)).json());
    expect(sandro.summary).toEqual({
      monthlyTotalCents: 9_975,
      monthlyIncomeCents: 0,
      yourShareCents: 4_488 + 500,
    });
    expect(laura.summary).toEqual({
      monthlyTotalCents: 9_975,
      monthlyIncomeCents: 0,
      yourShareCents: 4_487 + 500,
    });
    expect(sandro.items).toHaveLength(4);
  });

  it('pessoal e all: total sem "sua metade"; nunca soma o pessoal de outra pessoa', async () => {
    const personal = listRecurringResponseSchema.parse(
      (await list(w.sandro, { context: 'personal' })).json(),
    );
    // Aluguel 2.400,00 + Netflix 59,90 + Internet 129,90 (seed).
    expect(personal.summary).toEqual({
      monthlyTotalCents: 258_980,
      monthlyIncomeCents: 0,
      yourShareCents: null,
    });
    const lauraAll = listRecurringResponseSchema.parse((await list(w.laura, {})).json());
    // Aluguel + Pilates (dela) + Seguro residencial do casal (valor cheio).
    expect(lauraAll.summary).toEqual({
      monthlyTotalCents: 272_000 + 8_975,
      monthlyIncomeCents: 0,
      yourShareCents: null,
    });
    const ana = listRecurringResponseSchema.parse((await list(w.ana, {})).json());
    expect(ana.summary).toEqual({
      monthlyTotalCents: 0,
      monthlyIncomeCents: 0,
      yourShareCents: null,
    });
    const anaCasa = await list(w.ana, { context: 'household', householdId: w.casa });
    expect(anaCasa.statusCode).toBe(404);
  });
});

describe('POST /api/recurring/preview', () => {
  const preview = (p: Person, body: Record<string, unknown>) =>
    call(h.server, 'POST', '/api/recurring/preview', { cookie: p.cookie, body });
  const count = async () => {
    const { rows } = await h.owner.pool.query<{ r: number; t: number }>(
      `select (select count(*)::int from recurring_expenses) as r,
              (select count(*)::int from transactions) as t`,
    );
    return rows[0];
  };

  it('criação: aceita o corpo inteiro, não grava nada, mesmas datas do POST', async () => {
    const before = await count();
    const body = await netflixBody(w.sandro, { dayOfMonth: 31 });
    const res = await preview(w.sandro, body);
    expect(res.statusCode).toBe(200);
    expect(previewRecurringResponseSchema.parse(res.json())).toEqual({
      firstOccurrenceOn: '2026-11-30',
      nextOccurrences: ['2026-11-30', '2026-12-31', '2027-01-31'],
      generatesOnSave: false,
    });
    const today = await preview(w.sandro, { dayOfMonth: 24 });
    expect(today.json()).toMatchObject({ firstOccurrenceOn: '2026-11-24', generatesOnSave: true });
    expect(await count()).toEqual(before);
    const saved = await create(w.sandro, body);
    expect(saved.recurring.nextOccurrences).toEqual(
      res.json<{ nextOccurrences: string[] }>().nextOccurrences,
    );
  });

  it('validação leve: dia e início; sem dia nem recurringId → 400', async () => {
    expect((await preview(w.sandro, { dayOfMonth: 32 })).statusCode).toBe(400);
    expect((await preview(w.sandro, {})).statusCode).toBe(400);
    expect((await preview(w.sandro, { dayOfMonth: 5, startsOn: '2026-02-30' })).statusCode).toBe(
      400,
    );
    expect((await preview(w.sandro, { dayOfMonth: 5, startsOn: '2029-01-01' })).statusCode).toBe(
      422,
    );
  });

  it('edição: cursor atual; dia que já passou no mês não cobrado vence ao salvar', async () => {
    const r = await create(w.sandro, await netflixBody(w.sandro, { dayOfMonth: 24 })); // nov gerado
    at('2026-12-10');
    const res = await preview(w.sandro, { recurringId: r.recurring.id, dayOfMonth: 5 });
    expect(res.json()).toEqual({
      firstOccurrenceOn: '2026-12-05',
      nextOccurrences: ['2026-12-05', '2027-01-05', '2027-02-05'],
      generatesOnSave: true,
    });
    expect(await chargesOf(r.recurring.id)).toEqual(['2026-11-24']);
    const saved = await call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
      cookie: w.sandro.cookie,
      body: { dayOfMonth: 5 },
    });
    const change = recurringChangeResponseSchema.parse(saved.json());
    expect(change.generated.map((t) => t.occurredOn)).toEqual(['2026-12-05']);
    // Depois de salvar, o cursor andou: a prévia acompanha.
    const after = await preview(w.sandro, { recurringId: r.recurring.id });
    expect(after.json()).toMatchObject({ firstOccurrenceOn: '2027-01-05', generatesOnSave: false });
    const late = await preview(w.sandro, { recurringId: r.recurring.id, startsOn: '2026-01-01' });
    expect(late.statusCode).toBe(422);
  });

  it('isolamento: recorrente alheio → 404; cancelado → 409; sem sessão → 401; token read → 403', async () => {
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    const casa = await create(w.sandro, await householdBody(w.casa, { dayOfMonth: 28 }));
    for (const [person, id] of [
      [w.laura, mine.recurring.id],
      [w.ana, mine.recurring.id],
      [w.ana, casa.recurring.id],
    ] as const) {
      expect((await preview(person, { recurringId: id, dayOfMonth: 3 })).statusCode).toBe(404);
    }
    // Membro do casal prevê o do casal.
    expect((await preview(w.laura, { recurringId: casa.recurring.id })).statusCode).toBe(200);
    await call(h.server, 'POST', `/api/recurring/${casa.recurring.id}/cancel`, {
      cookie: w.sandro.cookie,
    });
    const canceled = await preview(w.laura, { recurringId: casa.recurring.id });
    expect(canceled.statusCode).toBe(409);
    expect(canceled.json<{ code: string }>().code).toBe('recurring_canceled');
    const anon = await call(h.server, 'POST', '/api/recurring/preview', {
      body: { dayOfMonth: 5 },
    });
    expect(anon.statusCode).toBe(401);
    const write = await createToken(h, w.sandro);
    const bearer = await call(h.server, 'POST', '/api/recurring/preview', {
      token: write.token,
      body: { dayOfMonth: 5 },
    });
    expect(bearer.statusCode).toBe(200);
    const read = await createToken(h, w.sandro, ['read']);
    const denied = await call(h.server, 'POST', '/api/recurring/preview', {
      token: read.token,
      body: { dayOfMonth: 5 },
    });
    expect(denied.statusCode).toBe(403);
  });
});

describe('GET /api/transactions?recurringId=', () => {
  it('só os gerados daquele recorrente; alheio → vazio (HTTP e token)', async () => {
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    await create(w.sandro, await netflixBody(w.sandro, { description: 'Outro', dayOfMonth: 20 }));
    const casa = await create(w.sandro, await householdBody(w.casa, { dayOfMonth: 28 }));
    at('2027-01-31');
    await job().execute();
    const list = async (p: Person, recurringId: string) =>
      listTransactionsResponseSchema.parse(
        (
          await call(h.server, 'GET', '/api/transactions', {
            cookie: p.cookie,
            query: { recurringId },
          })
        ).json(),
      ).items;
    const items = await list(w.sandro, mine.recurring.id);
    expect(items.map((t) => t.occurredOn)).toEqual(['2027-01-15', '2026-12-15']);
    expect(items.every((t) => t.recurringId === mine.recurring.id)).toBe(true);
    expect(await list(w.laura, mine.recurring.id)).toEqual([]);
    expect(await list(w.ana, mine.recurring.id)).toEqual([]);
    expect(await list(w.ana, casa.recurring.id)).toEqual([]);
    expect((await list(w.laura, casa.recurring.id)).map((t) => t.occurredOn)).toEqual([
      '2027-01-28',
      '2026-12-28',
      '2026-11-28',
    ]);
    const token = await createToken(h, w.laura, ['read']);
    const viaToken = await call(h.server, 'GET', '/api/transactions', {
      token: token.token,
      query: { recurringId: mine.recurring.id },
    });
    expect(listTransactionsResponseSchema.parse(viaToken.json()).items).toEqual([]);
    const bad = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { recurringId: 'nao-e-uuid' },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('receita recorrente pessoal (revisão 2026-12-01)', () => {
  const salaryBody = async (person: Person, extra: Record<string, unknown> = {}) => ({
    context: 'personal',
    type: 'income',
    description: 'Salário fixo',
    amountCents: 600_000,
    categoryId: await categoryId(h, { ownerId: person.id }, 'salary'),
    bank: 'itau',
    paymentMethod: 'transfer',
    dayOfMonth: 24,
    ...extra,
  });

  async function typesOf(recurringId: string): Promise<string[]> {
    const { rows } = await h.owner.pool.query<{ t: string }>(
      'select type as t from transactions where recurring_id = $1 order by occurred_on',
      [recurringId],
    );
    return rows.map((r) => r.t);
  }

  it('cria, gera receitas (na criação e na rotina), aparece com type e no total de receitas', async () => {
    const r = await create(w.sandro, await salaryBody(w.sandro));
    expect(r.recurring).toMatchObject({
      context: 'personal',
      type: 'income',
      amountCents: 600_000,
      bank: 'itau',
      generatedCount: 1,
      category: { systemKey: 'salary', kind: 'income' },
    });
    expect(r.generated[0]).toMatchObject({
      type: 'income',
      occurredOn: '2026-11-24',
      recurringId: r.recurring.id,
    });
    at('2027-01-25');
    await job().execute();
    expect(await chargesOf(r.recurring.id)).toEqual(['2026-11-24', '2026-12-24', '2027-01-24']);
    expect(await typesOf(r.recurring.id)).toEqual(['income', 'income', 'income']);
    // Despesa sem `type` continua sendo despesa (compatibilidade).
    const max = await create(w.sandro, await netflixBody(w.sandro));
    expect(max.recurring.type).toBe('expense');

    const list = listRecurringResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/recurring', {
          cookie: w.sandro.cookie,
          query: { context: 'personal' },
        })
      ).json(),
    );
    expect(list.items.find((i) => i.id === r.recurring.id)?.type).toBe('income');
    // Seed (2.589,80 de despesas) + Max; a receita fica só em monthlyIncomeCents.
    expect(list.summary).toEqual({
      monthlyTotalCents: 258_980 + 3_490,
      monthlyIncomeCents: 600_000,
      yourShareCents: null,
    });
  });

  it('tipo é imutável (PATCH com outro tipo → 422); mesmo tipo e valor novo passam', async () => {
    const r = await create(w.sandro, await salaryBody(w.sandro, { dayOfMonth: 5 }));
    const patch = (body: Record<string, unknown>) =>
      call(h.server, 'PATCH', `/api/recurring/${r.recurring.id}`, {
        cookie: w.sandro.cookie,
        body,
      });
    const changed = await patch({ type: 'expense' });
    expect(changed.statusCode).toBe(422);
    expect(changed.body).toContain('não muda depois de criado');
    const wrongCategory = await patch({
      categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'subscriptions'),
    });
    expect(wrongCategory.statusCode).toBe(422);
    const ok = await patch({ type: 'income', amountCents: 650_000 });
    expect(ok.statusCode).toBe(200);
    expect(recurringChangeResponseSchema.parse(ok.json()).recurring).toMatchObject({
      type: 'income',
      amountCents: 650_000,
    });
  });

  it('CHECK do banco barra receita no casal; FK composta barra categoria de outro tipo', async () => {
    const casa = await create(w.sandro, await householdBody(w.casa, { dayOfMonth: 28 }));
    await expect(
      h.owner.pool.query("update recurring_expenses set type = 'income' where id = $1", [
        casa.recurring.id,
      ]),
    ).rejects.toThrow(/recurring_expenses_household_expense_chk/);
    const mine = await create(w.sandro, await netflixBody(w.sandro));
    await expect(
      h.owner.pool.query("update recurring_expenses set type = 'income' where id = $1", [
        mine.recurring.id,
      ]),
    ).rejects.toThrow(/recurring_expenses_owner_category_fk/);
    await expect(
      h.owner.pool.query("update recurring_expenses set type = 'other' where id = $1", [
        mine.recurring.id,
      ]),
    ).rejects.toThrow(/recurring_expenses_type_chk/);
  });

  it('Previsto do mês ignora receitas recorrentes (pessoal e consolidado)', async () => {
    const forecast = async (query: Record<string, string>) =>
      recurringForecastSchema.parse(
        (
          await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
            cookie: w.sandro.cookie,
            query,
          })
        ).json(),
      );
    const before = await forecast({ context: 'personal' });
    const beforeConsolidated = await forecast({ context: 'personal', consolidated: 'true' });
    const beforeNext = await forecast({ context: 'personal', month: '2026-12' });
    await create(w.sandro, await salaryBody(w.sandro, { dayOfMonth: 28 }));
    const after = await forecast({ context: 'personal' });
    expect(after.recurringCents).toBe(before.recurringCents);
    expect(after.items.map((i) => i.description)).not.toContain('Salário fixo');
    expect((await forecast({ context: 'personal', consolidated: 'true' })).recurringCents).toBe(
      beforeConsolidated.recurringCents,
    );
    expect((await forecast({ context: 'personal', month: '2026-12' })).recurringCents).toBe(
      beforeNext.recurringCents,
    );
  });

  it('isolamento: outro membro do casal e outro casal não veem (sessão, token, MCP, RLS)', async () => {
    const r = await create(w.sandro, await salaryBody(w.sandro, { dayOfMonth: 5 }));
    for (const person of [w.laura, w.ana]) {
      const get = await call(h.server, 'GET', `/api/recurring/${r.recurring.id}`, {
        cookie: person.cookie,
      });
      expect(get.statusCode).toBe(404);
      const list = listRecurringResponseSchema.parse(
        (
          await call(h.server, 'GET', '/api/recurring', {
            cookie: person.cookie,
            query: { status: 'all' },
          })
        ).json(),
      );
      expect(list.items.some((i) => i.type === 'income')).toBe(false);
      expect(list.summary.monthlyIncomeCents).toBe(0);
    }
    const lauraToken = await createToken(h, w.laura, ['read']);
    const viaToken = await call(h.server, 'GET', `/api/recurring/${r.recurring.id}`, {
      token: lauraToken.token,
    });
    expect(viaToken.statusCode).toBe(404);
    const tokenList = listRecurringResponseSchema.parse(
      (await call(h.server, 'GET', '/api/recurring', { token: lauraToken.token })).json(),
    );
    expect(tokenList.items.map((i) => i.id)).not.toContain(r.recurring.id);
    expect(tokenList.summary.monthlyIncomeCents).toBe(0);
    // Casal: monthlyIncomeCents sempre 0, mesmo para quem tem receita pessoal.
    const casa = listRecurringResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/recurring', {
          cookie: w.sandro.cookie,
          query: { context: 'household', householdId: w.casa },
        })
      ).json(),
    );
    expect(casa.summary.monthlyIncomeCents).toBe(0);

    const laura = await mcpClient(h.server, (await createToken(h, w.laura)).token);
    open.push(laura);
    const lauraList = await callTool(laura, 'list_recurring', { status: 'all' });
    expect(lauraList.text).not.toContain('Salário fixo');
    expect(lauraList.text).not.toContain('Receitas recorrentes');
    const lauraUpdate = await callTool(laura, 'update_recurring', {
      id: r.recurring.id,
      amount_cents: 1,
    });
    expect(lauraUpdate.isError).toBe(true);
    expect(lauraUpdate.text).toContain('não encontrado');

    const count = (userId: string) =>
      withScope(h.app.db, userId, async (tx) => {
        const res = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from recurring_expenses where id = ${r.recurring.id}`,
        );
        return res.rows[0]?.n;
      });
    expect(await count(w.sandro.id)).toBe(1);
    expect(await count(w.laura.id)).toBe(0);
    expect(await count(w.bruno.id)).toBe(0);
  });

  it('MCP: add_recurring type income no pessoal; casal recusado; list mostra o tipo e o total', async () => {
    const sandro = await mcpClient(h.server, (await createToken(h, w.sandro)).token);
    open.push(sandro);
    const added = await callTool(sandro, 'add_recurring', {
      type: 'income',
      description: 'Salário fixo',
      amount_cents: 600_000,
      category: 'salary',
      day_of_month: 5,
      bank: 'itau',
    });
    expect(added.isError, added.text).toBe(false);
    expect(added.text).toContain('Recorrente criado: Receita · R$ 6.000,00 · Salário fixo');
    expect((added.data.recurring as RecurringDto).type).toBe('income');
    const household = await callTool(sandro, 'add_recurring', {
      type: 'income',
      description: 'Aluguel recebido',
      amount_cents: 150_000,
      category: 'salary',
      day_of_month: 10,
      context: 'household',
    });
    expect(household.isError).toBe(true);
    expect(household.text).toContain('No casal, recorrente é só despesa');
    const listed = await callTool(sandro, 'list_recurring', { context: 'personal' });
    expect(listed.text).toContain('• Receita · R$ 6.000,00 · Salário fixo');
    expect(listed.text).toContain('Receitas recorrentes por mês (só pessoais): R$ 6.000,00.');
    const { rows } = await h.owner.pool.query<{ n: number }>(
      "select count(*)::int as n from recurring_expenses where type = 'income' and household_id is not null",
    );
    expect(rows[0]?.n).toBe(0);
  });
});
