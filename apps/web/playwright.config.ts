import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (Fase 3: login, lançar, editar/excluir, casal, acerto, breakpoint 1440). Usa o Edge
 * instalado (`channel: 'msedge'`) para não baixar navegadores. Requer `pnpm db:up` + migrate +
 * seed; sobe API (:3000) e web (:5173) se ainda não estiverem no ar. O projeto `setup` entra uma
 * vez com Sandro e Laura (o login tem rate limit) e salva as sessões em `e2e/.auth/`.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // Um por vez: os fluxos mexem no mesmo banco de dev (totais do Sandro e saldo do casal).
  workers: 1,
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
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { channel: 'msedge' } },
    {
      name: 'desktop',
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Edge'],
        channel: 'msedge',
        viewport: { width: 1500, height: 1000 },
      },
    },
    {
      name: 'mobile-360',
      dependencies: ['setup'],
      testIgnore: /desktop-only/,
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
      timeout: 180_000,
    },
    {
      command: 'pnpm --filter @repo/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
