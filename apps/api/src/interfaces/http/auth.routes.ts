import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { CLIENT_IP_HEADER, type Auth } from '../../infra/auth/better-auth.js';
import { sendProblem } from './problem.js';

/** Mensagens pt-BR genéricas para os erros do Better Auth (A07: não revelar detalhes). */
const AUTH_ERRORS: Record<string, { status?: number; detail: string }> = {
  INVALID_EMAIL_OR_PASSWORD: { status: 401, detail: 'E-mail ou senha inválidos.' },
  USER_ALREADY_EXISTS: { status: 422, detail: 'Não foi possível concluir o cadastro.' },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: {
    status: 422,
    detail: 'Não foi possível concluir o cadastro.',
  },
  PASSWORD_TOO_SHORT: { detail: 'A senha precisa ter ao menos 10 caracteres.' },
  PASSWORD_TOO_LONG: { detail: 'A senha pode ter no máximo 128 caracteres.' },
  INVALID_EMAIL: { detail: 'E-mail inválido.' },
  INVALID_ORIGIN: { status: 403, detail: 'Origem não permitida.' },
  MISSING_OR_NULL_ORIGIN: { status: 403, detail: 'Origem não permitida.' },
};

/**
 * O Better Auth devolve o token da sessão no JSON (sign-in/sign-up: `token`; get-session:
 * `session.token`). A sessão vive só no cookie httpOnly — removemos o token do corpo para que
 * um XSS não consiga lê-lo. Corpos que não são objeto JSON passam intactos.
 */
export function withoutSessionToken(text: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return text;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return text;
  const body = { ...(parsed as Record<string, unknown>) };
  delete body.token;
  const session = body.session;
  if (typeof session === 'object' && session !== null && !Array.isArray(session)) {
    const copy = { ...(session as Record<string, unknown>) };
    delete copy.token;
    body.session = copy;
  }
  return JSON.stringify(body);
}

async function toProblem(
  request: FastifyRequest,
  reply: FastifyReply,
  res: Response,
): Promise<FastifyReply> {
  let code = res.status === 429 ? 'TOO_MANY_REQUESTS' : 'AUTH_ERROR';
  let detail: string | undefined;
  try {
    const body = (await res.json()) as { code?: unknown; message?: unknown };
    if (typeof body.code === 'string') code = body.code;
    if (typeof body.message === 'string') detail = body.message;
  } catch {
    // corpo vazio/não-JSON
  }
  const known = AUTH_ERRORS[code];
  if (res.status === 429) {
    const retry = res.headers.get('retry-after') ?? res.headers.get('x-retry-after');
    if (retry) void reply.header('retry-after', retry);
    detail = 'Muitas tentativas. Tente novamente em alguns minutos.';
  }
  return sendProblem(reply, request, {
    status: known?.status ?? res.status,
    code: code.toLowerCase(),
    ...(known ? { detail: known.detail } : detail !== undefined ? { detail } : {}),
  });
}

/**
 * Endpoints do provedor OAuth expostos por HTTP (ADR 0021). O resto do plugin (CRUD de
 * clientes/recursos, consentimentos, userinfo…) fica inacessível: a tela de consentimento e as
 * conexões passam pelas nossas rotas `/api/oauth/*`.
 */
const OAUTH_ENDPOINTS: Readonly<Record<string, string>> = {
  '/api/auth/oauth2/authorize': 'GET',
  '/api/auth/oauth2/token': 'POST',
  '/api/auth/oauth2/register': 'POST',
  '/api/auth/oauth2/revoke': 'POST',
};

/**
 * Endpoints OAuth máquina a máquina (chamados pelo backend do Claude, sem navegador): não usam
 * sessão — a proteção é PKCE, autenticação do cliente e a allowlist de redirect URIs. O cookie é
 * descartado antes do Better Auth para que a checagem de Origin/CSRF (que só vale para
 * requisições com cookie) nunca os bloqueie; as rotas de sessão continuam exigindo Origin.
 */
const OAUTH_MACHINE_ENDPOINTS = new Set([
  '/api/auth/oauth2/token',
  '/api/auth/oauth2/register',
  '/api/auth/oauth2/revoke',
]);

const isOAuthPath = (path: string): boolean =>
  path.startsWith('/api/auth/oauth2/') ||
  path.startsWith('/api/auth/admin/') ||
  path.startsWith('/api/auth/.well-known/');

/**
 * Ponte Fastify → Better Auth em `/api/auth/*`. O corpo vai cru (o Better Auth valida); o IP
 * do cliente vem de `request.ip` (respeita `trustProxy`) num header interno que o cliente
 * não consegue forjar. Erros saem como problem+json.
 */
export function authRoutes(auth: Auth, baseUrl: string): FastifyPluginAsync {
  return (app) => {
    app.removeAllContentTypeParsers();
    app.addContentTypeParser(
      '*',
      { parseAs: 'buffer', bodyLimit: 64 * 1024 },
      (_req, body, done) => {
        done(null, body);
      },
    );

    app.route({
      method: ['GET', 'POST'],
      url: '/auth/*',
      config: { public: true },
      schema: { hide: true },
      handler: async (request, reply) => {
        const path = request.url.split('?')[0] ?? '';
        const oauth = isOAuthPath(path);
        if (oauth && OAUTH_ENDPOINTS[path] !== request.method) {
          return sendProblem(reply, request, { status: 404, code: 'not_found' });
        }
        const machine = OAUTH_MACHINE_ENDPOINTS.has(path);
        const headers = new Headers();
        for (const [key, value] of Object.entries(request.headers)) {
          if (value === undefined || key === CLIENT_IP_HEADER) continue;
          if (machine && key === 'cookie') continue;
          if (Array.isArray(value)) for (const v of value) headers.append(key, v);
          else headers.set(key, value);
        }
        headers.set(CLIENT_IP_HEADER, request.ip);
        const body =
          Buffer.isBuffer(request.body) && request.body.length > 0
            ? new Uint8Array(request.body)
            : undefined;

        const res = await auth.handler(
          new Request(new URL(request.url, baseUrl), {
            method: request.method,
            headers,
            ...(body ? { body } : {}),
          }),
        );

        const cookies = res.headers.getSetCookie();
        if (cookies.length > 0) void reply.header('set-cookie', cookies);
        // OAuth: erros no formato RFC 6749 (`{ error, error_description }`), que os clientes
        // OAuth (Claude) entendem — nada de problem+json aqui.
        if (res.status >= 400 && !oauth) return toProblem(request, reply, res);

        res.headers.forEach((value, key) => {
          if (key !== 'set-cookie' && key !== 'content-length') void reply.header(key, value);
        });
        const text = await res.text();
        const out = text.length > 0 ? (oauth ? text : withoutSessionToken(text)) : null;
        return reply.status(res.status).send(out);
      },
    });
    return Promise.resolve();
  };
}
