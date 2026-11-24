import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AccessScope } from '../../application/access-scope.js';
import { TooManyRequestsError, UnauthenticatedError } from '../../application/errors.js';
import type { RateLimiter, RateLimitPeek, RateLimitRule } from '../../application/ports/system.js';
import type {
  AuthenticatePersonalToken,
  TokenIdentity,
} from '../../application/use-cases/tokens/authenticate-personal-token.js';
import type { Auth } from '../../infra/auth/better-auth.js';
import { sendProblem } from './problem.js';

export type AuthMethod = 'session' | 'token';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Rota acessível sem sessão (padrão: protegida). */
    public?: boolean;
    /** Só com sessão do navegador (token pessoal recebe 403): gestão de tokens, conta. */
    sessionOnly?: boolean;
    /** A rota autentica sozinha (`/mcp`: OAuth ou token pessoal, 401 com WWW-Authenticate). */
    ownAuth?: boolean;
  }
  interface FastifyRequest {
    /** Preenchido pelo hook de autenticação nas rotas protegidas. */
    accessScope: AccessScope | null;
    authMethod: AuthMethod | null;
  }
}

/** Scope do request autenticado (lança 401 se a rota for pública e não houver sessão). */
export function requireScope(request: FastifyRequest): AccessScope {
  if (!request.accessScope) throw new UnauthenticatedError();
  return request.accessScope;
}

/** Rate limit persistido; lança 429 com Retry-After. */
export async function enforceRateLimit(
  limiter: RateLimiter,
  key: string,
  rule: RateLimitRule,
): Promise<void> {
  const decision = await limiter.consume(key, rule);
  if (!decision.allowed) {
    throw new TooManyRequestsError(decision.retryAfterSeconds ?? rule.windowSeconds);
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BEARER = /^Bearer\s+(\S+)$/i;

function requestOrigin(request: FastifyRequest): string | null {
  const origin = request.headers.origin;
  if (typeof origin === 'string' && origin !== 'null') return origin;
  const referer = request.headers.referer;
  if (typeof referer === 'string') {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function toWebHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) headers.append(key, v);
    else headers.set(key, value);
  }
  return headers;
}

export interface SecurityOptions {
  readonly auth: Auth;
  readonly baseUrl: string;
  readonly resolveScope: (userId: string) => Promise<AccessScope>;
  readonly authenticateToken: Pick<AuthenticatePersonalToken, 'execute'>;
  /** Tentativas de token inválido por IP (bloqueia antes de consultar o banco de tokens). */
  readonly invalidTokenLimit: {
    readonly limiter: RateLimiter & RateLimitPeek;
    readonly rule: RateLimitRule;
    readonly key: (ip: string) => string;
  };
}

function unauthenticated(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendProblem(reply, request, {
    status: 401,
    code: 'unauthenticated',
    detail: 'Faça login para continuar.',
  });
}

/**
 * Ponto único de autenticação/autorização HTTP (skill auth-security):
 * 1. `Authorization: Bearer fin_pat_…` (ADR 0005) → mesmo `AccessScope`; o cookie é ignorado
 *    (por isso não há CSRF nesse caminho). Escopo `read` só permite métodos seguros; rotas
 *    `sessionOnly` recusam token.
 * 2. Sem bearer: métodos não seguros exigem `Origin`/`Referer` da própria origem (CSRF; as
 *    rotas do Better Auth têm a checagem dele) e a sessão (cookie) resolve o scope.
 * Rotas são protegidas por padrão (`config.public` libera).
 */
export function registerSecurity(app: FastifyInstance, options: SecurityOptions): void {
  const { auth, baseUrl, resolveScope, authenticateToken, invalidTokenLimit } = options;
  app.decorateRequest('accessScope', null);
  app.decorateRequest('authMethod', null);

  app.addHook('onRequest', async (request, reply) => {
    if (request.is404) return;
    if (request.routeOptions.config.ownAuth) return;
    const isAuthRoute = request.url.startsWith('/api/auth/');
    const config = request.routeOptions.config;
    const authorization = request.headers.authorization;

    if (!isAuthRoute && typeof authorization === 'string' && authorization.length > 0) {
      if (config.public) return;
      const raw = BEARER.exec(authorization)?.[1];
      const badKey = invalidTokenLimit.key(request.ip);
      const blocked = await invalidTokenLimit.limiter.isBlocked(badKey, invalidTokenLimit.rule);
      if (!blocked.allowed) {
        throw new TooManyRequestsError(
          blocked.retryAfterSeconds ?? invalidTokenLimit.rule.windowSeconds,
        );
      }
      let identity: TokenIdentity | null = null;
      if (raw) identity = await authenticateToken.execute(raw);
      if (!identity) {
        await invalidTokenLimit.limiter.consume(badKey, invalidTokenLimit.rule);
        void reply.header('www-authenticate', 'Bearer error="invalid_token"');
        return sendProblem(reply, request, {
          status: 401,
          code: 'invalid_token',
          detail: 'Token inválido, expirado ou revogado.',
        });
      }
      if (config.sessionOnly) {
        return sendProblem(reply, request, {
          status: 403,
          code: 'session_required',
          detail: 'Esta ação só pode ser feita pelo navegador, com login.',
        });
      }
      if (!SAFE_METHODS.has(request.method) && !identity.scopes.includes('write')) {
        void reply.header('www-authenticate', 'Bearer error="insufficient_scope", scope="write"');
        return sendProblem(reply, request, {
          status: 403,
          code: 'insufficient_scope',
          detail: 'Este token só permite leitura.',
        });
      }
      request.accessScope = await resolveScope(identity.userId);
      request.authMethod = 'token';
      return;
    }

    if (!isAuthRoute && !SAFE_METHODS.has(request.method) && requestOrigin(request) !== baseUrl) {
      return sendProblem(reply, request, {
        status: 403,
        code: 'invalid_origin',
        detail: 'Origem não permitida.',
      });
    }

    if (config.public) return;

    const result = await auth.api.getSession({
      headers: toWebHeaders(request),
      returnHeaders: true,
    });
    // Renovação deslizante: repassa o cookie atualizado pelo Better Auth.
    const cookies = result.headers.getSetCookie();
    if (cookies.length > 0) void reply.header('set-cookie', cookies);

    const session = result.response;
    if (!session) return unauthenticated(request, reply);
    request.accessScope = await resolveScope(session.user.id);
    request.authMethod = 'session';
  });
}
