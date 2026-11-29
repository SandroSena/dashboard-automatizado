/** Tokens pessoais (ADR 0005): `Authorization: Bearer fin_pat_…` resolve o mesmo AccessScope. */
import {
  createTransactionResponseSchema,
  listTokensResponseSchema,
  listTransactionsResponseSchema,
  meResponseSchema,
} from '@repo/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { withScope } from '../../src/infra/db/scope.js';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createToken,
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

describe('gestão de tokens', () => {
  it('criar (segredo uma vez, só hash guardado), listar e revogar', async () => {
    const res = await call(h.server, 'POST', '/api/tokens', {
      cookie: w.sandro.cookie,
      body: { name: 'Claude Code', scopes: ['read'], expiresInDays: 30 },
    });
    expect(res.statusCode).toBe(201);
    const created = res.json<{ id: string; token: string; prefix: string; scopes: string[] }>();
    expect(created.token).toMatch(/^fin_pat_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
    expect(created.token.startsWith(`${created.prefix}_`)).toBe(true);
    const { rows } = await h.owner.pool.query<{ token_hash: string }>(
      'select token_hash from personal_access_tokens where id = $1',
      [created.id],
    );
    expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(created.token).not.toContain(rows[0]?.token_hash ?? '-');

    const list = listTokensResponseSchema.parse(
      (await call(h.server, 'GET', '/api/tokens', { cookie: w.sandro.cookie })).json(),
    );
    expect(list.items).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(created.token);
    expect(list.items[0]).toMatchObject({ scopes: ['read'], lastUsedAt: null, revokedAt: null });

    // Uso atualiza last_used_at.
    expect((await call(h.server, 'GET', '/api/me', { token: created.token })).statusCode).toBe(200);
    const used = listTokensResponseSchema.parse(
      (await call(h.server, 'GET', '/api/tokens', { cookie: w.sandro.cookie })).json(),
    );
    expect(used.items[0]?.lastUsedAt).not.toBeNull();

    // Outro usuário não revoga nem lista.
    expect(
      (await call(h.server, 'DELETE', `/api/tokens/${created.id}`, { cookie: w.laura.cookie }))
        .statusCode,
    ).toBe(404);
    expect(
      listTokensResponseSchema.parse(
        (await call(h.server, 'GET', '/api/tokens', { cookie: w.laura.cookie })).json(),
      ).items,
    ).toEqual([]);
    expect(
      (await call(h.server, 'DELETE', `/api/tokens/${created.id}`, { cookie: w.sandro.cookie }))
        .statusCode,
    ).toBe(204);
    const revoked = await call(h.server, 'GET', '/api/me', { token: created.token });
    expect(revoked.statusCode).toBe(401);
    expect(revoked.json()).toMatchObject({ code: 'invalid_token' });
  });

  it('escopos precisam incluir read; gestão de token só com sessão', async () => {
    expect(
      (
        await call(h.server, 'POST', '/api/tokens', {
          cookie: w.sandro.cookie,
          body: { name: 'x', scopes: ['write'] },
        })
      ).statusCode,
    ).toBe(400);
    const t = await createToken(h, w.sandro);
    const viaToken = await call(h.server, 'POST', '/api/tokens', {
      token: t.token,
      body: { name: 'y', scopes: ['read'] },
    });
    expect(viaToken.statusCode).toBe(403);
    expect((await call(h.server, 'GET', '/api/tokens', { token: t.token })).statusCode).toBe(403);
    expect(
      (
        await call(h.server, 'DELETE', '/api/me', {
          token: t.token,
          body: { confirmEmail: 'sandro@exemplo.com' },
        })
      ).statusCode,
    ).toBe(403);
  });
});

describe('Authorization: Bearer nas rotas da API', () => {
  it('read: lê; não escreve (403 insufficient_scope)', async () => {
    const t = await createToken(h, w.sandro, ['read']);
    const me = meResponseSchema.parse(
      (await call(h.server, 'GET', '/api/me', { token: t.token })).json(),
    );
    expect(me.id).toBe(w.sandro.id);
    const write = await call(h.server, 'POST', '/api/transactions', {
      token: t.token,
      body: {
        context: 'personal',
        type: 'expense',
        amountCents: 4_500,
        categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'restaurants'),
        occurredOn: '2026-11-23',
        description: 'iFood',
        bank: 'nubank',
      },
    });
    expect(write.statusCode).toBe(403);
    expect(write.json()).toMatchObject({ code: 'insufficient_scope' });
  });

  it('write: lança sem Origin (não é cookie) e o cookie é ignorado quando há bearer', async () => {
    const t = await createToken(h, w.sandro, ['read', 'write']);
    const res = await call(h.server, 'POST', '/api/transactions', {
      token: t.token,
      // cookie de outra pessoa junto: nunca usado no caminho do token
      cookie: w.laura.cookie,
      body: {
        context: 'personal',
        type: 'expense',
        amountCents: 5_000,
        categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'transport'),
        occurredOn: '2026-11-24',
        description: 'Uber',
        bank: 'nubank',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(createTransactionResponseSchema.parse(res.json()).items[0]?.createdByUserId).toBe(
      w.sandro.id,
    );
  });

  it('token de A nunca vê dados pessoais de B nem casais alheios', async () => {
    const t = await createToken(h, w.ana, ['read']);
    const list = listTransactionsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/transactions', { token: t.token, query: { limit: 100 } })
      ).json(),
    );
    expect(list.items).toEqual([]);
    for (const url of [`/api/households/${w.casa}/balance`, `/api/households/${w.casa}/members`]) {
      expect((await call(h.server, 'GET', url, { token: t.token })).statusCode).toBe(404);
    }
    const summary = await call(h.server, 'GET', '/api/dashboard/summary', {
      token: t.token,
      query: { month: '2026-11' },
    });
    expect(summary.json()).toMatchObject({ expenseCents: 0, incomeCents: 0 });
  });

  it('token inválido, malformado, expirado ou de esquema errado → 401', async () => {
    const t = await createToken(h, w.sandro);
    const forged = `${t.token.slice(0, -4)}AAAA`;
    for (const token of [forged, 'fin_pat_xx', 'qualquer-coisa']) {
      expect((await call(h.server, 'GET', '/api/me', { token })).statusCode).toBe(401);
    }
    const basic = await h.server.inject({
      method: 'GET',
      url: '/api/me',
      headers: { authorization: 'Basic c2FuZHJvOnNlbmhh' },
    });
    expect(basic.statusCode).toBe(401);
    await h.owner.pool.query(
      "update personal_access_tokens set expires_at = '2026-01-01T00:00:00Z' where id = $1",
      [t.id],
    );
    expect((await call(h.server, 'GET', '/api/me', { token: t.token })).statusCode).toBe(401);
  });

  it('RLS: tokens de um usuário são invisíveis para outro (papel da API)', async () => {
    await createToken(h, w.sandro);
    const asLaura = await withScope(h.app.db, w.laura.id, (tx) =>
      tx.execute('select * from personal_access_tokens'),
    );
    expect(asLaura.rows).toHaveLength(0);
    const { rows } = await h.app.pool.query('select * from personal_access_tokens');
    expect(rows).toHaveLength(0);
  });
});
