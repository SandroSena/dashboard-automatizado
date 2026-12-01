import { expect, test, type Browser, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas da foto de perfil para a revisão de design, em `apps/web/e2e/.capturas/foto-perfil/`
 * (fora do git): Preferências sem e com foto (1440 e 360, claro e escuro) e o menu da conta com
 * foto (dropdown no 1440, folha no 360). Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop foto-perfil-capturas`.
 * A foto é o PNG fictício de `e2e/fixtures/` (paisagem gerada, nenhuma pessoa). Termina sem foto.
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = 'e2e/.capturas/foto-perfil';
const PHOTO = 'e2e/fixtures/foto-perfil.png';

const SHOTS = [
  { size: '1440', width: 1440, height: 1000, theme: 'light' },
  { size: '1440', width: 1440, height: 1000, theme: 'dark' },
  { size: '360', width: 360, height: 760, theme: 'light' },
  { size: '360', width: 360, height: 760, theme: 'dark' },
] as const;
type Shot = (typeof SHOTS)[number];
const themeName = { light: 'claro', dark: 'escuro' } as const;

async function open(browser: Browser, shot: Shot) {
  const context = await browser.newContext({
    storageState: SANDRO,
    viewport: { width: shot.width, height: shot.height },
    colorScheme: shot.theme,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    ...(shot.size === '360' ? { isMobile: true, hasTouch: true } : {}),
  });
  return { context, page: await context.newPage() };
}

const removeButton = (page: Page) => page.getByRole('button', { name: 'Remover', exact: true });

async function gotoPreferences(page: Page) {
  await page.goto('/preferencias');
  await expect(page.getByRole('button', { name: /Trocar foto/ })).toBeVisible();
}

/** A seção Conta (foto + nome) no topo da captura de tela cheia da viewport. */
async function snapAccount(page: Page, slug: string, shot: Shot) {
  await page.evaluate(() => {
    const el = document.querySelector('main [data-avatar]')?.closest('section');
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 96);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${slug}-${shot.size}-${themeName[shot.theme]}.png` });
}

for (const shot of SHOTS) {
  test(`foto de perfil ${shot.size} ${shot.theme}`, async ({ browser }) => {
    const { context, page } = await open(browser, shot);
    await gotoPreferences(page);
    if (await removeButton(page).isVisible()) {
      await removeButton(page).click();
      await expect(removeButton(page)).toBeHidden();
      await gotoPreferences(page);
    }
    await snapAccount(page, 'preferencias-sem-foto', shot);

    await page.getByLabel('Escolher foto de perfil').setInputFiles(PHOTO);
    await expect(removeButton(page)).toBeVisible();
    await gotoPreferences(page);
    await expect(page.locator('[data-avatar] img[data-state="loaded"]').first()).toBeVisible();
    await snapAccount(page, 'preferencias-com-foto', shot);

    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.getByRole('button', { name: 'Conta de Sandro' }).click();
    await expect(
      page.getByRole('menu').or(page.getByRole('dialog', { name: 'Conta' })),
    ).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${OUT}/menu-conta-com-foto-${shot.size}-${themeName[shot.theme]}.png`,
    });
    await page.keyboard.press('Escape');

    await removeButton(page).click();
    await expect(removeButton(page)).toBeHidden();
    await context.close();
  });
}
