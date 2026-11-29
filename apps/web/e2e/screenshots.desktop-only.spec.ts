import { expect, test, type Page } from '@playwright/test';
import { LAURA, openLaunch, SANDRO } from './helpers';

/**
 * Capturas para a revisão de design (apps/web/e2e/.capturas/fase-3, fora do git). Só roda com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop screenshots`.
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = 'e2e/.capturas/fase-3';

type Theme = 'light' | 'dark';
const SIZES = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile-360', width: 360, height: 760 },
] as const;
const THEMES: Theme[] = ['light', 'dark'];
const themeName = { light: 'claro', dark: 'escuro' } as const;

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, {
    timeout: 10_000,
  });
  // Animações do Recharts (barras crescem) terminam antes da captura.
  await page.waitForTimeout(1800);
}

const SCREENS: {
  slug: string;
  path: string;
  user?: string;
  action?: (page: Page) => Promise<void>;
}[] = [
  { slug: 'visao-geral', path: '/' },
  { slug: 'visao-geral-consolidado', path: '/?consolidado=true' },
  { slug: 'espaco-do-casal', path: '/?escopo=casal' },
  { slug: 'espaco-do-casal-laura', path: '/?escopo=casal', user: LAURA },
  { slug: 'lancamentos', path: '/lancamentos?mes=2026-11' },
  {
    slug: 'lancar',
    path: '/',
    action: async (page) => {
      await openLaunch(page);
    },
  },
  {
    slug: 'editar-lancamento',
    path: '/lancamentos?mes=2026-11&q=Seguro',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      await expect(page.getByRole('dialog', { name: 'Editar lançamento' })).toBeVisible();
    },
  },
  {
    slug: 'registrar-acerto',
    path: '/?escopo=casal',
    action: async (page) => {
      await page.getByRole('button', { name: 'Registrar acerto', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Registrar acerto' })).toBeVisible();
    },
  },
  {
    slug: 'sair-do-casal-bloqueado',
    path: '/?escopo=casal',
    action: async (page) => {
      // Saldo pendente: "Sair do casal" fica bloqueado com o motivo e o atalho para o acerto.
      const leave = page.getByRole('button', { name: 'Sair do casal' });
      await expect(leave).toHaveAttribute('aria-disabled', 'true');
      await leave.scrollIntoViewIfNeeded();
    },
  },
  { slug: 'orcamentos', path: '/orcamentos' },
  { slug: 'categorias', path: '/categorias?arquivadas=true' },
  { slug: 'claude-conexoes-e-tokens', path: '/preferencias/claude' },
  { slug: 'preferencias', path: '/preferencias' },
];

for (const s of SCREENS) {
  for (const size of SIZES) {
    for (const theme of THEMES) {
      test(`${s.slug} ${size.name} ${theme}`, async ({ browser }) => {
        const context = await browser.newContext({
          storageState: s.user ?? SANDRO,
          viewport: { width: size.width, height: size.height },
          colorScheme: theme,
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          ...(size.name === 'mobile-360' ? { isMobile: true, hasTouch: true } : {}),
        });
        const page = await context.newPage();
        await page.goto(s.path);
        await settle(page);
        if (s.action) {
          await s.action(page);
          await page.waitForTimeout(500);
        }
        await page.screenshot({
          path: `${OUT}/${s.slug}-${size.name}-${themeName[theme]}.png`,
          fullPage: !s.action,
        });
        await context.close();
      });
    }
  }
}
