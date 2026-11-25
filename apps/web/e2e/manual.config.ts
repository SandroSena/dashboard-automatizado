import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { manualDbEnv } from './manual-db.ts';

/**
 * Capturas do manual (`docs/manual/capturas.md`, "Capturas do app que faltam"):
 * `pnpm --filter @repo/web capture:manual`.
 *
 * Isolado do E2E normal: sobe API (:3000) e web (:5173) **próprias** apontando para o banco
 * descartável `finance_manual` (recriado com migrações + seed antes da API subir e apagado no
 * fim). `reuseExistingServer: false` — se `pnpm dev` estiver no ar, a rodada falha em vez de
 * capturar (e destruir dados) no banco de dev. Saída em `docs/manual/capturas/`.
 */
process.env.CAPTURE_MANUAL ??= '1';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export default defineConfig({
  testDir: '.',
  testMatch: /manual\.desktop-only\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list']],
  globalTeardown: './manual-db.ts',
  use: {
    baseURL: 'http://localhost:5173',
    channel: 'msedge',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      // Sem `tsx watch`: lançado pelo Playwright no Windows, o modo watch não chega a escutar.
      command:
        'node apps/web/e2e/manual-db.ts reset && pnpm --filter @repo/api exec tsx src/server.ts',
      cwd: ROOT,
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: false,
      timeout: 240_000,
      env: { ...manualDbEnv, PORT: '3000', BETTER_AUTH_URL: 'http://localhost:5173' },
    },
    {
      command: 'pnpm --filter @repo/web dev',
      cwd: ROOT,
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
