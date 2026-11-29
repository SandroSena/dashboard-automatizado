import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas do layout padrão do painel (pessoal e casal) para comparar antes/depois. Força o
 * layout "nunca salvo" interceptando `GET /api/dashboard/layout` (não mexe no banco). Só roda
 * com `CAPTURE_LAYOUT=<pasta>`:
 *
 *   CAPTURE_LAYOUT=depois pnpm --filter @repo/web test:e2e --project=desktop layout-padrao
 */
const DIR = process.env.CAPTURE_LAYOUT;
test.skip(!DIR, 'capturas só com CAPTURE_LAYOUT=<pasta>');
test.describe.configure({ mode: 'serial' });

const OUT = `../../docs/design/review/layout-padrao/${DIR ?? ''}`;

async function forceDefaultLayout(page: Page) {
  await page.route('**/api/dashboard/layout?**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as Record<string, unknown>;
    await route.fulfill({
      response: res,
      json: { ...body, layout: null, updatedAt: null, newWidgetIds: [] },
    });
  });
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('[data-entering]')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(800);
}

const SHOTS = [
  { slug: 'pessoal', path: '/', width: 1440, height: 1000 },
  { slug: 'casal', path: '/?escopo=casal', width: 1440, height: 1000 },
  { slug: 'pessoal', path: '/', width: 360, height: 760 },
] as const;

for (const shot of SHOTS) {
  test(`${shot.slug} ${String(shot.width)}`, async ({ browser }) => {
    const mobile = shot.width < 640;
    const context = await browser.newContext({
      storageState: SANDRO,
      viewport: { width: shot.width, height: shot.height },
      colorScheme: 'light',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      ...(mobile ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    await forceDefaultLayout(page);
    await page.goto(shot.path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await settle(page);
    if (mobile) {
      let height = 0;
      for (let i = 0; i < 5; i++) {
        const next = await page.evaluate(() => document.documentElement.scrollHeight);
        if (next === height) break;
        height = next;
        await page.setViewportSize({ width: shot.width, height });
        await page.waitForTimeout(800);
      }
    }
    await page.screenshot({
      path: `${OUT}/${shot.slug}-${String(shot.width)}.png`,
      fullPage: true,
    });
    await context.close();
  });
}
