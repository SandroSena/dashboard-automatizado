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
/**
 * Portas próprias (Fase 7): não disputa a :3000/:5173 com o `pnpm dev` nem com outra API no ar.
 * `MANUAL_MODE=primeiro-mes` recria o banco só com o mês corrente (ver `manual-db.ts`).
 */
export const MANUAL_WEB = 'http://localhost:5188';
const API_PORT = '3108';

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
    baseURL: MANUAL_WEB,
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
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { ...manualDbEnv, PORT: API_PORT, BETTER_AUTH_URL: MANUAL_WEB },
    },
    {
      command: 'pnpm --filter @repo/web exec vite --port 5188 --strictPort',
      cwd: ROOT,
      url: MANUAL_WEB,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { FINANCAS_API_ORIGIN: `http://localhost:${API_PORT}` },
    },
  ],
});
