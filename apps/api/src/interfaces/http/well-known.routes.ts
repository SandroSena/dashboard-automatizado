import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { MCP_SCOPES } from '../../domain/oauth.js';
import type { Auth } from '../../infra/auth/better-auth.js';

export interface WellKnownDeps {
  readonly auth: Auth;
  readonly baseUrl: string;
  /** `<origem>/mcp`. */
  readonly resource: string;
}

/** URL do documento RFC 9728 do recurso `/mcp` (apontada no `WWW-Authenticate` do 401). */
export const protectedResourceMetadataUrl = (baseUrl: string): string =>
  `${baseUrl}/.well-known/oauth-protected-resource/mcp`;

/** Emissor do provedor OAuth = baseURL do Better Auth (`<origem>/api/auth`). */
export const oauthIssuer = (baseUrl: string): string => `${baseUrl}/api/auth`;

/**
 * Descoberta OAuth (públicas, sem cookie): RFC 9728 (recurso protegido — o Claude começa por
 * aqui) e RFC 8414 (servidor de autorização), nas localizações com e sem o caminho.
 */
export function wellKnownRoutes(deps: WellKnownDeps): FastifyPluginAsync {
  return (app) => {
    const resourceMetadata = {
      resource: deps.resource,
      authorization_servers: [oauthIssuer(deps.baseUrl)],
      scopes_supported: [...MCP_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'Finanças',
      resource_documentation: `${deps.baseUrl}/`,
    };
    const sendJson = (reply: FastifyReply, body: unknown) =>
      reply
        .header('cache-control', 'public, max-age=300')
        .header('access-control-allow-origin', '*')
        .type('application/json')
        .send(body);

    for (const url of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
    ]) {
      app.get(url, { config: { public: true }, schema: { hide: true } }, (_req, reply) =>
        sendJson(reply, resourceMetadata),
      );
    }

    const asMetadata = oauthProviderAuthServerMetadata(deps.auth);
    for (const url of [
      '/.well-known/oauth-authorization-server/api/auth',
      '/.well-known/oauth-authorization-server',
    ]) {
      app.get(url, { config: { public: true }, schema: { hide: true } }, async (_req, reply) => {
        const res = await asMetadata(new Request(`${deps.baseUrl}${url}`));
        return sendJson(reply, await res.json());
      });
    }
    return Promise.resolve();
  };
}
