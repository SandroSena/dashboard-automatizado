import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas da escolha "Aplicar as alterações em" (editar parcelas em lote) para a revisão de
 * design, em `docs/design/review/editar-parcelas/` (1440 claro e 360 escuro). Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop editar-parcelas-capturas`.
 * Usa o "Seguro do carro" do seed (10x), sem salvar nada.
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = '../../docs/design/review/editar-parcelas';

const SHOTS = [
  { size: '1440', width: 1440, height: 1000, theme: 'light' },
  { size: '360', width: 360, height: 760, theme: 'dark' },
] as const;
const themeName = { light: 'claro', dark: 'escuro' } as const;

const STATES: { slug: string; action: (page: Page) => Promise<void> }[] = [
  { slug: 'escolha-padrao', action: async () => {} },
  {
    slug: 'escolha-todas',
    action: async (page) => {
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await editor.getByText('Todas as parcelas da compra').click();
    },
  },
  {
    slug: 'escolha-bloqueada',
    action: async (page) => {
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await editor.getByLabel('Valor').fill('350,00');
    },
  },
];

for (const shot of SHOTS) {
  for (const s of STATES) {
    test(`${s.slug} ${shot.size} ${shot.theme}`, async ({ browser }) => {
      const context = await browser.newContext({
        storageState: SANDRO,
        viewport: { width: shot.width, height: shot.height },
        colorScheme: shot.theme,
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo',
        reducedMotion: 'reduce',
        ...(shot.size === '360' ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.goto('/lancamentos?parcelados=true&ver=dia');
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      const group = editor.getByRole('group', { name: 'Aplicar as alterações em' });
      await expect(group).toBeVisible();
      await page.waitForLoadState('networkidle');
      await s.action(page);
      await editor.getByRole('button', { name: /^Salvar/ }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${OUT}/${s.slug}-${shot.size}-${themeName[shot.theme]}.png` });
      await context.close();
    });
  }
}
