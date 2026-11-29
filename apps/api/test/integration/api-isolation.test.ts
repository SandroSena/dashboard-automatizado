/**
 * Matriz de isolamento das rotas (ADR 0006/0014): sem sessão → 401; casal de outra pessoa →
 * 404 (não revela existência); token revogado → 401; token read tentando escrever → 403.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  createHarness,
  createToken,
  createWorld,
  type World,
} from '../support/harness.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;
let readToken: string;
let revokedToken: string;

beforeAll(async () => {
  await h.reset();
  w = await createWorld(h);
  readToken = (await createToken(h, w.ana, ['read'])).token;
  const revoked = await createToken(h, w.ana, ['read', 'write']);
  revokedToken = revoked.token;
  await call(h.server, 'DELETE', `/api/tokens/${revoked.id}`, { cookie: w.ana.cookie });
});
afterAll(() => h.close());

const uuid = '01900000-0000-7000-8000-000000000000';
const casa = () => w.casa;
const hh = () => ({ context: 'household', householdId: casa() });

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const routes = (): [Method, string, Record<string, string>?, unknown?][] => [
  ['GET', '/api/me'],
  ['GET', '/api/transactions'],
  ['GET', `/api/transactions/${uuid}`],
  ['GET', '/api/search', { q: 'mercado' }],
  ['GET', '/api/categories'],
  ['GET', '/api/budgets'],
  ['GET', '/api/dashboard/summary'],
  ['GET', '/api/dashboard/spending-by-category'],
  ['GET', '/api/dashboard/spending-by-bank'],
  ['GET', '/api/dashboard/evolution'],
  ['GET', '/api/dashboard/cash-flow'],
  ['GET', '/api/dashboard/top-expenses'],
  ['GET', '/api/dashboard/budget-vs-actual'],
  ['GET', '/api/dashboard/consolidated'],
  ['GET', '/api/dashboard/upcoming-installments'],
  ['GET', '/api/dashboard/month-range'],
  ['GET', '/api/dashboard/daily'],
  ['GET', `/api/transactions/installments/${uuid}`],
  ['GET', '/api/dashboard/layout'],
  ['GET', '/api/tokens'],
  ['GET', `/api/households/${casa()}/members`],
  ['GET', `/api/households/${casa()}/balance`],
  ['GET', `/api/households/${casa()}/spending-by-member`],
  ['GET', `/api/households/${casa()}/settlements`],
  ['POST', '/api/transactions', undefined, {}],
  ['PATCH', `/api/transactions/${uuid}`, undefined, { amountCents: 1 }],
  ['DELETE', `/api/transactions/${uuid}`],
  ['POST', '/api/categories', undefined, {}],
  ['PUT', '/api/budgets', undefined, {}],
  ['POST', '/api/households', undefined, { name: 'x' }],
  ['POST', `/api/households/${casa()}/invites`, undefined, {}],
  ['POST', `/api/households/${casa()}/settlements`, undefined, {}],
  ['POST', `/api/households/${casa()}/leave`],
  ['POST', '/api/invites/accept', undefined, { token: 'x'.repeat(43) }],
  ['PATCH', '/api/me', undefined, { displayName: 'x' }],
  ['DELETE', '/api/me', undefined, { confirmEmail: 'x@x.com' }],
  ['GET', '/api/oauth/connections'],
  ['GET', `/api/oauth/requests/${'A'.repeat(24)}`],
  ['POST', `/api/oauth/requests/${'A'.repeat(24)}/decision`, undefined, { accept: true }],
  ['DELETE', `/api/oauth/connections/${uuid}`],
];

describe('sem sessão', () => {
  it('toda rota protegida responde 401 problem+json', async () => {
    for (const [method, url, query, body] of routes()) {
      const res = await call(h.server, method, url, { query: query ?? {}, body });
      expect([method, url, res.statusCode]).toEqual([method, url, 401]);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }
  });

  it('token revogado → 401 em todas', async () => {
    for (const [method, url, query, body] of routes()) {
      // Cada token inválido conta no limite por IP (testado em mcp-oauth.test.ts).
      await h.owner.pool.query("delete from rate_limits where key like 'bad-token:%'");
      const res = await call(h.server, method, url, {
        token: revokedToken,
        query: query ?? {},
        body,
      });
      expect([method, url, res.statusCode]).toEqual([method, url, 401]);
    }
  });

  it('token read em mutação → 403 (insufficient_scope ou session_required)', async () => {
    for (const [method, url, query, body] of routes().filter(([m]) => m !== 'GET')) {
      const res = await call(h.server, method, url, { token: readToken, query: query ?? {}, body });
      expect([method, url, res.statusCode]).toEqual([method, url, 403]);
    }
  });
});

describe('outro casal (Ana, membro do Apê)', () => {
  it('rotas do casal "Casa" → 404, por sessão e por token', async () => {
    const reads: [string, Record<string, string>][] = [
      [`/api/households/${casa()}/members`, {}],
      [`/api/households/${casa()}/balance`, {}],
      [`/api/households/${casa()}/spending-by-member`, {}],
      [`/api/households/${casa()}/settlements`, {}],
      ['/api/dashboard/summary', hh()],
      ['/api/dashboard/spending-by-category', hh()],
      ['/api/dashboard/evolution', hh()],
      ['/api/dashboard/cash-flow', hh()],
      ['/api/dashboard/top-expenses', hh()],
      ['/api/dashboard/budget-vs-actual', hh()],
      ['/api/dashboard/upcoming-installments', hh()],
      ['/api/dashboard/month-range', hh()],
      ['/api/dashboard/daily', hh()],
      ['/api/dashboard/daily', { ...hh(), month: '2026-10' }],
      ['/api/dashboard/summary', { ...hh(), month: '2026-12' }],
      ['/api/dashboard/layout', hh()],
      ['/api/categories', hh()],
      ['/api/budgets', hh()],
      ['/api/transactions', hh()],
    ];
    for (const [url, query] of reads) {
      const bySession = await call(h.server, 'GET', url, { cookie: w.ana.cookie, query });
      expect([url, bySession.statusCode]).toEqual([url, 404]);
      const byToken = await call(h.server, 'GET', url, { token: readToken, query });
      expect([url, byToken.statusCode]).toEqual([url, 404]);
    }
    for (const url of [`/api/households/${casa()}/invites`, `/api/households/${casa()}/leave`]) {
      const res = await call(h.server, 'POST', url, { cookie: w.ana.cookie, body: {} });
      expect([url, res.statusCode]).toEqual([url, 404]);
    }
    const settle = await call(h.server, 'POST', `/api/households/${casa()}/settlements`, {
      cookie: w.ana.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 1,
        settledOn: '2026-11-24',
      },
    });
    expect(settle.statusCode).toBe(404);
  });

  it('lançamentos/categorias de Sandro por id → 404 para Ana', async () => {
    const { rows } = await h.owner.pool.query<{ id: string; category_id: string }>(
      'select id, category_id from transactions where owner_id = $1 limit 1',
      [w.sandro.id],
    );
    const t = rows[0];
    if (!t) throw new Error('sem dados');
    for (const [method, url, body] of [
      ['GET', `/api/transactions/${t.id}`, undefined],
      ['PATCH', `/api/transactions/${t.id}`, { amountCents: 1 }],
      ['DELETE', `/api/transactions/${t.id}`, undefined],
      ['PATCH', `/api/categories/${t.category_id}`, { name: 'Hack' }],
      ['POST', `/api/categories/${t.category_id}/archive`, undefined],
      ['DELETE', `/api/categories/${t.category_id}`, undefined],
    ] as const) {
      const res = await call(h.server, method, url, { cookie: w.ana.cookie, body });
      expect([method, url, res.statusCode]).toEqual([method, url, 404]);
    }
    const { rows: still } = await h.owner.pool.query<{ amount_cents: string }>(
      'select amount_cents from transactions where id = $1',
      [t.id],
    );
    expect(still[0]?.amount_cents).not.toBe('1');
  });
});
