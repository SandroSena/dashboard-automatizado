import { createHash, randomBytes } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { FastifyInstance } from 'fastify';
import { TEST_ORIGIN } from './test-config.js';

/** `fetch` que serve as requisições pelo `server.inject` (sem porta). */
export function injectFetch(server: FastifyInstance) {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text();
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const res = await server.inject({
      method: req.method as 'GET',
      url: url.pathname + url.search,
      headers,
      ...(body ? { payload: body } : {}),
    });
    const out = new Headers();
    for (const [key, value] of Object.entries(res.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) for (const v of value) out.append(key, v);
      else out.set(key, String(value));
    }
    const empty = res.body.length === 0 || [204, 304].includes(res.statusCode);
    return new Response(empty ? null : res.body, { status: res.statusCode, headers: out });
  };
}

export const MCP_URL = `${TEST_ORIGIN}/mcp`;

/** Cliente MCP real do SDK conectado ao `/mcp` da API (in-process) com o bearer dado. */
export async function mcpClient(
  server: FastifyInstance,
  token: string,
  mode: 'legacy' | 'auto' = 'legacy',
): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    fetch: injectFetch(server),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  const client = new Client(
    { name: 'teste-integracao', version: '1.0.0' },
    mode === 'auto' ? { versionNegotiation: { mode: 'auto' } } : {},
  );
  await client.connect(transport);
  return client;
}

export function textOf(result: { content?: unknown }): string {
  return ((result.content ?? []) as { type: string; text?: string }[])
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('\n');
}

/** Chama uma tool e devolve texto + structuredContent. */
export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ text: string; isError: boolean; data: Record<string, unknown> }> {
  const r = await client.callTool({ name, arguments: args });
  return {
    text: textOf(r),
    isError: r.isError === true,
    data: (r.structuredContent ?? {}) as Record<string, unknown>,
  };
}

// ─── OAuth (o que o Claude faz) ──────────────────────────────────────────────────────────

export const REDIRECT_URI = 'http://localhost:9999/callback';

export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export async function registerClient(
  server: FastifyInstance,
  body: Record<string, unknown> = {},
): Promise<{ statusCode: number; clientId: string; json: Record<string, unknown> }> {
  const res = await server.inject({
    method: 'POST',
    url: '/api/auth/oauth2/register',
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      ...body,
    }),
  });
  const json = res.json<Record<string, unknown>>();
  return {
    statusCode: res.statusCode,
    clientId: typeof json.client_id === 'string' ? json.client_id : '',
    json,
  };
}

export function authorizeUrl(params: {
  clientId: string;
  challenge?: string;
  state?: string;
  scope?: string;
  resource?: string;
}): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: params.clientId,
    redirect_uri: REDIRECT_URI,
    scope: params.scope ?? 'mcp:read mcp:write offline_access',
    state: params.state ?? 'estado-123',
    resource: params.resource ?? MCP_URL,
  });
  if (params.challenge) {
    q.set('code_challenge', params.challenge);
    q.set('code_challenge_method', 'S256');
  }
  return `/api/auth/oauth2/authorize?${q.toString()}`;
}

/** authorize → /api/oauth/pending → /autorizar?pedido=… ; devolve o id do pedido. */
export async function startAuthorization(
  server: FastifyInstance,
  url: string,
  cookie?: string,
): Promise<string> {
  const res = await server.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
  const location = res.headers.location ?? '';
  if (res.statusCode !== 302 || !location.startsWith('/api/oauth/pending?')) {
    throw new Error(`authorize: ${res.statusCode} ${location} ${res.body}`);
  }
  const pending = await server.inject({ method: 'GET', url: location });
  const front = pending.headers.location ?? '';
  const id = new URL(front, TEST_ORIGIN).searchParams.get('pedido');
  if (pending.statusCode !== 302 || !id) throw new Error(`pending: ${pending.statusCode} ${front}`);
  return id;
}

export async function decide(
  server: FastifyInstance,
  cookie: string,
  id: string,
  body: { accept: boolean; allowWrite?: boolean },
) {
  return server.inject({
    method: 'POST',
    url: `/api/oauth/requests/${id}/decision`,
    headers: { cookie, origin: TEST_ORIGIN, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  });
}

export function tokenRequest(server: FastifyInstance, form: Record<string, string>) {
  return server.inject({
    method: 'POST',
    url: '/api/auth/oauth2/token',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams(form).toString(),
  });
}

export interface OAuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

/** Fluxo completo do Claude: DCR → authorize (PKCE) → consentimento → token. */
export async function connectClaude(
  server: FastifyInstance,
  cookie: string,
  options: { allowWrite?: boolean } = {},
): Promise<{ clientId: string; tokens: OAuthTokens }> {
  const { clientId } = await registerClient(server);
  const { verifier, challenge } = pkce();
  const id = await startAuthorization(server, authorizeUrl({ clientId, challenge }), cookie);
  const decision = await decide(server, cookie, id, {
    accept: true,
    ...(options.allowWrite !== undefined ? { allowWrite: options.allowWrite } : {}),
  });
  if (decision.statusCode !== 200)
    throw new Error(`decisão: ${decision.statusCode} ${decision.body}`);
  const code = new URL(decision.json<{ redirectUrl: string }>().redirectUrl).searchParams.get(
    'code',
  );
  if (!code) throw new Error(`sem code: ${decision.body}`);
  const res = await tokenRequest(server, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
    resource: MCP_URL,
  });
  if (res.statusCode !== 200) throw new Error(`token: ${res.statusCode} ${res.body}`);
  return { clientId, tokens: res.json<OAuthTokens>() };
}
