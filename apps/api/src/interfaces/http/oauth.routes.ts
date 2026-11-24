import {
  idParamSchema,
  listOAuthConnectionsResponseSchema,
  oauthDecisionBodySchema,
  oauthDecisionResponseSchema,
  oauthRequestParamSchema,
  oauthRequestSchema,
  type OAuthConnectionDto,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { OAuthConnection } from '../../application/ports/repositories.js';
import type { RateLimiter } from '../../application/ports/system.js';
import type { ListOAuthConnections } from '../../application/use-cases/oauth/list-oauth-connections.js';
import type { RevokeOAuthConnection } from '../../application/use-cases/oauth/revoke-oauth-connection.js';
import { classifyRedirectUri, toTokenScopes } from '../../domain/oauth.js';
import type { OAuthAuthorizationService } from '../../infra/auth/oauth-authorization.js';
import { iso, isoOrNull } from './dto.js';
import { sendProblem } from './problem.js';
import { errorResponses, sessionAuth } from './route-helpers.js';
import { enforceRateLimit, requireScope } from './security.js';

export interface OAuthRoutesDeps {
  readonly baseUrl: string;
  readonly authorization: OAuthAuthorizationService;
  readonly listConnections: ListOAuthConnections;
  readonly revokeConnection: RevokeOAuthConnection;
  readonly rateLimiter: RateLimiter;
}

/** Decisões de consentimento: 20 / 10 min por usuário. */
export const OAUTH_DECISION_RULE = { windowSeconds: 10 * 60, max: 20 } as const;

const tags = ['Conexões do Claude (OAuth)'];

const PROBLEM_DETAIL = {
  oauth_request_not_found:
    'Este pedido de conexão expirou ou já foi usado. Volte ao Claude e tente conectar de novo.',
  oauth_request_invalid:
    'Não foi possível validar este pedido de conexão. Volte ao Claude e tente conectar de novo.',
} as const;

function connectionDto(c: OAuthConnection): OAuthConnectionDto {
  const redirect = c.redirectUris.map((u) => classifyRedirectUri(u)).find((r) => r !== null) ?? {
    host: 'desconhecido',
    kind: 'loopback' as const,
  };
  return {
    id: c.id,
    clientName: c.clientName,
    redirectHost: redirect.host,
    kind: redirect.kind,
    scopes: toTokenScopes(c.scopes),
    connectedAt: iso(c.connectedAt),
    lastUsedAt: isoOrNull(c.lastUsedAt),
  };
}

function webHeaders(raw: Record<string, string | string[] | undefined>): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) headers.append(key, v);
    else headers.set(key, value);
  }
  return headers;
}

/**
 * Autorização OAuth pelo front (docs/mcp-oauth-contract.md) e gestão das conexões ativas.
 * Tudo só com sessão do navegador (tokens pessoais recebem 403), exceto `/oauth/pending`, que
 * é o destino do redirecionamento do provedor (valida a assinatura da consulta).
 */
export function oauthRoutes(deps: OAuthRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/oauth/pending',
      { config: { public: true }, schema: { hide: true } },
      async (request, reply) => {
        const raw = request.url.includes('?')
          ? request.url.slice(request.url.indexOf('?') + 1)
          : '';
        const id = await deps.authorization.savePending(raw);
        void reply.header('cache-control', 'no-store');
        return reply.redirect(
          id ? `/autorizar?pedido=${encodeURIComponent(id)}` : '/autorizar',
          302,
        );
      },
    );

    app.get(
      '/oauth/requests/:id',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Pedido de autorização (tela de consentimento)',
          description:
            'Cliente (nome declarado por ele), host para onde vai a resposta, escopos em pt-BR e ' +
            'a conta logada. 404 `oauth_request_not_found` quando expirou (10 min) ou já foi usado.',
          security: sessionAuth,
          params: oauthRequestParamSchema,
          response: { 200: oauthRequestSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const scope = requireScope(request);
        const result = await deps.authorization.describe(request.params.id, scope.userId);
        if (!result.ok) {
          return sendProblem(reply, request, {
            status: result.code === 'oauth_request_not_found' ? 404 : 400,
            code: result.code,
            detail: PROBLEM_DETAIL[result.code],
          });
        }
        return result.request;
      },
    );

    app.post(
      '/oauth/requests/:id/decision',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Aprovar ou negar o pedido de autorização',
          description:
            'Uso único. `allowWrite: false` concede só leitura. Devolve a URL para onde o navegador ' +
            'deve ir (callback do Claude com o código, ou `access_denied`).',
          security: sessionAuth,
          params: oauthRequestParamSchema,
          body: oauthDecisionBodySchema,
          response: { 200: oauthDecisionResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const scope = requireScope(request);
        await enforceRateLimit(
          deps.rateLimiter,
          `oauth-decision:${scope.userId}`,
          OAUTH_DECISION_RULE,
        );
        const result = await deps.authorization.decide(
          request.params.id,
          request.body,
          webHeaders(request.headers),
        );
        if (!result.ok) {
          return sendProblem(reply, request, {
            status: result.code === 'oauth_request_not_found' ? 404 : 400,
            code: result.code,
            detail: PROBLEM_DETAIL[result.code],
          });
        }
        return { redirectUrl: new URL(result.redirectUrl, deps.baseUrl).toString() };
      },
    );

    app.get(
      '/oauth/connections',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Conexões OAuth ativas',
          description: 'Aplicativos (Claude) autorizados pelo usuário, com escopos e último uso.',
          security: sessionAuth,
          response: { 200: listOAuthConnectionsResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        items: (await deps.listConnections.execute(requireScope(request))).map(connectionDto),
      }),
    );

    app.delete(
      '/oauth/connections/:id',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Desconectar aplicativo',
          description:
            'Revoga na hora: apaga o consentimento e invalida tokens de acesso e de atualização.',
          security: sessionAuth,
          params: idParamSchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.revokeConnection.execute(requireScope(request), request.params.id);
        return reply.status(204).send(null);
      },
    );

    return Promise.resolve();
  };
}
