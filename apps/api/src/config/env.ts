import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter((v) => v.length > 0),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  /** Conexão da API: papel SEM BYPASSRLS (membro de `financas_app`). */
  DATABASE_URL: z.url(),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET precisa de ao menos 32 caracteres'),
  /** Origem pública do app (web e API na mesma origem, ADR 0016). */
  BETTER_AUTH_URL: z.url(),
  SIGNUP_ALLOWLIST: csv,
  /** `true` atrás de proxy confiável (Vercel) para usar o IP real do cliente. */
  TRUST_PROXY: z.stringbool().default(false),
});

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly isProduction: boolean;
  readonly port: number;
  readonly logLevel: string;
  readonly databaseUrl: string;
  readonly dbPoolMax: number;
  readonly auth: {
    readonly secret: string;
    /** Origem pública, ex.: `http://localhost:5173`. */
    readonly baseUrl: string;
    readonly signupAllowlist: readonly string[];
  };
  readonly trustProxy: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida — ${issues}`);
  }
  const e = parsed.data;
  return {
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    port: e.PORT,
    logLevel: e.LOG_LEVEL ?? (e.NODE_ENV === 'test' ? 'silent' : 'info'),
    databaseUrl: e.DATABASE_URL,
    dbPoolMax: e.DB_POOL_MAX,
    auth: {
      secret: e.BETTER_AUTH_SECRET,
      baseUrl: new URL(e.BETTER_AUTH_URL).origin,
      signupAllowlist: e.SIGNUP_ALLOWLIST,
    },
    trustProxy: e.TRUST_PROXY,
  };
}

/** Carrega o `.env` da raiz do monorepo, se existir (variáveis já definidas prevalecem). */
export function loadDotEnv(): void {
  const path = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

const cleanupEnvSchema = z.object({ DATABASE_URL: z.url() });

/**
 * Configuração da limpeza agendada (`api/cleanup`, `pnpm db:cleanup` — ADR 0023): só a conexão
 * da API (papel sem BYPASSRLS, que tem EXECUTE em `app.cleanup_expired()`).
 */
export function loadCleanupConfig(env: NodeJS.ProcessEnv = process.env): { databaseUrl: string } {
  const parsed = cleanupEnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida — ${issues}`);
  }
  return { databaseUrl: parsed.data.DATABASE_URL };
}
