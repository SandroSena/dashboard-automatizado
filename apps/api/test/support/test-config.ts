import { loadConfig, type AppConfig } from '../../src/config/env.js';

/** Banco de teste (docker compose `postgres-test`, porta 5433, tmpfs — ADR 0014). */
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ??
  'postgres://financas_api:financas_api@localhost:5433/finance_test';
export const TEST_DATABASE_URL_MIGRATOR =
  process.env.DATABASE_URL_TEST_MIGRATOR ??
  'postgres://finance:finance@localhost:5433/finance_test';

export const TEST_ORIGIN = 'http://localhost:5173';

export function testConfig(overrides: Partial<Record<string, string>> = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0123456789',
    BETTER_AUTH_URL: TEST_ORIGIN,
    SIGNUP_ALLOWLIST: 'sandro@exemplo.com,laura@exemplo.com,ana@exemplo.com,bruno@exemplo.com',
    ...overrides,
  });
}
