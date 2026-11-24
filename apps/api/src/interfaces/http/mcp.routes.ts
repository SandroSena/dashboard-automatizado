import { createMcpHttpHandler, MCP_CONTEXT_KEY, type AuthInfo, type McpContext } from '@repo/mcp';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { AccessScope } from '../../application/access-scope.js';
import type { Clock, RateLimiter, RateLimitPeek } from '../../application/ports/system.js';
import type { AuthenticateOAuthToken } from '../../application/use-cases/oauth/authenticate-oauth-token.js';
import type { AuthenticatePersonalToken } from '../../application/use-cases/tokens/authenticate-personal-token.js';
import { CivilDate } from '../../domain/civil-date.js';
import { PERSONAL_TOKEN_PREFIX, type TokenScope } from '../../domain/personal-token.js';
import { createFinanceBackend, type McpUseCases } from '../mcp/finance-backend.js';
import { protectedResourceMetadataUrl } from './well-known.routes.js';

/**
 * Tokens inválidos (inclui expirados): 30 por 15 min por IP; depois, 429 sem consultar o token.
 * Folga para o refresh reativo do Claude (1 falha a cada expiração de 15 min por conexão).
 */
export const INVALID_TOKEN_RULE = { windowSeconds: 15 * 60, max: 30 } as const;
/** Chamadas autenticadas ao /mcp: 120 por minuto por usuário. */
export const MCP_USER_RULE = { windowSeconds: 60, max: 120 } as const;

export const invalidTokenKey = (ip: string): string => `bad-token:${ip}`;

export interface McpRouteDeps {
  readonly baseUrl: string;
  readonly resource: string;
  readonly rateLimiter: RateLimiter & RateLimitPeek;
  readonly authenticatePersonalToken: Pick<AuthenticatePersonalToken, 'execute'>;
  readonly authenticateOAuthToken: Pick<AuthenticateOAuthToken, 'execute'>;
  readonly resolveScope: (userId: string) => Promise<AccessScope>;
  readonly useCases: McpUseCases;
  readonly clock: Clock;
}

interface Identity {
  readonly userId: string;
  readonly clientId: string;
  readonly scopes: readonly TokenScope[];
  readonly expiresAt?: number;
}

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * Cabeçalhos que NÃO vão para o SDK: credenciais (a autenticação já foi feita aqui) e os de
 * transporte. O resto (accept, content-type, mcp-protocol-version, mcp-method, mcp-name…) segue.
 */
const DROPPED_HEADERS = new Set([
  'authorization',
  'cookie',
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
]);

/**
 * `/mcp` (ADR 0013/0021): Streamable HTTP **stateless**, uma instância do servidor por
 * requisição (Vercel Functions). Autenticação aqui mesmo (a rota tem `config.ownAuth`):
 * `Bearer fin_pat_…` (token pessoal) ou `Bearer fin_oat_…` (OAuth do conector) → `AccessScope`
 * → as tools chamam os mesmos casos de uso das rotas HTTP. 401 com `WWW-Authenticate`
 * apontando o documento RFC 9728 (é o que inicia o OAuth no Claude). Logs sem corpo.
 */
export function mcpRoutes(deps: McpRouteDeps): FastifyPluginAsync {
  return (app) => {
    const handler = createMcpHttpHandler({
      onError: (error) => {
        app.log.warn({ errName: error.name }, 'mcp: requisição recusada');
      },
    });
    app.addHook('onClose', () => handler.close());
    const metadataUrl = protectedResourceMetadataUrl(deps.baseUrl);

    const challenge = (
      reply: FastifyReply,
      status: 401 | 403,
      error: string | null,
      description: string,
      scope = 'mcp:read mcp:write',
    ) => {
      const parts = [
        ...(error ? [`error="${error}"`] : []),
        `error_description="${description}"`,
        `resource_metadata="${metadataUrl}"`,
        `scope="${scope}"`,
      ];
      return reply
        .status(status)
        .header('www-authenticate', `Bearer ${parts.join(', ')}`)
        .header('cache-control', 'no-store')
        .type('application/json')
        .send({ error: error ?? 'invalid_request', error_description: description });
    };

    const tooMany = (reply: FastifyReply, retryAfter: number | null) =>
      reply
        .status(429)
        .header('retry-after', String(retryAfter ?? 60))
        .type('application/json')
        .send({
          error: 'too_many_requests',
          error_description: 'Muitas requisições. Tente em instantes.',
        });

    async function authenticate(raw: string): Promise<Identity | null> {
      if (raw.startsWith(PERSONAL_TOKEN_PREFIX)) {
        const pat = await deps.authenticatePersonalToken.execute(raw);
        return pat
          ? { userId: pat.userId, clientId: `pat:${pat.tokenId}`, scopes: pat.scopes }
          : null;
      }
      const oauth = await deps.authenticateOAuthToken.execute(raw);
      return oauth
        ? {
            userId: oauth.userId,
            clientId: oauth.clientId,
            scopes: oauth.scopes,
            expiresAt: oauth.expiresAt,
          }
        : null;
    }

    async function serve(request: FastifyRequest, reply: FastifyReply) {
      // Origin presente e diferente do nosso → recusa (DNS rebinding / chamadas de navegador).
      const origin = request.headers.origin;
      if (typeof origin === 'string' && origin !== 'null' && origin !== deps.baseUrl) {
        return reply.status(403).type('application/json').send({ error: 'invalid_origin' });
      }

      const authorization = request.headers.authorization;
      const raw = typeof authorization === 'string' ? BEARER.exec(authorization)?.[1] : undefined;
      if (!raw) return challenge(reply, 401, null, 'Authentication required');

      const badKey = invalidTokenKey(request.ip);
      const blocked = await deps.rateLimiter.isBlocked(badKey, INVALID_TOKEN_RULE);
      if (!blocked.allowed) return tooMany(reply, blocked.retryAfterSeconds);

      const identity = await authenticate(raw);
      if (!identity) {
        await deps.rateLimiter.consume(badKey, INVALID_TOKEN_RULE);
        return challenge(
          reply,
          401,
          'invalid_token',
          'The access token is invalid, expired or revoked',
        );
      }
      if (!identity.scopes.includes('read')) {
        return challenge(
          reply,
          403,
          'insufficient_scope',
          'The token lacks the mcp:read scope',
          'mcp:read',
        );
      }
      const limit = await deps.rateLimiter.consume(`mcp:${identity.userId}`, MCP_USER_RULE);
      if (!limit.allowed) return tooMany(reply, limit.retryAfterSeconds);

      const scope = await deps.resolveScope(identity.userId);
      const context: McpContext = {
        backend: createFinanceBackend(deps.useCases, scope),
        canWrite: identity.scopes.includes('write'),
        today: CivilDate.fromInstant(deps.clock.now()).toString(),
        // Só o nome da tool e o tipo do erro: nunca argumentos/valores (A09).
        onError: (tool, error) => {
          request.log.error(
            { tool, errName: error instanceof Error ? error.name : typeof error },
            'mcp: falha inesperada na tool',
          );
        },
      };
      const authInfo: AuthInfo = {
        token: 'redacted',
        clientId: identity.clientId,
        scopes: [...identity.scopes],
        ...(identity.expiresAt !== undefined ? { expiresAt: identity.expiresAt } : {}),
        resource: new URL(deps.resource),
        extra: { [MCP_CONTEXT_KEY]: context },
      };

      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (DROPPED_HEADERS.has(name) || value === undefined) continue;
        headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const webRequest = new Request(new URL(request.url, deps.baseUrl), {
        method: request.method,
        headers,
      });
      const res = await handler.fetch(webRequest, {
        authInfo,
        ...(request.method === 'POST' ? { parsedBody: request.body } : {}),
      });
      res.headers.forEach((value, key) => {
        if (key !== 'content-length') void reply.header(key, value);
      });
      void reply.header('cache-control', 'no-store');
      const text = await res.text();
      return reply.status(res.status).send(text.length > 0 ? text : null);
    }

    app.route({
      method: ['GET', 'POST', 'DELETE'],
      url: '/mcp',
      config: { ownAuth: true },
      schema: { hide: true },
      handler: serve,
    });
    return Promise.resolve();
  };
}
