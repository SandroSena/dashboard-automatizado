/** Checagens das URLs de produção usadas por `db:*:prod` (ADR 0020). */

export type Env = Readonly<Record<string, string | undefined>>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Defina ${name} (veja .env.example)`);
  return value;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Checagens de produção: nada de banco local, TLS obrigatório, migrador direto, senha forte. */
export function assertProductionUrls(env: Env): void {
  const migrator = new URL(required(env, 'DATABASE_URL_MIGRATOR'));
  const app = new URL(required(env, 'DATABASE_URL'));
  for (const [name, url] of [
    ['DATABASE_URL_MIGRATOR', migrator],
    ['DATABASE_URL', app],
  ] as const) {
    if (LOCAL_HOSTS.has(url.hostname)) throw new Error(`${name} aponta para banco local`);
    const ssl = url.searchParams.get('sslmode');
    if (!ssl || !['require', 'verify-ca', 'verify-full'].includes(ssl)) {
      throw new Error(`${name} precisa de sslmode=require (ou verify-full)`);
    }
  }
  // PgBouncer em modo transação não serve para migrações (DDL longa, CONCURRENTLY, sessão).
  if (migrator.hostname.includes('-pooler')) {
    throw new Error('DATABASE_URL_MIGRATOR deve ser a URL direta (sem "-pooler") do papel dono');
  }
  if (decodeURIComponent(app.password).length < 24) {
    throw new Error('A senha do papel da API (DATABASE_URL) deve ter ao menos 24 caracteres');
  }
}
