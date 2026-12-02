/**
 * "Status financeiro" (ADR 0028) contra o Postgres real (papel da API sem BYPASSRLS, RLS
 * forçado): o exemplo do design montado pela API (ponto de partida, parcelas, salário com data
 * futura, recorrentes gerados e não gerados), meses depois do próximo fora, despesas do casal fora,
 * isolamento (Laura não vê nada do Sandro; Bruno nada da Ana), RLS da tabela nova, token
 * `read` lê mas não altera o ponto de partida, excluir conta apaga o ponto de partida, e a
 * tool MCP `get_balance_status` com o mesmo caso de uso. Revisão de 2026-11-29: o próximo mês
 * (números reais do usuário, virada de ano, isolamento do próximo mês via HTTP e MCP).
 */
import type { Client } from '@modelcontextprotocol/client';
import {
  balanceStatusSchema,
  startingBalanceResponseSchema,
  type BalanceStatusDto,
} from '@repo/shared';
import { randomUUIDv7 } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Clock } from '../../src/application/ports/system.js';
import { startingBalances } from '../../src/infra/db/schema/index.js';
import { withScope } from '../../src/infra/db/scope.js';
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

let now = new Date('2026-12-03T12:00:00-03:00');
const clock: Clock = { now: () => now };
const at = (iso: string, time = '12:00'): void => {
  now = new Date(`${iso}T${time}:00-03:00`);
};

const h = createHarness({}, { clock });
let w: World;
const open: Client[] = [];

beforeEach(async () => {
  at('2026-12-03');
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of open.splice(0)) await c.close();
});
afterAll(() => h.close());

async function ok(res: { statusCode: number; body: string }, status = 200): Promise<void> {
  expect([res.statusCode, res.statusCode === status ? '' : res.body]).toEqual([status, '']);
  await Promise.resolve();
}

async function status(person: Person, token?: string): Promise<BalanceStatusDto> {
  const res = await call(h.server, 'GET', '/api/dashboard/balance-status', {
    ...(token ? { token } : { cookie: person.cookie }),
  });
  await ok(res);
  return balanceStatusSchema.parse(res.json());
}

async function lancar(person: Person, cents: number, occurredOn: string, extra = {}) {
  const income = cents > 0;
  const res = await call(h.server, 'POST', '/api/transactions', {
    cookie: person.cookie,
    body: {
      context: 'personal',
      type: income ? 'income' : 'expense',
      amountCents: Math.abs(cents),
      categoryId: await categoryId(h, { ownerId: person.id }, income ? 'salary' : 'other'),
      occurredOn,
      description: income ? 'Receita' : 'Gasto',
      bank: 'nubank',
      ...extra,
    },
  });
  await ok(res, 201);
}

async function recorrente(
  person: Person,
  description: string,
  cents: number,
  day: number,
  startsOn?: string,
  type: 'expense' | 'income' = 'expense',
) {
  const res = await call(h.server, 'POST', '/api/recurring', {
    cookie: person.cookie,
    body: {
      context: 'personal',
      type,
      description,
      amountCents: cents,
      categoryId: await categoryId(
        h,
        { ownerId: person.id },
        type === 'income' ? 'salary' : 'subscriptions',
      ),
      bank: 'nubank',
      dayOfMonth: day,
      ...(startsOn ? { startsOn } : {}),
    },
  });
  await ok(res, 201);
}

const setStart = (person: Person, date: string, amountCents: number, token?: string) =>
  call(h.server, 'PUT', '/api/me/starting-balance', {
    ...(token ? { token } : { cookie: person.cookie }),
    body: { date, amountCents },
  });

/** O exemplo do design para a Ana (sem dados do seed); hoje termina em 08/12/2026. */
async function designExampleForAna(): Promise<void> {
  const ana = w.ana;
  await ok(await setStart(ana, '2026-10-31', 185_000));
  await lancar(ana, 1_200_000, '2026-11-05');
  await lancar(ana, -2_024_553, '2026-11-20');
  // Em 03/12: Spotify (dia 3) sai na criação; os demais ficam para as datas deles.
  await recorrente(ana, 'Spotify', 2_190, 3);
  await recorrente(ana, 'Aluguel', 240_000, 10);
  await recorrente(ana, 'Academia', 12_990, 10);
  await recorrente(ana, 'Netflix', 5_590, 12);
  await recorrente(ana, 'Plano de celular', 6_499, 20);
  await recorrente(ana, 'Seguro do carro', 31_240, 28);
  await recorrente(ana, 'Curso de inglês', 38_900, 31);
  at('2026-12-08');
  for (const [day, cents] of [
    [1, -28_740],
    [2, -21_000],
    [4, -6_280],
    [5, -4_890],
    [5, 18_000],
    [6, -3_120],
    [7, -2_760],
    [8, -15_890],
    [8, -4_590],
  ] as const) {
    await lancar(ana, cents, `2026-12-${String(day).padStart(2, '0')}`);
  }
  await lancar(ana, 1_200_000, '2026-12-15');
  // Parcelados: a parcela de dezembro igual à do design; as de janeiro/fevereiro não entram.
  await lancar(ana, -93_900, '2026-12-10', { installments: 3 });
  await lancar(ana, -86_970, '2026-12-14', { installments: 3 });
  await lancar(ana, -26_660, '2026-12-22', { installments: 2 });
  // Casal Apê (Ana + Bruno): despesa paga pela Ana — nunca entra (nem a metade).
  const res = await call(h.server, 'POST', '/api/transactions', {
    cookie: ana.cookie,
    body: {
      context: 'household',
      householdId: w.ape,
      type: 'expense',
      amountCents: 77_777,
      categoryId: await categoryId(h, { householdId: w.ape }, 'groceries'),
      occurredOn: '2026-12-06',
      description: 'Mercado do casal',
      paidByUserId: ana.id,
    },
  });
  await ok(res, 201);
}

describe('exemplo do design pela API', () => {
  it('números do PDF; casal e meses depois do próximo fora', async () => {
    await designExampleForAna();
    const s = await status(w.ana);
    expect(s).toMatchObject({ today: '2026-12-08', month: '2026-12', empty: false });
    expect(s.startingPoint).toMatchObject({ date: '2026-10-31', amountCents: 185_000 });
    expect(s.current).toMatchObject({
      carryInCents: -639_553,
      carryInSource: 'previous_month',
      todayBalanceCents: -711_013,
      closingCents: 80_148,
      hasIncome: true,
      lowest: { date: '2026-12-14', balanceCents: -1_029_883 },
      recoversOn: '2026-12-15',
      happened: {
        period: { from: '2026-12-01', to: '2026-12-08' },
        incomeCents: 18_000,
        incomeCount: 1,
        expenseCents: 89_460,
        expenseCount: 9,
        recurringExpenseCount: 1,
      },
      upcoming: {
        period: { from: '2026-12-09', to: '2026-12-31' },
        incomeCents: 1_200_000,
        expenseCents: 73_620 + 335_219,
        futureIncome: { totalCents: 1_200_000, count: 1 },
        futureExpenses: { totalCents: 73_620, count: 3 },
        recurring: { totalCents: 335_219, count: 6 },
      },
      launchedExpenseCents: 89_460 + 73_620,
      income: { totalCents: 1_218_000, count: 2 },
      expenses: { totalCents: 89_460 + 73_620, count: 12 },
    });
    expect(s.current?.income.items.map((t) => t.occurredOn)).toEqual(['2026-12-05', '2026-12-15']);
    expect(s.current?.upcoming.futureExpenses.items.map((t) => t.occurredOn)).toEqual([
      '2026-12-10',
      '2026-12-14',
      '2026-12-22',
    ]);
    expect(s.current?.upcoming.recurring.items.map((i) => i.chargeOn)).toEqual([
      '2026-12-10',
      '2026-12-10',
      '2026-12-12',
      '2026-12-20',
      '2026-12-28',
      '2026-12-31',
    ]);
    // Janeiro (próximo): parcelas 2/3, 2/3 e 2/2 (73.620) + os 7 recorrentes (337.409);
    // as parcelas de fevereiro não entram.
    expect(s.months.map((m) => [m.month, m.carryInCents, m.closingCents, m.status])).toEqual([
      ['2026-11', 185_000, -639_553, 'past'],
      ['2026-12', -639_553, 80_148, 'current'],
      ['2027-01', 80_148, 80_148 - 73_620 - 337_409, 'next'],
    ]);
    expect(s.next).toMatchObject({
      month: '2027-01',
      incomeCents: 0,
      hasIncome: false,
      expenses: { totalCents: 73_620, count: 3 },
      recurring: { totalCents: 337_409, count: 7 },
    });
    expect(s.daily).toHaveLength(31);
    expect(s.daily[7]).toEqual({ date: '2026-12-08', balanceCents: -711_013, kind: 'real' });
    expect(s.daily[8]?.kind).toBe('projected');
    expect(s.daily.at(-1)?.balanceCents).toBe(80_148);
  });

  it('isolamento: Bruno (mesmo casal da Ana) não vê nada dela; tool MCP igual à rota', async () => {
    await designExampleForAna();
    const bruno = await status(w.bruno);
    expect(bruno).toMatchObject({ empty: true, current: null, months: [], daily: [] });

    const { token } = await createToken(h, w.ana, ['read']);
    const viaToken = await status(w.ana, token);
    expect(viaToken).toEqual(await status(w.ana));

    const client = await mcpClient(h.server, token);
    open.push(client);
    const r = await callTool(client, 'get_balance_status', {});
    expect(r.isError).toBe(false);
    expect(r.text).toContain('Hoje (08/12): −R$ 7.110,13');
    expect(r.text).toContain('Previsto para o fim do mês: R$ 801,48');
    expect(r.text).toContain(
      'Ponto mais baixo do mês: −R$ 10.298,83 em 14/12; volta ao positivo em 15/12',
    );
    expect((r.data as { status: BalanceStatusDto }).status).toEqual(viaToken);

    const { token: brunoToken } = await createToken(h, w.bruno, ['read']);
    const brunoClient = await mcpClient(h.server, brunoToken);
    open.push(brunoClient);
    const rb = await callTool(brunoClient, 'get_balance_status', {});
    expect(rb.text).toContain('ainda não há lançamentos pessoais');
  });
});

describe('dados do seed (Sandro e Laura)', () => {
  /** Totais por mês dos pessoais, direto no banco (dono, sem RLS), até `until`. */
  async function sqlMonths(ownerId: string, until: string, from = '0001-01-01') {
    const { rows } = await h.owner.pool.query<{ m: string; inc: string; exp: string }>(
      `select to_char(occurred_on, 'YYYY-MM') m,
              coalesce(sum(amount_cents) filter (where type = 'income'), 0) inc,
              coalesce(sum(amount_cents) filter (where type = 'expense'), 0) exp
         from transactions where owner_id = $1 and occurred_on between $3 and $2
         group by 1 order by 1`,
      [ownerId, until, from],
    );
    return rows.map((r) => [r.m, Number(r.inc), Number(r.exp)]);
  }

  it('cada um vê só os próprios pessoais; despesas do casal nunca entram', async () => {
    at('2026-11-24');
    for (const p of [w.sandro, w.laura]) {
      const s = await status(p);
      const rows = s.months
        .filter((m) => m.status !== 'next')
        .map((m) => [m.month, m.incomeCents, m.expenseCents]);
      // Sem recorrente pessoal a cair em novembro no seed: o corrente = lançados no mês.
      expect(s.current?.upcoming.recurring.count).toBe(0);
      const expected = (await sqlMonths(p.id, '2026-11-30')).filter(
        ([m]) => String(m) >= String(s.months[0]?.month),
      );
      expect(rows.filter(([, i, e]) => Number(i) + Number(e) > 0)).toEqual(expected);
      let carry = 0;
      for (const m of s.months) {
        expect(m.carryInCents).toBe(carry);
        carry = m.closingCents;
      }
      // Próximo mês (dezembro): lançados no mês direto no banco + recorrentes pessoais.
      const [dec] = await sqlMonths(p.id, '2026-12-31', '2026-12-01');
      expect(s.next?.month).toBe('2026-12');
      expect(s.next?.income.totalCents).toBe(Number(dec?.[1] ?? 0));
      expect(s.next?.expenses.totalCents).toBe(Number(dec?.[2] ?? 0));
      expect(s.next?.expenseCents).toBe(
        (s.next?.expenses.totalCents ?? 0) + (s.next?.recurring.totalCents ?? 0),
      );
      expect(s.next?.carryInCents).toBe(s.current?.closingCents);
    }
    const sandro = await status(w.sandro);
    const laura = await status(w.laura);
    expect(sandro.months).not.toEqual(laura.months);
  });

  it('nova despesa do casal não muda o status de ninguém', async () => {
    at('2026-11-24');
    const before = [await status(w.sandro), await status(w.laura)];
    const res = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        type: 'expense',
        amountCents: 50_001,
        categoryId: await categoryId(h, { householdId: w.casa }, 'groceries'),
        occurredOn: '2026-11-20',
        description: 'Casal',
        paidByUserId: w.sandro.id,
      },
    });
    await ok(res, 201);
    expect([await status(w.sandro), await status(w.laura)]).toEqual(before);
  });
});

describe('ponto de partida (rotas)', () => {
  it('GET/PUT/DELETE pela sessão; data futura → 422; token read lê mas não altera', async () => {
    const empty = await call(h.server, 'GET', '/api/me/starting-balance', { cookie: w.ana.cookie });
    await ok(empty);
    expect(startingBalanceResponseSchema.parse(empty.json()).startingBalance).toBeNull();

    const put = await setStart(w.ana, '2026-11-30', -639_553);
    await ok(put);
    expect(startingBalanceResponseSchema.parse(put.json()).startingBalance).toMatchObject({
      date: '2026-11-30',
      amountCents: -639_553,
    });
    await ok(await setStart(w.ana, '2026-12-01', 10_000)); // substitui (no máximo um)
    const { rows } = await h.owner.pool.query(
      'select * from starting_balances where owner_id = $1',
      [w.ana.id],
    );
    expect(rows).toHaveLength(1);

    expect((await setStart(w.ana, '2026-12-04', 1)).statusCode).toBe(422);
    expect((await setStart(w.ana, '2026-12-01', 10_000_000_001)).statusCode).toBe(400);

    const { token } = await createToken(h, w.ana, ['read', 'write']);
    const viaToken = await call(h.server, 'GET', '/api/me/starting-balance', { token });
    await ok(viaToken);
    expect((await setStart(w.ana, '2026-12-01', 1, token)).statusCode).toBe(403);
    const del = await call(h.server, 'DELETE', '/api/me/starting-balance', { token });
    expect(del.statusCode).toBe(403);

    const s = await status(w.ana);
    expect(s.current).toMatchObject({ carryInCents: 10_000, carryInSource: 'starting_point' });
    expect(s.daily[0]?.date).toBe('2026-12-01');

    await ok(
      await call(h.server, 'DELETE', '/api/me/starting-balance', { cookie: w.ana.cookie }),
      204,
    );
    await ok(
      await call(h.server, 'DELETE', '/api/me/starting-balance', { cookie: w.ana.cookie }),
      204,
    );
    expect((await status(w.ana)).empty).toBe(true);
  });

  it('sem sessão → 401; Origin de fora → 403', async () => {
    expect((await call(h.server, 'GET', '/api/dashboard/balance-status')).statusCode).toBe(401);
    expect((await call(h.server, 'GET', '/api/me/starting-balance')).statusCode).toBe(401);
    const res = await call(h.server, 'PUT', '/api/me/starting-balance', {
      cookie: w.ana.cookie,
      origin: 'https://malicioso.example',
      body: { date: '2026-11-30', amountCents: 1 },
    });
    expect(res.statusCode).toBe(403);
  });

  it('o ponto de partida de um não aparece para o outro', async () => {
    await ok(await setStart(w.sandro, '2026-11-30', 123_456));
    const res = await call(h.server, 'GET', '/api/me/starting-balance', { cookie: w.laura.cookie });
    expect(startingBalanceResponseSchema.parse(res.json()).startingBalance).toBeNull();
    expect((await status(w.laura)).startingPoint).toBeNull();
  });

  it('excluir conta apaga o ponto de partida', async () => {
    await ok(await setStart(w.ana, '2026-11-30', 5_000));
    // Ana sai do casal Apê (saldo zerado, sem despesas) antes de excluir a conta.
    await ok(
      await call(h.server, 'POST', `/api/households/${w.ape}/leave`, {
        cookie: w.ana.cookie,
        body: {},
      }),
      200,
    );
    const res = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.ana.cookie,
      body: { confirmEmail: 'ana@exemplo.com' },
    });
    await ok(res, 204);
    const { rows } = await h.owner.pool.query(
      'select 1 from starting_balances where owner_id = $1',
      [w.ana.id],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('RLS em starting_balances (papel da API)', () => {
  it('outro usuário não lê, não altera e não cria em nome alheio; sem app.user_id nada', async () => {
    await ok(await setStart(w.sandro, '2026-11-30', 1_000));
    const asLaura = await withScope(h.app.db, w.laura.id, (tx) =>
      tx.select().from(startingBalances),
    );
    expect(asLaura).toHaveLength(0);
    const updated = await withScope(h.app.db, w.laura.id, (tx) =>
      tx.update(startingBalances).set({ amountCents: 9 }).returning(),
    );
    expect(updated).toHaveLength(0);
    await expect(
      withScope(h.app.db, w.laura.id, (tx) =>
        tx.insert(startingBalances).values({
          id: randomUUIDv7(),
          ownerId: w.sandro.id,
          balanceOn: '2026-11-01',
          amountCents: 1,
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    const raw = await h.app.pool.query('select * from starting_balances');
    expect(raw.rows).toHaveLength(0);
    const asSandro = await withScope(h.app.db, w.sandro.id, (tx) =>
      tx.select().from(startingBalances),
    );
    expect(asSandro.map((r) => r.amountCents)).toEqual([1_000]);
  });
});

describe('ponto de partida pelo MCP (mesmos casos de uso, scope do token)', () => {
  const rowsOf = async (ownerId: string) =>
    (
      await h.owner.pool.query<{ balance_on: string; amount_cents: string }>(
        `select balance_on::text, amount_cents from starting_balances where owner_id = $1`,
        [ownerId],
      )
    ).rows.map((r) => [r.balance_on, Number(r.amount_cents)]);

  async function asUser(person: Person, scopes: ('read' | 'write')[]) {
    const { token } = await createToken(h, person, scopes);
    const client = await mcpClient(h.server, token);
    open.push(client);
    return client;
  }

  it('write: define (devendo), vê, substitui e remove; status usa o ponto', async () => {
    const ana = await asUser(w.ana, ['read', 'write']);
    const set = await callTool(ana, 'set_starting_balance', {
      date: '2026-11-30',
      amount_cents: 50_000,
      situation: 'owed',
    });
    expect([set.isError, set.text]).toEqual([
      false,
      'Ponto de partida definido (fim de 30/11/2026: estava devendo R$ 500,00). Só pessoal; lançamentos com data até esse dia deixam de contar no saldo acumulado.',
    ]);
    expect(await rowsOf(w.ana.id)).toEqual([['2026-11-30', -50_000]]);
    expect((await status(w.ana)).current).toMatchObject({
      carryInCents: -50_000,
      carryInSource: 'starting_point',
    });
    const seen = await callTool(ana, 'get_starting_balance', {});
    expect(seen.text).toContain('fim de 30/11/2026: estava devendo R$ 500,00');

    const again = await callTool(ana, 'set_starting_balance', {
      date: '2026-12-01',
      amount_cents: 200_000,
      situation: 'had_money',
    });
    expect(again.text).toContain('Substituiu o anterior');
    expect(await rowsOf(w.ana.id)).toEqual([['2026-12-01', 200_000]]);

    const cleared = await callTool(ana, 'clear_starting_balance', {});
    expect(cleared.text).toContain('Ponto de partida removido');
    expect(await rowsOf(w.ana.id)).toEqual([]);
  });

  it('data futura → recusada; token read não escreve', async () => {
    const write = await asUser(w.ana, ['read', 'write']);
    const future = await callTool(write, 'set_starting_balance', {
      date: '2026-12-04',
      amount_cents: 1,
      situation: 'had_money',
    });
    expect(future.isError).toBe(true);
    expect(future.text).toContain('não pode ser uma data futura');
    await ok(await setStart(w.ana, '2026-11-30', 1_000));

    const read = await asUser(w.ana, ['read']);
    expect((await callTool(read, 'get_starting_balance', {})).isError).toBe(false);
    for (const [name, args] of [
      ['set_starting_balance', { date: '2026-11-01', amount_cents: 5, situation: 'owed' }],
      ['clear_starting_balance', {}],
    ] as const) {
      const r = await callTool(read, name, args);
      expect(r.isError).toBe(true);
      expect(r.text).toContain('só permissão de leitura');
    }
    expect(await rowsOf(w.ana.id)).toEqual([['2026-11-30', 1_000]]);
  });

  it('isolamento: Bruno (mesmo casal) não vê, não apaga nem altera o ponto da Ana', async () => {
    await ok(await setStart(w.ana, '2026-11-30', 7_777));
    const bruno = await asUser(w.bruno, ['read', 'write']);
    expect((await callTool(bruno, 'get_starting_balance', {})).text).toContain(
      'não tem ponto de partida',
    );
    expect((await callTool(bruno, 'clear_starting_balance', {})).text).toContain('nada mudou');
    await callTool(bruno, 'set_starting_balance', {
      date: '2026-11-15',
      amount_cents: 100,
      situation: 'had_money',
    });
    expect(await rowsOf(w.ana.id)).toEqual([['2026-11-30', 7_777]]);
    expect(await rowsOf(w.bruno.id)).toEqual([['2026-11-15', 100]]);
    expect((await status(w.ana)).startingPoint?.amountCents).toBe(7_777);
  });
});

describe('próximo mês pela API (números reais do usuário; revisão de 2026-11-29)', () => {
  /**
   * Ana com os números do Sandro: novembro fecha −R$ 6.395,53; dezembro tem receitas
   * R$ 12.999,84, gastos lançados R$ 3.398,30 e 8 recorrentes (R$ 3.574,50, todos a partir de
   * dezembro); janeiro tem gastos lançados R$ 2.894,09 e nenhuma receita.
   */
  async function userExampleForAna(): Promise<void> {
    const ana = w.ana;
    at('2026-11-29');
    await ok(await setStart(ana, '2026-10-31', 185_000));
    await lancar(ana, 1_200_000, '2026-11-05');
    await lancar(ana, -2_024_553, '2026-11-20');
    for (const [description, cents, day] of [
      ['Spotify', 2_190, 3],
      ['Aluguel', 240_000, 5],
      ['Academia', 12_990, 10],
      ['Netflix', 5_590, 12],
      ['Internet', 20_041, 15],
      ['Plano de celular', 6_499, 20],
      ['Seguro do carro', 31_240, 28],
      ['Curso de inglês', 38_900, 31],
    ] as const) {
      await recorrente(ana, description, cents, day, '2026-12-01');
    }
    await lancar(ana, 1_200_000, '2026-12-15');
    await lancar(ana, 99_984, '2026-12-10');
    // Parcelados (dez e jan com 73.620 cada; fevereiro em diante nunca entra).
    await lancar(ana, -219_100, '2026-12-10', { installments: 7 });
    await lancar(ana, -144_950, '2026-12-14', { installments: 5 });
    await lancar(ana, -26_660, '2026-12-22', { installments: 2 });
    await lancar(ana, -180_000, '2026-12-18');
    await lancar(ana, -86_210, '2026-12-20');
    await lancar(ana, -215_789, '2027-01-20');
    await lancar(ana, -50_000, '2027-02-10');
    await lancar(ana, 300_000, '2027-02-15');
    // Casal Apê: despesas pagas pela Ana em dezembro e janeiro — nunca entram (nem a metade).
    for (const occurredOn of ['2026-12-06', '2027-01-06']) {
      const res = await call(h.server, 'POST', '/api/transactions', {
        cookie: ana.cookie,
        body: {
          context: 'household',
          householdId: w.ape,
          type: 'expense',
          amountCents: 77_777,
          categoryId: await categoryId(h, { householdId: w.ape }, 'groceries'),
          occurredOn,
          description: 'Mercado do casal',
          paidByUserId: ana.id,
        },
      });
      await ok(res, 201);
    }
  }

  function expectBalanced(s: BalanceStatusDto): void {
    let carry: number | null = null;
    for (const m of s.months) {
      if (carry !== null) expect(m.carryInCents).toBe(carry);
      expect(m.carryInCents + m.incomeCents - m.expenseCents).toBe(m.closingCents);
      expect(m.monthResultCents).toBe(m.incomeCents - m.expenseCents);
      carry = m.closingCents;
    }
    const c = s.current;
    const n = s.next;
    if (!c || !n) throw new Error('current/next');
    expect(c.expenseCents).toBe(c.launchedExpenseCents + c.upcoming.recurring.totalCents);
    expect(c.expenses.totalCents).toBe(c.launchedExpenseCents);
    expect(c.income.totalCents).toBe(c.incomeCents);
    expect(n.launchedExpenseCents).toBe(n.expenses.totalCents);
    expect(n.carryInCents).toBe(c.closingCents);
    expect(c.monthResultCents).toBe(c.incomeCents - c.expenseCents);
    expect(n.monthResultCents).toBe(n.incomeCents - n.expenseCents);
    expect(n.expenseCents).toBe(n.expenses.totalCents + n.recurring.totalCents);
    expect(n.carryInCents + n.monthResultCents).toBe(n.closingCents);
  }

  it('hoje 29/11: dezembro +R$ 6.027,04 → fim −R$ 368,49; MCP com os mesmos números', async () => {
    await userExampleForAna();
    const s = await status(w.ana);
    expectBalanced(s);
    expect(s.current).toMatchObject({
      closingCents: -639_553,
      monthResultCents: -824_553,
      launchedExpenseCents: 2_024_553,
      income: { totalCents: 1_200_000, count: 1 },
      expenses: { totalCents: 2_024_553, count: 1 },
    });
    expect(s.months.map((m) => m.monthResultCents)).toEqual([-824_553, 602_704]);
    expect(s.current?.upcoming.recurring.count).toBe(0);
    expect(s.next).toMatchObject({
      month: '2026-12',
      period: { from: '2026-12-01', to: '2026-12-31' },
      carryInCents: -639_553,
      incomeCents: 1_299_984,
      expenseCents: 339_830 + 357_450,
      monthResultCents: 602_704,
      closingCents: -36_849,
      hasIncome: true,
      income: { totalCents: 1_299_984, count: 2 },
      expenses: { totalCents: 339_830, count: 5 },
      recurring: { totalCents: 357_450, count: 8 },
    });
    expect(s.next?.income.items.map((t) => t.occurredOn)).toEqual(['2026-12-10', '2026-12-15']);
    expect(s.next?.recurring.items.map((i) => i.chargeOn)).toEqual([
      '2026-12-03',
      '2026-12-05',
      '2026-12-10',
      '2026-12-12',
      '2026-12-15',
      '2026-12-20',
      '2026-12-28',
      '2026-12-31',
    ]);
    expect(s.months.map((m) => [m.month, m.status])).toEqual([
      ['2026-11', 'current'],
      ['2026-12', 'next'],
    ]);
    expect(s.daily).toHaveLength(30);

    const { token } = await createToken(h, w.ana, ['read']);
    const client = await mcpClient(h.server, token);
    open.push(client);
    const r = await callTool(client, 'get_balance_status', {});
    expect(r.isError).toBe(false);
    expect(r.text).toContain('Próximo mês — dezembro/2026 (tudo previsto; só pessoal):');
    expect(r.text).toContain('- Veio de novembro (fim previsto): −R$ 6.395,53');
    expect(r.text).toContain('- Receitas já lançadas: R$ 12.999,84 (2)');
    expect(r.text).toContain('- Gastos já lançados (parcelas e outros): R$ 3.398,30 (5)');
    expect(r.text).toContain('- Recorrentes do mês: R$ 3.574,50 (8)');
    expect(r.text).toContain(
      '- Resultado de dezembro (receitas − gastos − recorrentes): +R$ 6.027,04',
    );
    expect(r.text).toContain('- Previsto para o fim de dezembro: −R$ 368,49');
    expect((r.data as { status: BalanceStatusDto }).status).toEqual(s);
  });

  it('hoje 02/12 (virada de ano): janeiro −R$ 6.468,59 → fim −R$ 6.837,08, sem receita', async () => {
    await userExampleForAna();
    at('2026-12-02'); // antes da 1ª cobrança (dia 3): os recorrentes de dezembro ainda contam
    const s = await status(w.ana);
    expectBalanced(s);
    expect(s.current).toMatchObject({
      carryInCents: -639_553,
      closingCents: -36_849,
      monthResultCents: 602_704,
      launchedExpenseCents: 339_830,
      income: { totalCents: 1_299_984, count: 2 },
      expenses: { totalCents: 339_830, count: 5 },
      upcoming: { recurring: { totalCents: 357_450, count: 8 } },
    });
    expect(s.current?.income.items.map((t) => t.occurredOn)).toEqual(['2026-12-10', '2026-12-15']);
    expect(s.next).toMatchObject({
      month: '2027-01',
      carryInCents: -36_849,
      incomeCents: 0,
      hasIncome: false,
      expenses: { totalCents: 289_409, count: 4 },
      launchedExpenseCents: 289_409,
      recurring: { totalCents: 357_450, count: 8 },
      monthResultCents: -646_859,
      closingCents: -683_708,
    });
    expect(s.next?.recurring.items.at(-1)?.chargeOn).toBe('2027-01-31');
    expect(s.months.map((m) => [m.month, m.status, m.closingCents])).toEqual([
      ['2026-11', 'past', -639_553],
      ['2026-12', 'current', -36_849],
      ['2027-01', 'next', -683_708],
    ]);

    const { token } = await createToken(h, w.ana, ['read']);
    const client = await mcpClient(h.server, token);
    open.push(client);
    const r = await callTool(client, 'get_balance_status', {});
    expect(r.text).toContain(
      '- Resultado de janeiro (receitas − gastos − recorrentes): −R$ 6.468,59',
    );
    expect(r.text).toContain('- Previsto para o fim de janeiro: −R$ 6.837,08');
    expect(r.text).toContain('Atenção: nenhuma receita lançada em janeiro ainda');
  });

  it('isolamento: Bruno (mesmo casal) não vê o próximo mês da Ana; só o dele, sem o casal', async () => {
    await userExampleForAna();
    // Bruno só tem um gasto pessoal em dezembro (próximo mês) — o status dele não fica vazio.
    await lancar(w.bruno, -1_234, '2026-12-07');
    const bruno = await status(w.bruno);
    expectBalanced(bruno);
    expect(bruno.empty).toBe(false);
    expect(bruno.countedFrom).toBe('2026-12-07');
    expect(bruno.current).toMatchObject({ closingCents: 0, monthResultCents: 0 });
    expect(bruno.next).toMatchObject({
      incomeCents: 0,
      expenseCents: 1_234,
      closingCents: -1_234,
      recurring: { count: 0 },
      expenses: { count: 1 },
    });
    expect(bruno.next?.expenses.items.map((t) => t.amountCents)).toEqual([1_234]);

    const { token } = await createToken(h, w.bruno, ['read']);
    const client = await mcpClient(h.server, token);
    open.push(client);
    const r = await callTool(client, 'get_balance_status', {});
    expect((r.data as { status: BalanceStatusDto }).status).toEqual(bruno);
    expect(r.text).not.toContain('12.999,84');
    expect(r.text).not.toContain('3.574,50');

    // Laura e Sandro (seed, outro casal) também não veem nada da Ana no próximo mês.
    for (const p of [w.sandro, w.laura]) {
      const other = await status(p);
      expect(other.next?.income.items.some((t) => t.createdByUserId === w.ana.id)).toBe(false);
      expect(other.next?.expenses.items.some((t) => t.createdByUserId === w.ana.id)).toBe(false);
    }
  });
});

describe('receita recorrente prevista (revisão 2026-12-01)', () => {
  it('entra como receita no corrente e no próximo; Bruno (mesmo casal) não vê; MCP igual à rota', async () => {
    // Hoje 03/12/2026 (Ana, sem seed). Gasto já feito + salário fixo dia 15 + Netflix dia 20.
    await lancar(w.ana, -50_000, '2026-12-02');
    await recorrente(w.ana, 'Salário fixo', 600_000, 15, undefined, 'income');
    await recorrente(w.ana, 'Netflix', 5_590, 20);
    const s = await status(w.ana);
    const c = s.current;
    const n = s.next;
    if (!c || !n) throw new Error('current/next');
    expect(c.upcoming.recurringIncome).toMatchObject({ totalCents: 600_000, count: 1 });
    expect(c.upcoming.recurringIncome.items[0]).toMatchObject({
      description: 'Salário fixo',
      chargeOn: '2026-12-15',
      amountCents: 600_000,
      bank: 'nubank',
    });
    expect(c.upcoming.recurring).toMatchObject({ totalCents: 5_590, count: 1 });
    expect(c).toMatchObject({
      incomeCents: 600_000,
      launchedIncomeCents: 0,
      expenseCents: 55_590,
      launchedExpenseCents: 50_000,
      hasIncome: true,
      todayBalanceCents: -50_000,
      closingCents: 544_410,
      monthResultCents: 544_410,
    });
    expect(c.upcoming.incomeCents).toBe(600_000);
    expect(c.income.totalCents).toBe(0);
    expect(s.daily.find((p) => p.date === '2026-12-15')?.balanceCents).toBe(550_000);
    expect(n).toMatchObject({
      month: '2027-01',
      incomeCents: 600_000,
      launchedIncomeCents: 0,
      expenseCents: 5_590,
      hasIncome: true,
      monthResultCents: 594_410,
      closingCents: 544_410 + 594_410,
    });
    expect(n.recurringIncome.items[0]?.chargeOn).toBe('2027-01-15');
    expect(n.income.totalCents).toBe(0);

    // Bruno (mesmo casal da Ana) não vê nada; Laura/Sandro também não mudam.
    const bruno = await status(w.bruno);
    expect(bruno.empty).toBe(true);
    const sandroBefore = await status(w.sandro);
    expect(sandroBefore.current?.upcoming.recurringIncome.count).toBe(0);

    // Token e MCP: mesmos números, texto com a receita prevista.
    const { token } = await createToken(h, w.ana, ['read']);
    expect(await status(w.ana, token)).toEqual(s);
    const client = await mcpClient(h.server, token);
    open.push(client);
    const r = await callTool(client, 'get_balance_status', {});
    expect(r.isError).toBe(false);
    expect(r.text).toContain('receitas recorrentes ainda não lançadas R$ 6.000,00 (1)');
    expect(r.text).toContain('- Receitas recorrentes do mês: R$ 6.000,00 (1)');
    expect((r.data as { status: BalanceStatusDto }).status).toEqual(s);
    const { token: brunoToken } = await createToken(h, w.bruno, ['read']);
    const brunoClient = await mcpClient(h.server, brunoToken);
    open.push(brunoClient);
    const rb = await callTool(brunoClient, 'get_balance_status', {});
    expect(rb.text).not.toContain('Salário fixo');
    expect(rb.text).toContain('ainda não há lançamentos pessoais');
  });

  it('gerada no dia: deixa de ser prevista e vira receita lançada (sem contar 2×)', async () => {
    await recorrente(w.ana, 'Salário fixo', 600_000, 3, undefined, 'income');
    const s = await status(w.ana);
    expect(s.current?.upcoming.recurringIncome.count).toBe(0);
    expect(s.current?.launchedIncomeCents).toBe(600_000);
    expect(s.current?.incomeCents).toBe(600_000);
    expect(s.next?.recurringIncome.totalCents).toBe(600_000);
  });
});
