/**
 * Better Auth (ADR 0004): e-mail + senha com argon2id, sessão em cookie httpOnly/secure(prod)/
 * sameSite=lax, checagem de Origin, rate limit no banco, cadastro fechado e `display_name`
 * obrigatório. Montado no Fastify em `/api/auth/*` (ver interfaces/http/auth.routes.ts).
 *
 * Fase 4 (ADR 0021): provedor OAuth 2.1 (`@better-auth/oauth-provider`) para o conector do
 * Claude — registro dinâmico restrito aos callbacks do Claude/loopback, PKCE S256 obrigatório,
 * access token opaco curto (15 min) + refresh rotativo (30 dias), tudo guardado só como hash.
 */
import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { oauthProvider, type ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import { displayNameSchema } from '@repo/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import type { RateLimiter, Clock, IdGenerator } from '../../application/ports/system.js';
import type { AcceptInvite } from '../../application/use-cases/households/accept-invite.js';
import type { SeedDefaultCategories } from '../../application/use-cases/seed-default-categories.js';
import type { AppConfig } from '../../config/env.js';
import {
  classifyRedirectUri,
  isAllowedClientMetadataUrl,
  OAUTH_ACCESS_TOKEN_PREFIX,
  OAUTH_REFRESH_TOKEN_PREFIX,
  OAUTH_SCOPES,
} from '../../domain/oauth.js';
import type { Database } from '../db/client.js';
import {
  accounts,
  oauthAccessTokens,
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  oauthResources,
  rateLimits,
  sessions,
  users,
  verifications,
} from '../db/schema/index.js';
import { hashPassword, isCommonPassword, verifyPassword } from './password.js';
import { SignupGate, sha256Hex } from './signup-gate.js';

/** Header interno com o IP do cliente, definido pela ponte Fastify (nunca pelo cliente). */
export const CLIENT_IP_HEADER = 'x-financas-client-ip';

/** Página (da API) para onde o provedor manda o navegador: guarda o pedido e vai ao front. */
export const OAUTH_PENDING_PATH = '/api/oauth/pending';

/** Tempo de vida dos tokens OAuth (segundos). */
export const OAUTH_ACCESS_TOKEN_TTL = 15 * 60;
export const OAUTH_REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60;

/** Recurso protegido (RFC 8707) = URL do MCP exatamente como o usuário digita no Claude. */
export function mcpResourceUrl(baseUrl: string): string {
  return `${baseUrl}/mcp`;
}

/** Login: 5 tentativas / 15 min por IP + e-mail (skill auth-security). */
export const SIGN_IN_RULE = { windowSeconds: 15 * 60, max: 5 } as const;

export interface AuthDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly rateLimiter: RateLimiter;
  readonly seedDefaultCategories: SeedDefaultCategories;
  /** Cadastro por convite já entra no casal (AcceptInvite). */
  readonly acceptInvite?: Pick<AcceptInvite, 'execute'>;
  readonly onError?: (message: string, err: unknown) => void;
  /**
   * Transporte do CIMD (busca o documento de metadados do cliente). Padrão: o de Node do
   * `@better-auth/cimd` (só HTTPS, DNS resolvido uma vez e IPs privados recusados, conexão
   * fixada no IP aprovado, sem redirects). Testes injetam um falso.
   */
  readonly fetchClientMetadata?: ClientMetadataResourceFetch;
}

const bodyString = (body: unknown, key: string): string | undefined => {
  if (typeof body !== 'object' || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
};

/**
 * Registro dinâmico aberto (o Claude registra um cliente público por conexão), mas restrito:
 * redirect URIs só do Claude (claude.ai) ou loopback http (Claude Code, porta variável).
 * Sem isso qualquer site poderia se registrar com o nome "Claude" e receber códigos.
 */
function assertAllowedRegistration(body: unknown): void {
  const uris =
    typeof body === 'object' && body !== null
      ? (body as { redirect_uris?: unknown }).redirect_uris
      : undefined;
  const ok =
    Array.isArray(uris) &&
    uris.length > 0 &&
    uris.length <= 5 &&
    uris.every((u) => typeof u === 'string' && u.length <= 300 && classifyRedirectUri(u) !== null);
  if (!ok) {
    throw new APIError('BAD_REQUEST', {
      error: 'invalid_redirect_uri',
      error_description:
        'Only the Claude callback (https://claude.ai/api/mcp/auth_callback) or loopback http redirect URIs are allowed.',
    });
  }
}

export function createAuth(deps: AuthDeps) {
  const { config, db, ids, clock, rateLimiter } = deps;
  const mcpResource = mcpResourceUrl(config.auth.baseUrl);
  const gate = new SignupGate(db, config.auth.signupAllowlist, clock);
  const secure = config.isProduction;

  return betterAuth({
    appName: 'Finanças',
    baseURL: config.auth.baseUrl,
    basePath: '/api/auth',
    secret: config.auth.secret,
    trustedOrigins: [config.auth.baseUrl],
    telemetry: { enabled: false },
    logger: { disabled: config.nodeEnv === 'test' },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        rateLimit: rateLimits,
        oauthClient: oauthClients,
        oauthResource: oauthResources,
        oauthClientResource: oauthClientResources,
        oauthRefreshToken: oauthRefreshTokens,
        oauthAccessToken: oauthAccessTokens,
        oauthConsent: oauthConsents,
        oauthClientAssertion: oauthClientAssertions,
      },
    }),
    plugins: [
      oauthProvider({
        // Sem sessão OU sem consentimento → nossa rota guarda o pedido assinado e manda para
        // /autorizar no front (docs/mcp-oauth-contract.md).
        loginPage: OAUTH_PENDING_PATH,
        consentPage: OAUTH_PENDING_PATH,
        scopes: [...OAUTH_SCOPES],
        // Sem OIDC/JWT: tokens opacos (revogáveis na hora), validados pela API no /mcp.
        disableJwtPlugin: true,
        resources: [
          {
            identifier: mcpResource,
            name: 'Finanças (MCP)',
            allowedScopes: [...OAUTH_SCOPES],
            accessTokenTtl: OAUTH_ACCESS_TOKEN_TTL,
            refreshTokenTtl: OAUTH_REFRESH_TOKEN_TTL,
          },
        ],
        resourceSeedMode: 'merge',
        resourceSeedScope: 'process',
        enforcePerClientResources: true,
        clientRegistrationDefaultResources: [mcpResource],
        // Registro dinâmico (RFC 7591) aberto, como o Claude exige — mas só com redirect URIs
        // do Claude ou loopback (hook abaixo) e escopos do MCP.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultScopes: [...OAUTH_SCOPES],
        clientRegistrationDefaultApplicationType: 'infer',
        clientRegistrationRequirePKCE: true,
        accessTokenExpiresIn: OAUTH_ACCESS_TOKEN_TTL,
        refreshTokenExpiresIn: OAUTH_REFRESH_TOKEN_TTL,
        // Rotação estrita com janela curta para retentativa (resposta perdida no celular).
        refreshTokenReuseInterval: 10,
        storeTokens: { hash: (token) => sha256Hex(token) },
        prefix: {
          opaqueAccessToken: OAUTH_ACCESS_TOKEN_PREFIX,
          refreshToken: OAUTH_REFRESH_TOKEN_PREFIX,
        },
        // Ninguém administra clientes/recursos pela API HTTP (só o registro dinâmico).
        clientPrivileges: () => false,
        resourcePrivileges: () => false,
        grantTypes: ['authorization_code', 'refresh_token'],
      }),
      // CIMD (opção padrão do claude.ai, "identidade publicada do Claude"): o client_id é a URL
      // de um documento de metadados. Só documentos do Claude são aceitos.
      cimd({
        fetchClientMetadataResource: deps.fetchClientMetadata ?? fetchClientMetadataResource,
        metadataProfile: 'mcp-2026-07-28',
        isMetadataDocumentUrlAllowed: (url) => isAllowedClientMetadataUrl(url),
        maxCacheEntries: 200,
        metadataFetchPolicy: {
          maximumConcurrentFetches: 4,
          maximumConcurrentFetchesPerOrigin: 2,
          maximumFetchesPerMinute: 30,
          maximumFetchesPerOriginPerMinute: 20,
        },
      }),
    ],
    user: {
      // `name` do Better Auth = `display_name` (coluna) — usado na saudação.
      fields: { name: 'displayName' },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: false,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 dias…
      updateAge: 60 * 60 * 24, // …renovados (deslizante) a cada dia de uso
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        // Por IP; o limite por IP + e-mail do login está no hook abaixo.
        '/sign-in/email': { window: 15 * 60, max: 30 },
        '/sign-up/email': { window: 60 * 60, max: 10 },
        '/get-session': false,
        '/oauth2/register': { window: 60 * 60, max: 20 },
        '/oauth2/token': { window: 60, max: 60 },
        '/oauth2/authorize': { window: 60, max: 60 },
      },
    },
    advanced: {
      useSecureCookies: secure,
      cookiePrefix: 'financas',
      defaultCookieAttributes: { httpOnly: true, secure, sameSite: 'lax', path: '/' },
      disableCSRFCheck: false,
      disableOriginCheck: false,
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      database: { generateId: () => ids.next() },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/oauth2/register') assertAllowedRegistration(ctx.body);
        // Só existe um recurso protegido: pedido sem `resource` (RFC 8707 §2 permite um padrão)
        // recebe o /mcp — senão o token sairia sem audiência e o /mcp o recusaria.
        if (ctx.path === '/oauth2/authorize' && ctx.query && !ctx.query.resource) {
          return { context: { query: { ...ctx.query, resource: mcpResource } } };
        }
        if (ctx.path === '/sign-in/email') {
          const email = bodyString(ctx.body, 'email')?.trim().toLowerCase() ?? '';
          const ip = ctx.headers?.get(CLIENT_IP_HEADER) ?? 'unknown';
          const decision = await rateLimiter.consume(
            `sign-in:${ip}:${sha256Hex(email)}`,
            SIGN_IN_RULE,
          );
          if (!decision.allowed) {
            throw new APIError(
              'TOO_MANY_REQUESTS',
              { code: 'TOO_MANY_ATTEMPTS', message: 'Muitas tentativas. Tente mais tarde.' },
              { 'Retry-After': String(decision.retryAfterSeconds ?? SIGN_IN_RULE.windowSeconds) },
            );
          }
        }
        if (ctx.path === '/sign-up/email') {
          const name = displayNameSchema.safeParse(bodyString(ctx.body, 'name') ?? '');
          if (!name.success) {
            throw new APIError('BAD_REQUEST', {
              code: 'INVALID_DISPLAY_NAME',
              message: 'Informe como quer ser chamado (1 a 60 caracteres).',
            });
          }
          const password = bodyString(ctx.body, 'password') ?? '';
          if (isCommonPassword(password)) {
            throw new APIError('BAD_REQUEST', {
              code: 'PASSWORD_TOO_COMMON',
              message: 'Essa senha é muito comum. Escolha outra.',
            });
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const inviteToken = bodyString(ctx?.body, 'inviteToken');
            if (!(await gate.isAllowed(user.email, inviteToken))) {
              throw new APIError('FORBIDDEN', {
                code: 'SIGNUP_NOT_ALLOWED',
                message: 'Cadastro fechado: use um convite válido ou fale com o administrador.',
              });
            }
            const displayName = displayNameSchema.parse(user.name);
            return { data: { ...user, name: displayName, email: user.email.toLowerCase() } };
          },
          after: async (user, ctx) => {
            // Categorias padrão pt-BR do novo usuário (idempotente; se falhar, o próximo
            // seed cobre — o cadastro em si não é desfeito).
            try {
              await deps.seedDefaultCategories.execute(
                { userId: user.id, householdIds: [] },
                { kind: 'personal', ownerId: user.id },
              );
            } catch (err) {
              deps.onError?.('Falha ao criar categorias padrão', err);
            }
            // Cadastro liberado por convite: entra no casal (se falhar — ex.: casal lotado —
            // a conta fica criada e o aceite pode ser refeito pela tela do convite).
            const inviteToken = bodyString(ctx?.body, 'inviteToken');
            if (inviteToken && deps.acceptInvite) {
              try {
                await deps.acceptInvite.execute(
                  { userId: user.id, householdIds: [] },
                  { token: inviteToken },
                );
              } catch (err) {
                deps.onError?.('Falha ao aceitar convite no cadastro', err);
              }
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
