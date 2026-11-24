import swagger from '@fastify/swagger';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

/**
 * OpenAPI gerado dos schemas Zod de `@repo/shared` (ADR 0009). Registrado na raiz (o
 * `@fastify/swagger` precisa ver todas as rotas) e servido em `GET /api/openapi.json` fora de
 * produção.
 */
export function registerOpenApi(app: FastifyInstance, options: { exposeJson: boolean }): void {
  void app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Finanças API',
        version: '0.1.0',
        description:
          'API do dashboard financeiro pessoal e do casal. Erros em application/problem+json ' +
          '(RFC 9457). Autenticação por cookie de sessão (Better Auth em /api/auth/*: ' +
          'POST sign-up/email, POST sign-in/email, POST sign-out, GET get-session) ou token ' +
          'pessoal (Authorization: Bearer fin_pat_…; read = só GET). Mutações com cookie exigem ' +
          'Origin da própria aplicação. MCP (fora de /api, ADR 0021): POST /mcp (Streamable HTTP ' +
          'stateless; Bearer fin_pat_… ou access token OAuth fin_oat_…), descoberta em ' +
          '/.well-known/oauth-protected-resource[/mcp] e /.well-known/oauth-authorization-server' +
          '[/api/auth]; OAuth 2.1 em /api/auth/oauth2/{authorize,token,register,revoke}. A tela de ' +
          'consentimento e as conexões usam as rotas /api/oauth/* abaixo.',
      },
      components: {
        securitySchemes: {
          sessionCookie: { type: 'apiKey', in: 'cookie', name: 'financas.session_token' },
          bearerToken: {
            type: 'http',
            scheme: 'bearer',
            description: 'Token pessoal `fin_pat_<prefixo>_<segredo>` (escopos read/write).',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  if (options.exposeJson) {
    app.get('/api/openapi.json', { config: { public: true }, schema: { hide: true } }, () =>
      app.swagger(),
    );
  }
}
