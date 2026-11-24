import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (Fase 3: login, lançar, filtrar, Pessoal/Casal, acertar contas). Usa o Edge instalado
 * (`channel: 'msedge'`) para não baixar navegadores. Requer `pnpm db:up` + migrate + seed; sobe
 * API (:3000) e web (:5173) se ainda não estiverem no ar.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    {
      name: 'mobile-360',
      use: {
        channel: 'msedge',
        viewport: { width: 360, height: 760 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @repo/api dev',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @repo/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
