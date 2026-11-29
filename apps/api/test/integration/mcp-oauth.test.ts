/**
 * OAuth do conector do Claude (ADR 0021) ponta a ponta contra o Postgres real: descoberta →
 * registro dinâmico → authorize com PKCE → consentimento pelo front → token → /mcp com o
 * cliente MCP real do SDK → refresh rotativo → revogação. Mais as recusas (PKCE, redirect URI,
 * escopo, expiração, outro usuário).
 */
import {
  listOAuthConnectionsResponseSchema,
  oauthRequestSchema,
  listTransactionsResponseSchema,
} from '@repo/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  createHarness,
  createToken,
  createWorld,
  type World,
} from '../support/harness.js';
import {
  MCP_URL,
  REDIRECT_URI,
  authorizeUrl,
  callTool,
  connectClaude,
  decide,
  mcpClient,
  pkce,
  registerClient,
  startAuthorization,
  tokenRequest,
} from '../support/mcp.js';
import { TEST_ORIGIN } from '../support/test-config.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

describe('descoberta (o que o Claude lê primeiro)', () => {
  it('/mcp sem token → 401 com WWW-Authenticate apontando o RFC 9728', async () => {
    const res = await h.server.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toBe(
      `Bearer error_description="Authentication required", resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="mcp:read mcp:write"`,
    );
  });

  it('protected resource (RFC 9728) e authorization server (RFC 8414)', async () => {
    for (const url of [
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-protected-resource',
    ]) {
      const prm = await h.server.inject({ method: 'GET', url });
      expect(prm.statusCode).toBe(200);
      expect(prm.json()).toMatchObject({
        resource: MCP_URL,
        authorization_servers: [`${TEST_ORIGIN}/api/auth`],
        scopes_supported: ['mcp:read', 'mcp:write'],
      });
    }
    for (const url of [
      '/.well-known/oauth-authorization-server/api/auth',
      '/.well-known/oauth-authorization-server',
    ]) {
      const as = await h.server.inject({ method: 'GET', url });
      expect(as.statusCode).toBe(200);
      expect(as.json()).toMatchObject({
        issuer: `${TEST_ORIGIN}/api/auth`,
        authorization_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/authorize`,
        token_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/token`,
        registration_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/register`,
        code_challenge_methods_supported: ['S256'],
      });
      const meta = as.json<{
        token_endpoint_auth_methods_supported: string[];
        scopes_supported: string[];
      }>();
      expect(meta.token_endpoint_auth_methods_supported).toContain('none');
      expect(meta.scopes_supported).toContain('offline_access');
    }
  });
});

describe('fluxo completo', () => {
  it('DCR → authorize (PKCE) → login → consentimento → token → /mcp → refresh → revogação', async () => {
    // 1. Registro dinâmico (público, sem segredo).
    const reg = await registerClient(h.server);
    expect(reg.statusCode).toBe(201);
    expect(reg.json.client_secret).toBeUndefined();
    const { challenge } = pkce();

    // 2. Authorize SEM sessão → nossa página de pendência → /autorizar?pedido=…
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId: reg.clientId, challenge }),
    );

    // 3. Sem sessão a tela não abre (o front manda para /entrar?redirect=…).
    expect(
      (await h.server.inject({ method: 'GET', url: `/api/oauth/requests/${id}` })).statusCode,
    ).toBe(401);

    // 4. Logado: dados da tela de consentimento.
    const details = await call(h.server, 'GET', `/api/oauth/requests/${id}`, {
      cookie: w.sandro.cookie,
    });
    expect(details.statusCode).toBe(200);
    const request = oauthRequestSchema.parse(details.json());
    expect(request).toMatchObject({
      client: { name: 'Claude' },
      redirect: { host: 'localhost:9999', kind: 'loopback' },
      user: { displayName: 'Sandro', email: 'sandro@exemplo.com' },
    });
    expect(request.scopes.map((s) => [s.scope, s.required])).toEqual([
      ['mcp:read', true],
      ['mcp:write', false],
      ['offline_access', true],
    ]);

    // 5. Aprovar → URL do callback com code + state + iss.
    const decision = await decide(h.server, w.sandro.cookie, id, { accept: true });
    expect(decision.statusCode).toBe(200);
    const redirect = new URL(decision.json<{ redirectUrl: string }>().redirectUrl);
    expect(`${redirect.origin}${redirect.pathname}`).toBe(REDIRECT_URI);
    expect(redirect.searchParams.get('state')).toBe('estado-123');
    expect(redirect.searchParams.get('iss')).toBe(`${TEST_ORIGIN}/api/auth`);
    const code = redirect.searchParams.get('code') ?? '';

    // Pedido é de uso único.
    expect((await decide(h.server, w.sandro.cookie, id, { accept: true })).statusCode).toBe(404);

    // 6. Código com verificador errado → invalid_grant (PKCE).
    const wrong = await tokenRequest(h.server, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: reg.clientId,
      code_verifier: pkce().verifier,
      resource: MCP_URL,
    });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json()).toMatchObject({ error: 'invalid_grant' });

    // 7. Reconexão com consentimento já dado (e sessão): o Better Auth devolve o código
    //    direto para o callback, sem passar pela tela. Troca correta em form-urlencoded.
    const fresh = pkce();
    const direct = await h.server.inject({
      method: 'GET',
      url: authorizeUrl({ clientId: reg.clientId, challenge: fresh.challenge }),
      headers: { cookie: w.sandro.cookie },
    });
    expect(direct.statusCode).toBe(302);
    const directUrl = new URL(String(direct.headers.location));
    expect(`${directUrl.origin}${directUrl.pathname}`).toBe(REDIRECT_URI);
    const code2 = directUrl.searchParams.get('code') ?? '';
    const tokenRes = await tokenRequest(h.server, {
      grant_type: 'authorization_code',
      code: code2,
      redirect_uri: REDIRECT_URI,
      client_id: reg.clientId,
      code_verifier: fresh.verifier,
      resource: MCP_URL,
    });
    expect(tokenRes.statusCode, tokenRes.body).toBe(200);
    const tokens = tokenRes.json<{
      access_token: string;
      refresh_token: string;
      expires_in: number;
    }>();
    expect(tokens.access_token).toMatch(/^fin_oat_/);
    expect(tokens.refresh_token).toMatch(/^fin_ort_/);
    expect(tokens.expires_in).toBeLessThanOrEqual(15 * 60);
    // Só hashes no banco.
    const stored = await h.owner.pool.query<{ token: string }>(
      'select token from oauth_access_tokens',
    );
    expect(stored.rows.every((r) => /^[0-9a-f]{64}$/.test(r.token))).toBe(true);
    expect(JSON.stringify(stored.rows)).not.toContain(tokens.access_token.slice(8));

    // 8. Cliente MCP real do SDK no /mcp com o access token.
    const client = await mcpClient(h.server, tokens.access_token);
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(15);
    const added = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 4500,
      category: 'ifood',
      description: 'iFood',
      bank: 'nubank',
      occurred_on: '2026-11-23',
    });
    expect(added.isError, added.text).toBe(false);
    expect(added.text).toBe(
      'Lançado: R$ 45,00 · Restaurantes e delivery · 23/11 · Pessoal · Nubank',
    );
    await client.close();
    // Aparece no painel (mesma API).
    const list = listTransactionsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/transactions', {
          cookie: w.sandro.cookie,
          query: { q: 'iFood', context: 'personal' },
        })
      ).json(),
    );
    expect(list.items.some((t) => t.amountCents === 4500 && t.occurredOn === '2026-11-23')).toBe(
      true,
    );

    // 9. Refresh rotativo: novo par; o refresh antigo deixa de valer (fora da janela de retentativa).
    const refreshed = await tokenRequest(h.server, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: reg.clientId,
      resource: MCP_URL,
    });
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    const next = refreshed.json<{ access_token: string; refresh_token: string }>();
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect(next.access_token).not.toBe(tokens.access_token);
    await h.owner.pool.query(
      "update oauth_refresh_tokens set rotated_at = now() - interval '1 hour', rotation_replay_expires_at = now() - interval '1 hour' where rotated_at is not null",
    );
    const replay = await tokenRequest(h.server, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: reg.clientId,
      resource: MCP_URL,
    });
    expect(replay.statusCode).toBe(400);
    expect(replay.json()).toMatchObject({ error: 'invalid_grant' });

    // 10. Conexões: aparece em Configurações; outro usuário não vê nem revoga.
    const conns = listOAuthConnectionsResponseSchema.parse(
      (await call(h.server, 'GET', '/api/oauth/connections', { cookie: w.sandro.cookie })).json(),
    );
    expect(conns.items).toHaveLength(1);
    expect(conns.items[0]).toMatchObject({
      clientName: 'Claude',
      redirectHost: 'localhost:9999',
      kind: 'loopback',
      scopes: ['read', 'write'],
    });
    const connId = conns.items[0]?.id ?? '';
    const lauraList = listOAuthConnectionsResponseSchema.parse(
      (await call(h.server, 'GET', '/api/oauth/connections', { cookie: w.laura.cookie })).json(),
    );
    expect(lauraList.items).toHaveLength(0);
    expect(
      (
        await call(h.server, 'DELETE', `/api/oauth/connections/${connId}`, {
          cookie: w.laura.cookie,
        })
      ).statusCode,
    ).toBe(404);
    const pat = await createToken(h, w.sandro);
    expect(
      (await call(h.server, 'GET', '/api/oauth/connections', { token: pat.token })).statusCode,
    ).toBe(403);

    // 11. Revogar → /mcp 401 na hora e o refresh morre.
    expect(
      (
        await call(h.server, 'DELETE', `/api/oauth/connections/${connId}`, {
          cookie: w.sandro.cookie,
        })
      ).statusCode,
    ).toBe(204);
    const after = await h.server.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${next.access_token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(after.statusCode).toBe(401);
    expect(after.headers['www-authenticate']).toContain('error="invalid_token"');
    const dead = await tokenRequest(h.server, {
      grant_type: 'refresh_token',
      refresh_token: next.refresh_token,
      client_id: reg.clientId,
      resource: MCP_URL,
    });
    expect(dead.statusCode).toBe(400);
    expect(dead.json()).toMatchObject({ error: 'invalid_grant' });
  });
});

const mcpPost = (token: string, body: unknown = { jsonrpc: '2.0', id: 1, method: 'tools/list' }) =>
  h.server.inject({
    method: 'POST',
    url: '/mcp',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    payload: JSON.stringify(body),
  });

describe('recusas e limites', () => {
  it('registro dinâmico só aceita o callback do Claude ou loopback', async () => {
    for (const uris of [
      ['https://evil.example/callback'],
      ['https://claude.ai.evil.example/api/mcp/auth_callback'],
      ['https://claude.ai/outra-rota'],
      ['javascript:alert(1)'],
      [],
    ]) {
      const res = await registerClient(h.server, { redirect_uris: uris });
      expect(res.statusCode, JSON.stringify(uris)).toBe(400);
      expect(res.json).toMatchObject({ error: 'invalid_redirect_uri' });
    }
    const claude = await registerClient(h.server, {
      redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    });
    expect(claude.statusCode).toBe(201);
    const loopback = await registerClient(h.server, {
      redirect_uris: ['http://127.0.0.1:33418/callback'],
    });
    expect(loopback.statusCode).toBe(201);
  });

  it('PKCE obrigatório e recurso precisa ser o /mcp', async () => {
    const { clientId } = await registerClient(h.server);
    const noPkce = await h.server.inject({
      method: 'GET',
      url: authorizeUrl({ clientId }),
      headers: { cookie: w.sandro.cookie },
    });
    const noPkceLocation = noPkce.headers.location ?? '';
    expect(noPkceLocation).not.toContain('code=');
    expect(noPkceLocation).toMatch(/error=/);

    const otherResource = await h.server.inject({
      method: 'GET',
      url: authorizeUrl({
        clientId,
        challenge: pkce().challenge,
        resource: 'https://outra.example/api',
      }),
      headers: { cookie: w.sandro.cookie },
    });
    const otherLocation = otherResource.headers.location ?? '';
    expect(otherLocation).not.toContain('code=');
    expect(otherLocation).toMatch(/error=/);
  });

  it('negar → access_denied no callback; sem conexão criada', async () => {
    const { clientId } = await registerClient(h.server);
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId, challenge: pkce().challenge }),
      w.sandro.cookie,
    );
    const res = await decide(h.server, w.sandro.cookie, id, { accept: false });
    expect(res.statusCode).toBe(200);
    const url = new URL(res.json<{ redirectUrl: string }>().redirectUrl);
    expect(url.searchParams.get('error')).toBe('access_denied');
    expect(url.searchParams.get('code')).toBeNull();
    const conns = listOAuthConnectionsResponseSchema.parse(
      (await call(h.server, 'GET', '/api/oauth/connections', { cookie: w.sandro.cookie })).json(),
    );
    expect(conns.items).toHaveLength(0);
  });

  it('pedido adulterado/expirado não vira tela de consentimento', async () => {
    const forged = await h.server.inject({
      method: 'GET',
      url: '/api/oauth/pending?client_id=x&redirect_uri=https%3A%2F%2Fevil.example&exp=9999999999&sig=abc',
    });
    expect(forged.statusCode).toBe(302);
    expect(forged.headers.location).toBe('/autorizar');
    const unknown = await call(h.server, 'GET', '/api/oauth/requests/AAAAAAAAAAAAAAAAAAAAAAAA', {
      cookie: w.sandro.cookie,
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ code: 'oauth_request_not_found' });
  });

  it('decisão exige sessão + Origin da própria origem e recusa token pessoal', async () => {
    const { clientId } = await registerClient(h.server);
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId, challenge: pkce().challenge }),
    );
    const evil = await h.server.inject({
      method: 'POST',
      url: `/api/oauth/requests/${id}/decision`,
      headers: {
        cookie: w.sandro.cookie,
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      payload: JSON.stringify({ accept: true }),
    });
    expect(evil.statusCode).toBe(403);
    const pat = await createToken(h, w.sandro);
    const withPat = await call(h.server, 'POST', `/api/oauth/requests/${id}/decision`, {
      token: pat.token,
      body: { accept: true },
    });
    expect(withPat.statusCode).toBe(403);
    // O pedido continua válido para a pessoa certa.
    expect((await decide(h.server, w.sandro.cookie, id, { accept: true })).statusCode).toBe(200);
  });

  it('"Permitir lançar e alterar" desmarcado → conexão só de leitura', async () => {
    const { tokens } = await connectClaude(h.server, w.sandro.cookie, { allowWrite: false });
    expect(tokens.scope.split(' ')).not.toContain('mcp:write');
    const client = await mcpClient(h.server, tokens.access_token);
    const write = await callTool(client, 'add_transaction', {
      type: 'expense',
      amount_cents: 100,
      category: 'Mercado',
      description: 'x',
      bank: 'nubank',
    });
    expect(write.isError).toBe(true);
    expect(write.text).toContain('só permissão de leitura');
    const read = await callTool(client, 'get_summary', { month: '2026-11' });
    expect(read.isError).toBe(false);
    await client.close();
    const conns = listOAuthConnectionsResponseSchema.parse(
      (await call(h.server, 'GET', '/api/oauth/connections', { cookie: w.sandro.cookie })).json(),
    );
    expect(conns.items[0]?.scopes).toEqual(['read']);
  });

  it('access token expirado → 401 invalid_token (o Claude faz refresh)', async () => {
    const { tokens } = await connectClaude(h.server, w.sandro.cookie);
    expect((await mcpPost(tokens.access_token)).statusCode).toBe(200);
    await h.owner.pool.query(
      "update oauth_access_tokens set expires_at = now() - interval '1 hour'",
    );
    const res = await mcpPost(tokens.access_token);
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toContain('error="invalid_token"');
  });

  it('tokens inválidos: 401 genérico e, depois de 30 por IP, 429 sem consultar', async () => {
    for (let i = 0; i < 30; i++) {
      const res = await mcpPost(`fin_oat_${'x'.repeat(40)}${i}`);
      expect(res.statusCode).toBe(401);
    }
    const blocked = await mcpPost('fin_oat_qualquer-coisa-aqui-0000000000');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    // O mesmo limite vale para a API com Bearer.
    const api = await call(h.server, 'GET', '/api/me', { token: 'fin_pat_AAAAAAAA_invalido' });
    expect(api.statusCode).toBe(429);
  });

  it('endpoints internos do plugin OAuth não ficam expostos', async () => {
    for (const [method, url] of [
      ['GET', '/api/auth/oauth2/get-clients'],
      ['POST', '/api/auth/oauth2/create-client'],
      ['POST', '/api/auth/admin/oauth2/create-client'],
      ['GET', '/api/auth/admin/oauth2/resources'],
      ['GET', '/api/auth/oauth2/userinfo'],
      ['GET', '/api/auth/oauth2/get-consents'],
      ['POST', '/api/auth/oauth2/consent'],
      ['GET', '/api/auth/oauth2/token'],
    ] as const) {
      const res = await h.server.inject({
        method,
        url,
        headers: { cookie: w.sandro.cookie, origin: TEST_ORIGIN },
      });
      expect(res.statusCode, url).toBe(404);
    }
  });

  it('excluir conta apaga as conexões OAuth e derruba o token', async () => {
    const { tokens } = await connectClaude(h.server, w.bruno.cookie);
    expect((await mcpPost(tokens.access_token)).statusCode).toBe(200);
    const leave = await call(h.server, 'POST', `/api/households/${w.ape}/leave`, {
      cookie: w.bruno.cookie,
    });
    expect(leave.statusCode).toBe(200);
    const del = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.bruno.cookie,
      body: { confirmEmail: 'bruno@exemplo.com' },
    });
    expect(del.statusCode).toBe(204);
    for (const table of ['oauth_access_tokens', 'oauth_refresh_tokens', 'oauth_consents']) {
      const { rows } = await h.owner.pool.query(`select 1 from ${table} where user_id = $1`, [
        w.bruno.id,
      ]);
      expect(rows, table).toHaveLength(0);
    }
    expect((await mcpPost(tokens.access_token)).statusCode).toBe(401);
  });
});

describe('compatibilidade', () => {
  it('authorize/token sem `resource` recebem o /mcp como padrão (token funciona no /mcp)', async () => {
    const { clientId } = await registerClient(h.server);
    const { verifier, challenge } = pkce();
    const url = authorizeUrl({ clientId, challenge }).replace(/&resource=[^&]*/, '');
    expect(url).not.toContain('resource=');
    const id = await startAuthorization(h.server, url, w.sandro.cookie);
    const decision = await decide(h.server, w.sandro.cookie, id, { accept: true });
    const code =
      new URL(decision.json<{ redirectUrl: string }>().redirectUrl).searchParams.get('code') ?? '';
    const res = await tokenRequest(h.server, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    });
    expect(res.statusCode, res.body).toBe(200);
    const client = await mcpClient(h.server, res.json<{ access_token: string }>().access_token);
    expect((await client.listTools()).tools).toHaveLength(15);
    await client.close();
  });
});
