import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { LAURA, SANDRO } from './helpers';

/**
 * Capturas do redesenho premium, Fase 3 (demais telas) para a revisão de design, em
 * `docs/design/review/premium-fase-3/`: Lançamentos, Casal, Entrar, Criar conta, Autorizar,
 * Orçamentos, Categorias e Preferências em 1440 e 360, claro e escuro; o casal visto pela Laura
 * ("Você deve…"); o cabeçalho em 1024 e 1280; e Lançamentos rolado (cabeçalho do dia fixo e o
 * fio do cabeçalho). Usa o banco de dev com o seed. Só roda com `CAPTURE_PREMIUM=1`:
 *
 *   CAPTURE_PREMIUM=1 pnpm --filter @repo/web test:e2e --project=desktop premium-fase3
 *
 * Autorizar registra um cliente OAuth "Claude" (callback do claude.ai) e abre pedidos pendentes,
 * que expiram sozinhos em 10 minutos (a limpeza diária apaga).
 */
test.skip(!process.env.CAPTURE_PREMIUM, 'capturas só com CAPTURE_PREMIUM=1');
test.describe.configure({ mode: 'serial' });

const OUT = '../../docs/design/review/premium-fase-3';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

type Theme = 'light' | 'dark';
const themeName = { light: 'claro', dark: 'escuro' } as const;
const SIZES = {
  '1440': { width: 1440, height: 1000 },
  '1280': { width: 1280, height: 800 },
  '1024': { width: 1024, height: 768 },
  '360': { width: 360, height: 760 },
} as const;
type SizeName = keyof typeof SIZES;
type Who = 'sandro' | 'laura' | 'anon';

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  // A dica "Monte o painel do seu jeito" (1ª visita de quem nunca a viu) sai da frente: "Agora
  // não" guarda na conta que ela já foi vista.
  const later = page.getByRole('button', { name: 'Agora não' });
  if (await later.isVisible()) {
    await later.click();
    await page.waitForTimeout(400);
  }
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, { timeout: 15_000 });
  // Entradas (painel na 1ª carga da sessão; telas de entrada a cada abertura) terminam antes.
  await expect(page.locator('[data-entering]')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(800);
}

async function newPage(browser: Browser, size: SizeName, theme: Theme, who: Who) {
  const context = await browser.newContext({
    storageState:
      who === 'sandro' ? SANDRO : who === 'laura' ? LAURA : { cookies: [], origins: [] },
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

let clientId: string | undefined;

/** URL de um pedido de autorização novo (cada abertura consome o seu). */
async function authorizeUrl(page: Page): Promise<string> {
  if (!clientId) {
    const reg = await page.request.post('/api/auth/oauth2/register', {
      headers: { origin: 'http://localhost:5173' },
      data: {
        client_name: 'Claude',
        redirect_uris: [CALLBACK],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      },
    });
    expect(reg.ok(), `${String(reg.status())} ${await reg.text()}`).toBeTruthy();
    clientId = ((await reg.json()) as { client_id: string }).client_id;
  }
  const challenge = createHash('sha256')
    .update(randomBytes(32).toString('base64url'))
    .digest()
    .toString('base64url');
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    scope: 'mcp:read mcp:write offline_access',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'captura',
    resource: 'http://localhost:5173/mcp',
  });
  return `/api/auth/oauth2/authorize?${params.toString()}`;
}

interface Screen {
  slug: string;
  path: string | ((page: Page) => Promise<string>);
  who: Who;
  heading: string | RegExp;
}

const SCREENS: Screen[] = [
  { slug: 'lancamentos', path: '/lancamentos', who: 'sandro', heading: 'Lançamentos' },
  { slug: 'casal', path: '/?escopo=casal', who: 'sandro', heading: 'Espaço do casal' },
  { slug: 'entrar', path: '/entrar', who: 'anon', heading: 'Entrar' },
  { slug: 'criar-conta', path: '/criar-conta', who: 'anon', heading: 'Criar conta' },
  { slug: 'autorizar', path: authorizeUrl, who: 'sandro', heading: /^Conectar Claude/ },
  { slug: 'orcamentos', path: '/orcamentos', who: 'sandro', heading: 'Orçamentos' },
  { slug: 'categorias', path: '/categorias', who: 'sandro', heading: 'Categorias' },
  { slug: 'preferencias', path: '/preferencias', who: 'sandro', heading: 'Preferências' },
];

for (const screen of SCREENS) {
  for (const size of ['1440', '360'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${screen.slug} ${size} ${themeName[theme]}`, async ({ browser }) => {
        const { context, page } = await newPage(browser, size, theme, screen.who);
        const path = typeof screen.path === 'string' ? screen.path : await screen.path(page);
        await page.goto(path);
        await expect(
          page.getByRole('heading', { level: 1, name: screen.heading }).first(),
        ).toBeVisible();
        await settle(page);
        if (size === '360') await growViewportToPage(page, SIZES['360'].width);
        await page.screenshot({
          path: `${OUT}/${screen.slug}-${size}-${themeName[theme]}.png`,
          fullPage: true,
        });
        await context.close();
      });
    }
  }
}

for (const theme of ['light', 'dark'] as const) {
  test(`casal pela Laura ("Você deve…") 1440 ${themeName[theme]}`, async ({ browser }) => {
    const { context, page } = await newPage(browser, '1440', theme, 'laura');
    await page.goto('/?escopo=casal');
    await expect(page.getByRole('heading', { level: 1, name: 'Espaço do casal' })).toBeVisible();
    await settle(page);
    await page.screenshot({
      path: `${OUT}/casal-laura-1440-${themeName[theme]}.png`,
      fullPage: true,
    });
    await context.close();
  });
}

for (const size of ['1024', '1280'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`cabeçalho ${size} ${themeName[theme]}`, async ({ browser }) => {
      const { context, page } = await newPage(browser, size, theme, 'sandro');
      await page.goto('/lancamentos');
      await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: `${OUT}/cabecalho-${size}-${themeName[theme]}.png`,
        clip: { x: 0, y: 0, width: SIZES[size].width, height: 140 },
      });
      await context.close();
    });
  }
}

test('lançamentos rolado 1440 claro (dia fixo e fio do cabeçalho)', async ({ browser }) => {
  const { context, page } = await newPage(browser, '1440', 'light', 'sandro');
  await page.goto('/lancamentos');
  await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible();
  await settle(page);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/lancamentos-rolando-1440-claro.png` });
  await context.close();
});

// Ajustes do parecer da Fase 3 (B1, S4): erro de credencial e "Só parcelados".
for (const theme of ['light', 'dark'] as const) {
  test(`entrar com erro 1440 ${themeName[theme]}`, async ({ browser }) => {
    const { context, page } = await newPage(browser, '1440', theme, 'anon');
    await page.goto('/entrar');
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    await settle(page);
    // E-mail que não existe: não gasta o limite de tentativas do Sandro nem da Laura.
    await page.getByLabel('E-mail').fill(`ninguem-${String(Date.now())}@exemplo.com`);
    await page.getByLabel('Senha', { exact: true }).fill('senha-errada-123');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    // Depois do erro, o botão volta a "Entrar" e aceita outra tentativa.
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/entrar-erro-1440-${themeName[theme]}.png` });
    await context.close();
  });
}

test('lançamentos só parcelados 1440 claro', async ({ browser }) => {
  const { context, page } = await newPage(browser, '1440', 'light', 'sandro');
  await page.goto('/lancamentos?parcelados=true');
  await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Agrupar por' })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/lancamentos-parcelados-1440-claro.png`, fullPage: true });
  await context.close();
});
