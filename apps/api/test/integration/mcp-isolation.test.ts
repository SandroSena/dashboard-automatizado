/**
 * Isolamento via MCP (ADR 0006/0021): as tools usam os mesmos casos de uso das rotas, com o
 * scope do token — dados pessoais de outra pessoa nunca aparecem; ex-membro perde o casal;
 * token pessoal `read` não escreve. Cliente MCP real do SDK, Postgres real (RLS ligado).
 */
import type { Client } from '@modelcontextprotocol/client';
import {
  dailyBreakdownSchema,
  listTransactionsResponseSchema,
  monthlySummarySchema,
} from '@repo/shared';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  createHarness,
  createToken,
  createWorld,
  type World,
} from '../support/harness.js';
import { callTool, connectClaude, mcpClient } from '../support/mcp.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;
const open: Client[] = [];

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of open.splice(0)) await c.close();
});
afterAll(() => h.close());

async function asUser(person: World['sandro'], scopes: ('read' | 'write')[] = ['read', 'write']) {
  const { token } = await createToken(h, person, scopes);
  const client = await mcpClient(h.server, token);
  open.push(client);
  return client;
}

async function personalIds(ownerId: string): Promise<string[]> {
  const { rows } = await h.owner.pool.query<{ id: string }>(
    'select id from transactions where owner_id = $1',
    [ownerId],
  );
  return rows.map((r) => r.id);
}

const countTransactions = async () =>
  Number(
    (await h.owner.pool.query<{ n: string }>('select count(*) n from transactions')).rows[0]?.n,
  );

type Items = { items: { id: string; context: string; householdId: string | null }[] };

describe('token pessoal no /mcp', () => {
  it('read: lista e resume, mas não lança/edita/exclui', async () => {
    const client = await asUser(w.sandro, ['read']);
    const before = await countTransactions();
    const add = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 4500,
      category: 'ifood',
      description: 'iFood',
      bank: 'nubank',
    });
    expect(add.isError).toBe(true);
    expect(add.text).toContain('só permissão de leitura');
    const [anyId] = await personalIds(w.sandro.id);
    const del = await callTool(client, 'delete_transaction', { id: anyId });
    expect(del.isError).toBe(true);
    expect(await countTransactions()).toBe(before);
    const list = await callTool(client, 'list_transactions', { month: '2026-11', limit: 5 });
    expect(list.isError).toBe(false);
    expect((list.data as Items).items).toHaveLength(5);
  });

  it('write: lança pessoal e do casal (paid_by por nome); aparece no painel dos dois', async () => {
    const client = await asUser(w.sandro);
    const personal = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 5000,
      category: 'uber',
      description: 'Uber MCP',
      bank: 'nubank',
    });
    expect(personal.text).toBe('Lançado: R$ 50,00 · Transporte · 24/11 · Pessoal · Nubank');
    const couple = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 12000,
      category: 'luz',
      description: 'Luz MCP',
      context: 'household',
      paid_by: 'Laura',
    });
    expect(couple.isError, couple.text).toBe(false);
    expect(couple.text).toBe(
      'Lançado: R$ 120,00 · Contas da casa · 24/11 · Casal (Casa) · pago por Laura',
    );
    const lauraView = listTransactionsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/transactions', {
          cookie: w.laura.cookie,
          query: { q: 'MCP' },
        })
      ).json(),
    );
    // Laura vê a despesa do casal, nunca o Uber pessoal do Sandro.
    expect(lauraView.items.map((t) => t.description)).toEqual(['Luz MCP']);
    expect(lauraView.items[0]).toMatchObject({ context: 'household', paidByUserId: w.laura.id });
  });

  it('parcelado em 10x pelo MCP gera 10 lançamentos vinculados', async () => {
    const client = await asUser(w.sandro);
    const r = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 300000,
      category: 'Compras',
      description: 'TV',
      bank: 'nubank',
      installments: 10,
      payment_method: 'credit',
    });
    expect(r.isError, r.text).toBe(false);
    expect(r.text).toContain('Lançado em 10x: 10 × R$ 300,00 (total R$ 3.000,00) · Compras');
    expect((r.data as { transaction_ids: string[] }).transaction_ids).toHaveLength(10);
  });
});

describe('isolamento via MCP', () => {
  it('tools de Sandro nunca retornam lançamentos pessoais da Laura', async () => {
    const client = await asUser(w.sandro);
    const lauraPersonal = new Set(await personalIds(w.laura.id));
    expect(lauraPersonal.size).toBeGreaterThan(0);

    for (const month of ['2026-10', '2026-11']) {
      const list = await callTool(client, 'list_transactions', { month, limit: 50 });
      const items = (list.data as Items).items;
      expect(items.length).toBeGreaterThan(0);
      expect(items.filter((t) => lauraPersonal.has(t.id))).toEqual([]);
      expect(items.every((t) => t.context === 'personal' || t.householdId === w.casa)).toBe(true);
    }
    const search = await callTool(client, 'search_transactions', { query: 'Pilates' });
    expect(search.text).toBe('Nada encontrado para "Pilates".');
    // iFood existe nos pessoais da Laura e no casal: Sandro só vê o do casal.
    const ifood = await callTool(client, 'search_transactions', { query: 'iFood', limit: 20 });
    const found = ifood.data as {
      result: { personal: { items: { id: string }[] }; households: { items: { id: string }[] }[] };
    };
    const ids = [
      ...found.result.personal.items,
      ...found.result.households.flatMap((g) => g.items),
    ].map((t) => t.id);
    expect(ids.filter((id) => lauraPersonal.has(id))).toEqual([]);
  });

  it('não altera nem exclui lançamento pessoal de outra pessoa (não encontrado)', async () => {
    const client = await asUser(w.sandro);
    const [lauraTx] = await personalIds(w.laura.id);
    const upd = await callTool(client, 'update_transaction', { id: lauraTx, amount_cents: 1 });
    expect(upd.isError).toBe(true);
    expect(upd.text).toContain('não encontrado');
    const del = await callTool(client, 'delete_transaction', { id: lauraTx });
    expect(del.isError).toBe(true);
    const { rows } = await h.owner.pool.query<{ amount_cents: string }>(
      'select amount_cents from transactions where id = $1',
      [lauraTx],
    );
    expect(rows[0]?.amount_cents).not.toBe('1');
  });

  it('resumo pessoal via MCP = o do painel de cada um (consolidado só do dono)', async () => {
    for (const person of [w.sandro, w.laura]) {
      const client = await asUser(person);
      const mcp = await callTool(client, 'get_summary', { month: '2026-11' });
      const viaMcp = monthlySummarySchema.parse((mcp.data as { summary: unknown }).summary);
      const viaHttp = monthlySummarySchema.parse(
        (
          await call(h.server, 'GET', '/api/dashboard/summary', {
            cookie: person.cookie,
            query: { month: '2026-11' },
          })
        ).json(),
      );
      expect(viaMcp).toEqual(viaHttp);
    }
    const sandro = await asUser(w.sandro);
    const laura = await asUser(w.laura);
    const a = (await callTool(sandro, 'get_summary', { month: '2026-11' })).data as {
      summary: { incomeCents: number };
    };
    const b = (await callTool(laura, 'get_summary', { month: '2026-11' })).data as {
      summary: { incomeCents: number };
    };
    expect(a.summary.incomeCents).not.toBe(b.summary.incomeCents);
  });

  it('estimativa do get_summary = a do GET /dashboard/daily de quem pergunta (pessoal e casal)', async () => {
    let compared = 0;
    for (const person of [w.sandro, w.laura]) {
      const client = await asUser(person);
      for (const args of [{ month: '2026-11' }, { month: '2026-11', context: 'household' }]) {
        const mcp = await callTool(client, 'get_summary', args);
        const estimate = (mcp.data as { estimate?: { expense_cents: number } }).estimate;
        const query: Record<string, string> =
          args.context === 'household'
            ? { context: 'household', householdId: w.casa, month: '2026-11' }
            : { month: '2026-11' };
        const http = dailyBreakdownSchema.parse(
          (
            await call(h.server, 'GET', '/api/dashboard/daily', { cookie: person.cookie, query })
          ).json(),
        );
        expect(estimate?.expense_cents).toBe(http.projection?.expenseCents);
        expect(mcp.text).toContain('Estimativa (não é total)');
        // Variação da média por dia (P4): a mesma do HTTP de quem pergunta.
        const change = (
          mcp.data as {
            average_change?: { month: string; change_ratio: number };
          }
        ).average_change;
        // Mês anterior = 1º mês de uso (Laura e casal no seed) → sem comparação.
        if (http.previousAverage) {
          expect(change).toMatchObject({
            month: http.previousAverage.month,
            change_ratio: http.previousAverage.changeRatio,
          });
          expect(mcp.text).toContain('Média por dia:');
        } else {
          expect(change).toBeUndefined();
          expect(mcp.text).not.toContain('Média por dia:');
        }
        compared += http.previousAverage ? 1 : 0;
      }
    }
    // Seed: só o pessoal do Sandro compara (começa em set); Laura e o casal começam em out (1º
    // mês de uso → não compara com mês possivelmente incompleto).
    expect(compared).toBe(1);
    // Mês fechado: sem estimativa.
    const oct = await callTool(await asUser(w.sandro), 'get_summary', { month: '2026-10' });
    expect(oct.text).not.toContain('Estimativa');
  });

  it('outro casal: Bruno não enxerga nem lança no casal "Casa"', async () => {
    const client = await asUser(w.bruno);
    const households = await callTool(client, 'list_households');
    expect(households.text).toContain('Casal "Apê"');
    expect(households.text).not.toContain('Casa"');
    const balance = await callTool(client, 'get_household_balance', { household: w.casa });
    expect(balance.isError).toBe(true);
    const add = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 100,
      category: 'Mercado',
      description: 'invasão',
      context: 'household',
      household: 'Casa',
    });
    expect(add.isError).toBe(true);
    const list = await callTool(client, 'list_transactions', { month: '2026-11', limit: 50 });
    expect((list.data as Items).items).toEqual([]);
  });

  it('ex-membro perde o casal no MCP (lista, saldo, busca)', async () => {
    await h.owner.pool.query(
      'update household_members set left_at = now() where household_id = $1 and user_id = $2',
      [w.casa, w.laura.id],
    );
    const client = await asUser(w.laura);
    const households = await callTool(client, 'list_households');
    expect(households.text).toContain('não participa de nenhum casal');
    const balance = await callTool(client, 'get_household_balance', {});
    expect(balance.isError).toBe(true);
    const list = await callTool(client, 'list_transactions', { month: '2026-11', limit: 50 });
    expect((list.data as Items).items.every((t) => t.context === 'personal')).toBe(true);
    const search = await callTool(client, 'search_transactions', { query: 'Hortifruti' });
    expect(search.text).toBe('Nada encontrado para "Hortifruti".');
  });

  it('saldo do casal pelo MCP no ponto de vista de quem pergunta', async () => {
    const sandro = await asUser(w.sandro);
    const laura = await asUser(w.laura);
    expect((await callTool(sandro, 'get_household_balance')).text).toBe(
      'Casal (Casa): Laura deve R$ 612,35 para você.',
    );
    expect((await callTool(laura, 'get_household_balance')).text).toBe(
      'Casal (Casa): Você deve R$ 612,35 para Sandro.',
    );
  });

  it('token OAuth de outro recurso (audiência) não entra no /mcp', async () => {
    const { tokens } = await connectClaude(h.server, w.sandro.cookie);
    await h.owner.pool.query(
      "update oauth_access_tokens set resources = '{https://outro.example/mcp}'",
    );
    const res = await h.server.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${tokens.access_token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.statusCode).toBe(401);
  });

  it('Origin de outro site no /mcp → 403', async () => {
    const { token } = await createToken(h, w.sandro);
    const res = await h.server.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${token}`,
        origin: 'https://evil.example',
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('transporte Streamable HTTP stateless', () => {
  it('clientes 2025 (initialize) e 2026-07-28 (server/discover) funcionam; GET/DELETE → 405', async () => {
    const { token } = await createToken(h, w.sandro);
    const modern = await mcpClient(h.server, token, 'auto');
    open.push(modern);
    expect(modern.getProtocolEra()).toBe('modern');
    expect((await modern.listTools()).tools).toHaveLength(19);
    const legacy = await mcpClient(h.server, token);
    open.push(legacy);
    expect(legacy.getProtocolEra()).toBe('legacy');
    const r = await callTool(legacy, 'list_categories', { kind: 'income' });
    expect(r.text).toContain('Salário');
    for (const method of ['GET', 'DELETE'] as const) {
      const res = await h.server.inject({
        method,
        url: '/mcp',
        headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' },
      });
      expect([method, res.statusCode]).toEqual([method, 405]);
    }
  });
});
