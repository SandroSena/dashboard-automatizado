import { defineConfig } from 'vitest/config';

/**
 * Integração contra o Postgres de teste (porta 5433). Pré-requisito: `pnpm db:up`.
 * Arquivos em série: todos compartilham o mesmo banco e cada teste começa com truncate.
 */
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['test/integration/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
