import { defineConfig } from 'drizzle-kit';

/**
 * Só `generate` é usado (gera o SQL de "up" para revisão). Aplicar/reverter é com o nosso
 * runner (`pnpm --filter @repo/api db:migrate` / `db:rollback`), que também roda os _down_.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infra/db/schema/index.ts',
  out: './src/infra/db/migrations',
  strict: true,
  verbose: true,
});
