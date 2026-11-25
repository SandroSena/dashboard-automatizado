/**
 * Compatibilidade com o Claude (ADR 0021): chamadas servidor-a-servidor (sem `Origin`, às vezes
 * com cookie de outra coisa) nos endpoints OAuth, CIMD ("identidade publicada do Claude") e
 * token pessoal exatamente como a tela de tokens mostra.
 */
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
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
  decide,
  mcpClient,
  pkce,
  registerClient,
  startAuthorization,
  tokenRequest,
} from '../support/mcp.js';
import { TEST_ORIGIN } from '../support/test-config.js';

const CIMD_ID = 'https://claude.ai/oauth/claude-test-client-metadata';
const fetched: string[] = [];

/** Transporte CIMD falso: só "serve" o documento do Claude (o real tem proteção SSRF). */
const fakeMetadataFetch = (input: string | URL | Request): Promise<Response> => {
  const url = input instanceof Request ? input.url : String(input);
  fetched.push(url);
  if (url !== CIMD_ID) return Promise.resolve(new Response('not found', { status: 404 }));
  return Promise.resolve(
    new Response(
      JSON.stringify({
        client_id: CIMD_ID,
        client_name: 'Claude',
        client_uri: 'https://claude.ai',
        redirect_uris: [REDIRECT_URI, 'https://claude.ai/api/mcp/auth_callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json', 'cache-control': 'max-age=60' },
      },
    ),
  );
};

const h = createHarness({}, { clock: NOV_24_CLOCK, fetchClientMetadata: fakeMetadataFetch });
let w: World;

beforeEach(async () => {
  await h.reset();
  fetched.length = 0;
  w = await createWorld(h);
});
afterAll(() => h.close());

describe('endpoints OAuth máquina a máquina sem Origin', () => {
  it('register, token e revoke funcionam sem Origin — mesmo com um cookie de sessão junto', async () => {
    for (const cookie of [undefined, w.sandro.cookie]) {
      const reg = await h.server.inject({
        method: 'POST',
        url: '/api/auth/oauth2/register',
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        payload: JSON.stringify({
          client_name: 'Claude',
          redirect_uris: [REDIRECT_URI],
          token_endpoint_auth_method: 'none',
        }),
      });
      expect(reg.statusCode, reg.body).toBe(201);
      const clientId = reg.json<{ client_id: string }>().client_id;
      const { verifier, challenge } = pkce();
      const id = await startAuthorization(
        h.server,
        authorizeUrl({ clientId, challenge }),
        w.sandro.cookie,
      );
      const d = await decide(h.server, w.sandro.cookie, id, { accept: true });
      const code = new URL(d.json<{ redirectUrl: string }>().redirectUrl).searchParams.get('code');
      const form = (body: Record<string, string>) =>
        h.server.inject({
          method: 'POST',
          url: body.token ? '/api/auth/oauth2/revoke' : '/api/auth/oauth2/token',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            ...(cookie ? { cookie } : {}),
          },
          payload: new URLSearchParams(body).toString(),
        });
      const token = await form({
        grant_type: 'authorization_code',
        code: code ?? '',
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        code_verifier: verifier,
        resource: MCP_URL,
      });
      expect(token.statusCode, token.body).toBe(200);
      const { refresh_token } = token.json<{ refresh_token: string }>();
      const revoke = await form({
        token: refresh_token,
        token_type_hint: 'refresh_token',
        client_id: clientId,
      });
      expect(revoke.statusCode, revoke.body).toBe(200);
      const after = await tokenRequest(h.server, {
        grant_type: 'refresh_token',
        refresh_token,
        client_id: clientId,
        resource: MCP_URL,
      });
      expect(after.json()).toMatchObject({ error: 'invalid_grant' });
    }
  });

  it('rotas de sessão continuam exigindo Origin (403 sem ele)', async () => {
    const signOut = await h.server.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { cookie: w.sandro.cookie, 'content-type': 'application/json' },
      payload: '{}',
    });
    expect(signOut.statusCode).toBe(403);
    const mutation = await call(h.server, 'POST', '/api/households', {
      cookie: w.sandro.cookie,
      body: { name: 'x' },
      origin: null,
    });
    expect(mutation.statusCode).toBe(403);
    const { clientId } = await registerClient(h.server);
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId, challenge: pkce().challenge }),
    );
    const decision = await h.server.inject({
      method: 'POST',
      url: `/api/oauth/requests/${id}/decision`,
      headers: { cookie: w.sandro.cookie, 'content-type': 'application/json' },
      payload: JSON.stringify({ accept: true }),
    });
    expect(decision.statusCode).toBe(403);
  });

  it('/.well-known/* e /mcp funcionam sem Origin', async () => {
    for (const url of [
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-authorization-server/api/auth',
    ]) {
      expect((await h.server.inject({ method: 'GET', url })).statusCode).toBe(200);
    }
    const { token } = await createToken(h, w.sandro);
    const res = await h.server.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('token pessoal no /mcp (comando da tela de tokens)', () => {
  it('`Authorization: Bearer fin_pat_…` lista e chama tools', async () => {
    const { token } = await createToken(h, w.sandro, ['read', 'write']);
    expect(token).toMatch(/^fin_pat_/);
    const client = await mcpClient(h.server, token);
    expect((await client.listTools()).tools).toHaveLength(14);
    const r = await client.callTool({ name: 'list_households', arguments: {} });
    expect(r.isError).toBeFalsy();
    await client.close();
  });
});

describe('CIMD (client_id = URL do documento de metadados do Claude)', () => {
  it('metadata anuncia CIMD + cliente público', async () => {
    const as = await h.server.inject({
      method: 'GET',
      url: '/.well-known/oauth-authorization-server/api/auth',
    });
    const meta = as.json<Record<string, unknown>>();
    expect(meta.client_id_metadata_document_supported).toBe(true);
    expect(meta.token_endpoint_auth_methods_supported).toContain('none');
  });

  it('fluxo completo com o documento do Claude; consentimento mostra o cliente', async () => {
    const { verifier, challenge } = pkce();
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId: CIMD_ID, challenge }),
      w.sandro.cookie,
    );
    expect(fetched).toContain(CIMD_ID);
    const details = await call(h.server, 'GET', `/api/oauth/requests/${id}`, {
      cookie: w.sandro.cookie,
    });
    expect(details.statusCode, details.body).toBe(200);
    expect(details.json()).toMatchObject({ client: { id: CIMD_ID, name: 'Claude' } });
    const d = await decide(h.server, w.sandro.cookie, id, { accept: true });
    const code = new URL(d.json<{ redirectUrl: string }>().redirectUrl).searchParams.get('code');
    const token = await tokenRequest(h.server, {
      grant_type: 'authorization_code',
      code: code ?? '',
      redirect_uri: REDIRECT_URI,
      client_id: CIMD_ID,
      code_verifier: verifier,
      resource: MCP_URL,
    });
    expect(token.statusCode, token.body).toBe(200);
    const client = await mcpClient(h.server, token.json<{ access_token: string }>().access_token);
    expect((await client.listTools()).tools).toHaveLength(14);
    await client.close();
  });

  it('renovação com documento rebuscado grava o cliente de novo (regressão: 500 no /token)', async () => {
    // Produção, 2026-11-25: ao renovar, o plugin rebusca o documento e atualiza oauth_clients
    // com dpop_bound_access_tokens = null (campo ausente no documento) → NOT NULL → 500.
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { verifier, challenge } = pkce();
    const id = await startAuthorization(
      h.server,
      authorizeUrl({ clientId: CIMD_ID, challenge }),
      w.sandro.cookie,
    );
    const d = await decide(h.server, w.sandro.cookie, id, { accept: true });
    const code = new URL(d.json<{ redirectUrl: string }>().redirectUrl).searchParams.get('code');
    const first = await tokenRequest(h.server, {
      grant_type: 'authorization_code',
      code: code ?? '',
      redirect_uri: REDIRECT_URI,
      client_id: CIMD_ID,
      code_verifier: verifier,
      resource: MCP_URL,
    });
    expect(first.statusCode, first.body).toBe(200);
    let refreshToken = first.json<{ refresh_token: string }>().refresh_token;
    for (let i = 0; i < 2; i++) {
      // Horas depois (como em produção): passou o intervalo de revalidação do documento (60 min).
      vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
      const before = fetched.length;
      const refreshed = await tokenRequest(h.server, {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CIMD_ID,
        resource: MCP_URL,
      });
      expect(refreshed.statusCode, refreshed.body).toBe(200);
      expect(fetched.length).toBeGreaterThan(before);
      refreshToken = refreshed.json<{ refresh_token: string }>().refresh_token;
      const client = await mcpClient(
        h.server,
        refreshed.json<{ access_token: string }>().access_token,
      );
      expect((await client.listTools()).tools).toHaveLength(14);
      await client.close();
    }
  });

  it('documento fora dos hosts do Claude é recusado sem buscar nada', async () => {
    const evil = 'https://evil.example/client.json';
    const res = await h.server.inject({
      method: 'GET',
      url: authorizeUrl({ clientId: evil, challenge: pkce().challenge }),
      headers: { cookie: w.sandro.cookie, origin: TEST_ORIGIN },
    });
    expect(res.headers.location ?? '').not.toContain('pedido');
    expect(res.headers.location ?? '').not.toContain('code=');
    expect(fetched).not.toContain(evil);
  });
});
