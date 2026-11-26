import { expect, test, type Browser, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas do redesenho premium, Fase 2 (Painel) para a revisão de design, em
 * `docs/design/review/premium-fase-2/`: painel pessoal 1440 e 360, claro e escuro, e o painel do
 * casal 1440 escuro. Usa o banco de dev com o seed (`pnpm db:up && pnpm db:migrate && pnpm
 * db:seed`). Só roda com `CAPTURE_PREMIUM=1`:
 *
 *   CAPTURE_PREMIUM=1 pnpm --filter @repo/web test:e2e --project=desktop premium-fase2
 */
test.skip(!process.env.CAPTURE_PREMIUM, 'capturas só com CAPTURE_PREMIUM=1');
test.describe.configure({ mode: 'serial' });

const OUT = '../../docs/design/review/premium-fase-2';

type Theme = 'light' | 'dark';
const themeName = { light: 'claro', dark: 'escuro' } as const;
const SIZES = {
  '1440': { width: 1440, height: 1000 },
  '360': { width: 360, height: 760 },
} as const;
type SizeName = keyof typeof SIZES;

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, { timeout: 15_000 });
  // A entrada do 1º carregamento (≈ 1s) termina antes da captura.
  await expect(page.locator('[data-entering]')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(800);
}

async function newPage(browser: Browser, size: SizeName, theme: Theme) {
  const context = await browser.newContext({
    storageState: SANDRO,
    viewport: SIZES[size],
    colorScheme: theme,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    ...(size === '360' ? { isMobile: true, hasTouch: true } : {}),
  });
  return { context, page: await context.newPage() };
}

/** No celular, a página inteira sem a barra fixa no meio: a janela cresce até a página. */
async function growViewportToPage(page: Page, width: number) {
  let height = 0;
  for (let i = 0; i < 5; i++) {
    const next = await page.evaluate(() => document.documentElement.scrollHeight);
    if (next === height) break;
    height = next;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(800);
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
}

const SHOTS: {
  slug: string;
  path: string;
  size: SizeName;
  theme: Theme;
  /** Recorta um bloco em vez da página inteira. */
  element?: (page: Page) => ReturnType<Page['locator']>;
}[] = [
  { slug: 'painel', path: '/', size: '1440', theme: 'light' },
  { slug: 'painel', path: '/', size: '1440', theme: 'dark' },
  { slug: 'painel', path: '/', size: '360', theme: 'light' },
  { slug: 'painel', path: '/', size: '360', theme: 'dark' },
  { slug: 'casal', path: '/?escopo=casal', size: '1440', theme: 'dark' },
  // Setembro no seed: mês sem receita, saldo negativo e sem orçamento (vazio compacto).
  { slug: 'setembro', path: '/?mes=2026-09', size: '1440', theme: 'light' },
  { slug: 'setembro', path: '/?mes=2026-09', size: '1440', theme: 'dark' },
  {
    slug: 'evolucao',
    path: '/',
    size: '1440',
    theme: 'dark',
    element: (page) => page.getByRole('figure', { name: 'Evolução mensal' }),
  },
];

for (const shot of SHOTS) {
  test(`${shot.slug} ${shot.size} ${themeName[shot.theme]}${shot.element ? ' (recorte)' : ''}`, async ({
    browser,
  }) => {
    const { context, page } = await newPage(browser, shot.size, shot.theme);
    await page.goto(shot.path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await settle(page);
    if (shot.element) {
      await shot
        .element(page)
        .screenshot({ path: `${OUT}/${shot.slug}-${themeName[shot.theme]}.png` });
    } else {
      if (shot.size === '360') await growViewportToPage(page, SIZES['360'].width);
      await page.screenshot({
        path: `${OUT}/${shot.slug}-${shot.size}-${themeName[shot.theme]}.png`,
        fullPage: true,
      });
    }
    await context.close();
  });
}
