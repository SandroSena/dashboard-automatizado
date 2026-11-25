import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { fase7DbEnv } from './fase7-db.ts';

/**
 * Capturas da Fase 7 para a revisão de design (`docs/design/review/fase-7/`), isoladas do E2E e
 * do `pnpm dev`: API própria em :3107 no banco descartável `finance_fase7` e web própria em
 * :5187 (o Vite repassa `/api` para :3107 via `FINANCAS_API_ORIGIN`). Rodar duas vezes:
 *
 *   FASE7_MODE=primeiro-mes pnpm --filter @repo/web exec playwright test -c e2e/fase7.config.ts
 *   FASE7_MODE=historico    pnpm --filter @repo/web exec playwright test -c e2e/fase7.config.ts
 *
 * Com `FASE7_P4=1`, só as capturas da P4 (Destaques e régua com a parte do casal), em
 * `docs/design/review/p4/`.
 *
 * Os servidores são encerrados pelo Playwright no fim; o banco é apagado (`globalTeardown`).
 */
process.env.FASE7_CAPTURE ??= '1';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const FASE7_WEB = 'http://localhost:5187';
const API_PORT = '3107';

export default defineConfig({
  testDir: '.',
  testMatch: /fase7-capturas\.desktop-only\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [['list']],
  globalTeardown: './fase7-db.ts',
  use: {
    baseURL: FASE7_WEB,
    channel: 'msedge',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `node apps/web/e2e/fase7-db.ts reset && pnpm --filter @repo/api exec tsx src/server.ts`,
      cwd: ROOT,
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { ...fase7DbEnv, PORT: API_PORT, BETTER_AUTH_URL: FASE7_WEB },
    },
    {
      command: 'pnpm --filter @repo/web exec vite --port 5187 --strictPort',
      cwd: ROOT,
      url: FASE7_WEB,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { FINANCAS_API_ORIGIN: `http://localhost:${API_PORT}` },
    },
  ],
});
