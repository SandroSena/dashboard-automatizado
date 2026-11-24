/**
 * Better Auth (ADR 0004): e-mail + senha com argon2id, sessão em cookie httpOnly/secure(prod)/
 * sameSite=lax, checagem de Origin, rate limit no banco, cadastro fechado e `display_name`
 * obrigatório. Montado no Fastify em `/api/auth/*` (ver interfaces/http/auth.routes.ts).
 *
 * Fase 4: plugin OAuth/MCP entra em `plugins` + nova migração com as tabelas dele.
 */
import { displayNameSchema } from '@repo/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import type { RateLimiter, Clock, IdGenerator } from '../../application/ports/system.js';
import type { AcceptInvite } from '../../application/use-cases/households/accept-invite.js';
import type { SeedDefaultCategories } from '../../application/use-cases/seed-default-categories.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../db/client.js';
import { accounts, rateLimits, sessions, users, verifications } from '../db/schema/index.js';
import { hashPassword, isCommonPassword, verifyPassword } from './password.js';
import { SignupGate, sha256Hex } from './signup-gate.js';

/** Header interno com o IP do cliente, definido pela ponte Fastify (nunca pelo cliente). */
export const CLIENT_IP_HEADER = 'x-financas-client-ip';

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
}

const bodyString = (body: unknown, key: string): string | undefined => {
  if (typeof body !== 'object' || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
};

export function createAuth(deps: AuthDeps) {
  const { config, db, ids, clock, rateLimiter } = deps;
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
      },
    }),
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
