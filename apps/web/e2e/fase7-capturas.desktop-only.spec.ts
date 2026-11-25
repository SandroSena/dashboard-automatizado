import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Capturas da Fase 7 ("Mês em foco", opção A) para a revisão de design, em
 * `docs/design/review/fase-7/` — 1440 e 360, claro e escuro, no 1º mês e com histórico. Só
 * roda pelo `e2e/fase7.config.ts` (API e banco próprios; ver o cabeçalho de lá).
 */
test.skip(!process.env.FASE7_CAPTURE, 'capturas da Fase 7 só com e2e/fase7.config.ts');
test.describe.configure({ mode: 'serial' });

const MODE = process.env.FASE7_MODE === 'primeiro-mes' ? 'primeiro-mes' : 'historico';
/**
 * `FASE7_P4=1`: só as capturas da P4 (variação da média por dia nos Destaques e régua com a parte
 * do casal), em `docs/design/review/p4/`.
 */
const P4 = Boolean(process.env.FASE7_P4);
const OUT = P4 ? '../../docs/design/review/p4' : '../../docs/design/review/fase-7';
const ORIGIN = 'http://localhost:5187';
const PASSWORD = 'senha-dev-financas';
const AUTH = { sandro: 'e2e/.auth/fase7-sandro.json' } as const;

type Theme = 'light' | 'dark';
const SIZES = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '360', width: 360, height: 760 },
] as const;
type Size = (typeof SIZES)[number];
const THEMES: Theme[] = ['light', 'dark'];
const themeName = { light: 'claro', dark: 'escuro' } as const;

function monthPlus(delta: number): string {
  const ym = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .slice(0, 7);
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(1200);
}

async function newPage(browser: Browser, size: Size, theme: Theme) {
  const context = await browser.newContext({
    storageState: AUTH.sandro,
    viewport: { width: size.width, height: size.height },
    colorScheme: theme,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    // Sem animação do Recharts (a captura de página inteira re-mede os gráficos).
    reducedMotion: 'reduce',
    ...(size.name === '360' ? { isMobile: true, hasTouch: true } : {}),
  });
  return { context, page: await context.newPage() };
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto(`${ORIGIN}/entrar`);
  await page.getByLabel('E-mail').fill('sandro@exemplo.com');
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/, Sandro/);
  // Dica "Monte o painel" já dispensada (como quem clica "Agora não").
  const res = await page.request.patch(`${ORIGIN}/api/me`, {
    data: { dashboardHintDismissed: true },
    headers: { origin: ORIGIN },
  });
  expect(res.ok()).toBeTruthy();
  await page.context().storageState({ path: AUTH.sandro });
  await page.close();
});

/**
 * No celular, `fullPage` deixa a barra fixa "Menu / Lançar" no meio da imagem: a janela cresce
 * até a altura da página antes da captura (mesmo recurso do spec do manual).
 */
async function growViewportToPage(page: Page, width: number) {
  let height = 0;
  for (let i = 0; i < 5; i++) {
    const next = await page.evaluate(() => document.documentElement.scrollHeight);
    if (next === height) break;
    height = next;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1800);
}

interface Screen {
  slug: string;
  path: string;
  sizes?: readonly Size['name'][];
  themes?: readonly Theme[];
  /** Antes de abrir a página (rotas simuladas, layout salvo). */
  before?: (page: Page) => Promise<void>;
  action?: (page: Page) => Promise<void>;
  /** Recorta um elemento em vez da página. */
  element?: (page: Page) => ReturnType<Page['locator']>;
}

const BOTH: readonly Size['name'][] = ['1440', '360'];

const common: Screen[] = [
  { slug: 'painel', path: '/' },
  { slug: 'casal', path: '/?escopo=casal' },
  {
    slug: 'dia-aberto',
    path: '/',
    themes: ['light'],
    action: async (page) => {
      const grid = page.getByRole('grid', { name: /Gasto por dia em/ });
      await grid.scrollIntoViewIfNeeded();
      await grid.getByRole('button', { name: /o maior do mês/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
];

const historyOnly: Screen[] = [
  { slug: 'mes-futuro', path: `/?mes=${monthPlus(2)}`, sizes: ['1440'], themes: ['light'] },
  {
    slug: 'regua-na-frente',
    path: '/',
    sizes: ['1440', '360'],
    before: async (page) => {
      await page.route('**/api/dashboard/summary?*', async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as { pace: Record<string, unknown> } & Record<
          string,
          unknown
        >;
        await route.fulfill({
          json: { ...body, pace: { ...body.pace, spentShare: 0.92, status: 'ahead' } },
        });
      });
    },
    element: (page) => page.getByTestId('month-ruler'),
  },
  {
    slug: 'selo-novo',
    path: '/',
    sizes: ['1440'],
    before: async (page) => {
      // Layout salvo antes da Fase 7: os blocos novos entram no fim com o selo.
      const res = await page.request.put(`${ORIGIN}/api/dashboard/layout`, {
        headers: { origin: ORIGIN },
        data: {
          context: 'personal',
          layout: {
            version: 1,
            widgets: [
              'summary',
              'evolution',
              'spending-by-category',
              'cash-flow',
              'top-expenses',
              'budget-vs-actual',
              'upcoming-installments',
            ].map((id) => ({ id, visible: true })),
          },
        },
      });
      expect(res.ok()).toBeTruthy();
    },
  },
  {
    slug: 'editar-painel-novo',
    path: '/',
    sizes: ['1440'],
    themes: ['light'],
    action: async (page) => {
      await page.getByRole('button', { name: 'Editar painel' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Editar painel' })).toBeVisible();
    },
  },
];

/** P4: Destaques (pessoal e casal) e a régua com a parte do casal, nos dois modos. */
const p4Common: Screen[] = [
  {
    slug: 'destaques',
    path: '/',
    element: (page) => page.getByRole('region', { name: 'Destaques', exact: true }),
  },
  {
    slug: 'casal-destaques',
    path: '/?escopo=casal',
    element: (page) => page.getByRole('region', { name: 'Destaques do casal' }),
  },
  {
    slug: 'consolidado-regua',
    path: '/?consolidado=true',
    element: (page) => page.getByTestId('month-ruler'),
  },
  { slug: 'consolidado-painel', path: '/?consolidado=true' },
];

/** "2026-11" → "2026-10". */
function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${String(y - 1)}-12` : `${String(y)}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Simula `daily.previousAverage` no casal (a API não compara quando o mês anterior foi o 1º de
 * uso — ADR 0025; o seed do casal começa em outubro): média anterior coerente com a razão.
 */
function householdAverage(changeRatio: number): Screen['before'] {
  return async (page) => {
    await page.route('**/api/dashboard/daily?*', async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as {
        context: string;
        month: string;
        averageDailyExpenseCents: number | null;
      } & Record<string, unknown>;
      const avg = body.averageDailyExpenseCents;
      await route.fulfill({
        json:
          body.context === 'household' && avg !== null
            ? {
                ...body,
                previousAverage: {
                  month: previousMonth(body.month),
                  averageDailyExpenseCents: Math.round(avg / (1 + changeRatio)),
                  changeRatio,
                },
              }
            : body,
      });
    });
  };
}

const p4HistoryOnly: Screen[] = [
  {
    slug: 'consolidado-regua-na-frente',
    path: '/?consolidado=true',
    before: async (page) => {
      await page.route('**/api/dashboard/consolidated?*', async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as { pace: Record<string, unknown> } & Record<
          string,
          unknown
        >;
        await route.fulfill({
          json: { ...body, pace: { ...body.pace, spentShare: 0.97, status: 'ahead' } },
        });
      });
    },
    element: (page) => page.getByTestId('month-ruler'),
  },
  {
    // O seed já sobe; aqui a média cai 4,8% (verde), com a média anterior coerente.
    slug: 'destaques-media-caindo',
    path: '/',
    before: async (page) => {
      await page.route('**/api/dashboard/daily?*', async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as {
          averageDailyExpenseCents: number | null;
          previousAverage: Record<string, unknown> | null;
        } & Record<string, unknown>;
        const avg = body.averageDailyExpenseCents;
        await route.fulfill({
          json:
            body.previousAverage && avg !== null
              ? {
                  ...body,
                  previousAverage: {
                    ...body.previousAverage,
                    changeRatio: -0.048,
                    averageDailyExpenseCents: Math.round(avg / 0.952),
                  },
                }
              : body,
        });
      });
    },
    element: (page) => page.getByRole('region', { name: 'Destaques', exact: true }),
  },
  {
    // Casal no 3º mês de uso (simulado): média caindo 12%.
    slug: 'casal-destaques-media-caindo',
    path: '/?escopo=casal',
    before: householdAverage(-0.12),
    element: (page) => page.getByRole('region', { name: 'Destaques do casal' }),
  },
  {
    // Casal (simulado): média 2,5 vezes a do mês anterior ("N vezes" a partir de +100%).
    slug: 'casal-destaques-vezes',
    path: '/?escopo=casal',
    before: householdAverage(1.5),
    element: (page) => page.getByRole('region', { name: 'Destaques do casal' }),
  },
  {
    // KPIs: gasto 2,5 vezes o do mês anterior (simulado) → "2,5 vezes o valor de out/26".
    slug: 'kpis-vezes',
    path: '/',
    before: async (page) => {
      await page.route('**/api/dashboard/summary?*', async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as { change: Record<string, unknown> } & Record<
          string,
          unknown
        >;
        await route.fulfill({ json: { ...body, change: { ...body.change, expenseRatio: 1.5 } } });
      });
    },
    element: (page) => page.getByLabel('Resumo do mês', { exact: true }),
  },
];

const SCREENS = P4
  ? MODE === 'historico'
    ? [...p4Common, ...p4HistoryOnly]
    : p4Common
  : MODE === 'historico'
    ? [...common, ...historyOnly]
    : common;

for (const s of SCREENS) {
  for (const size of SIZES.filter((x) => (s.sizes ?? BOTH).includes(x.name))) {
    for (const theme of s.themes ?? THEMES) {
      test(`${MODE} ${s.slug} ${size.name} ${theme}`, async ({ browser }) => {
        const { context, page } = await newPage(browser, size, theme);
        if (s.before) await s.before(page);
        await page.goto(s.path);
        await settle(page);
        if (s.action) {
          await s.action(page);
          await page.waitForTimeout(700);
        }
        const file = `${OUT}/${MODE}-${s.slug}-${size.name}-${themeName[theme]}.png`;
        if (s.element) await s.element(page).screenshot({ path: file });
        else if (!s.action && size.name === '360') {
          await growViewportToPage(page, size.width);
          await page.screenshot({ path: file });
        } else await page.screenshot({ path: file, fullPage: !s.action });
        await context.close();
      });
    }
  }
}
