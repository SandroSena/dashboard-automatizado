import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas da Fase 6 (parcelas e meses futuros) para a revisão de design, em
 * `docs/design/review/fase-6/` (1440 e 360, claro e escuro). Só roda com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop fase6-capturas`.
 *
 * Cria uma compra do casal ("E2E Sofá", 6x, paga pela Laura) para o casal num mês futuro e
 * apaga no fim. A tela "sair do casal com despesas futuras" usa o 409 simulado (com o saldo do
 * seed pendente, o botão fica bloqueado antes de chegar à API).
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = '../../docs/design/review/fase-6';
const ORIGIN = 'http://localhost:5173';

type Theme = 'light' | 'dark';
const SIZES = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '360', width: 360, height: 760 },
] as const;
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
  ).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(1500);
}

interface Me {
  id: string;
  households: { id: string; members: { userId: string; isCurrentUser: boolean }[] }[];
}

let sofaGroup = '';
let sofaParcel = '';
let seguroGroup = '';
let householdId = '';

async function api(playwright: {
  request: { newContext: (o: object) => Promise<APIRequestContext> };
}) {
  return playwright.request.newContext({
    baseURL: ORIGIN,
    storageState: SANDRO,
    extraHTTPHeaders: { origin: ORIGIN },
  });
}

test.beforeAll(async ({ playwright }) => {
  const req = await api(playwright);
  const me = (await (await req.get('/api/me')).json()) as Me;
  const hh = me.households[0];
  if (!hh) throw new Error('seed sem casal');
  householdId = hh.id;
  const laura = hh.members.find((m) => !m.isCurrentUser);
  const cats = (await (
    await req.get(`/api/categories?context=household&householdId=${hh.id}`)
  ).json()) as { items: { id: string; name: string; kind: string }[] };
  const cat = cats.items.find((c) => c.kind === 'expense');
  const created = await req.post('/api/transactions', {
    data: {
      context: 'household',
      householdId: hh.id,
      type: 'expense',
      amountCents: 240_000,
      categoryId: cat?.id,
      occurredOn: `${monthPlus(-1)}-12`,
      description: 'E2E Sofá',
      paymentMethod: 'credit',
      paidByUserId: laura?.userId,
      installments: 6,
    },
  });
  expect(created.ok()).toBeTruthy();
  const { items } = (await created.json()) as {
    items: { id: string; installment: { groupId: string; number: number } }[];
  };
  sofaGroup = items[0]?.installment.groupId ?? '';
  sofaParcel = items[1]?.id ?? '';
  const list = (await (
    await req.get('/api/transactions?context=personal&installments=only&q=Seguro&limit=20')
  ).json()) as { items: { installment: { groupId: string } | null }[] };
  seguroGroup = list.items[0]?.installment?.groupId ?? '';
  await req.dispose();
});

test.afterAll(async ({ playwright }) => {
  const req = await api(playwright);
  const list = (await (
    await req.get('/api/transactions?context=all&q=E2E%20Sof%C3%A1&limit=50')
  ).json()) as { items: { id: string }[] };
  for (const t of list.items) await req.delete(`/api/transactions/${t.id}?scope=this`);
  await req.dispose();
});

const futureMonth = () => monthPlus(3);

const SCREENS: { slug: string; path: () => string; action?: (page: Page) => Promise<void> }[] = [
  {
    slug: 'seletor-de-mes',
    path: () => '/',
    action: async (page) => {
      await page.getByRole('combobox', { name: 'Mês' }).click();
      await expect(page.getByRole('group', { name: /Próximos meses/ })).toBeVisible();
    },
  },
  { slug: 'painel-mes-futuro', path: () => `/?mes=${futureMonth()}` },
  { slug: 'casal-mes-futuro', path: () => `/?escopo=casal&mes=${futureMonth()}` },
  { slug: 'visao-geral-proximas-parcelas', path: () => '/' },
  {
    slug: 'editar-parcela',
    path: () => '/lancamentos?parcelados=true&ver=dia',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      await expect(page.getByRole('button', { name: 'Ver a compra inteira' })).toBeVisible();
    },
  },
  {
    slug: 'compra-parcelada',
    path: () => `/lancamentos?compra=${seguroGroup}`,
    action: async (page) => {
      await expect(page.getByRole('dialog', { name: 'Seguro do carro' })).toContainText(
        'Total da compra',
      );
    },
  },
  {
    slug: 'compra-parcelada-casal',
    path: () => `/?escopo=casal&compra=${sofaGroup}&parcela=${sofaParcel}&voltar=true`,
    action: async (page) => {
      await expect(page.getByRole('dialog', { name: 'E2E Sofá' })).toContainText('Total da compra');
    },
  },
  {
    slug: 'lancamentos-so-parcelados',
    path: () => `/lancamentos?parcelados=true&mes=${monthPlus(0)}`,
  },
  {
    slug: 'busca-compra',
    path: () => '/',
    action: async (page) => {
      const lupa = page.getByRole('button', { name: 'Buscar lançamentos' });
      if (await lupa.isVisible()) await lupa.click();
      await page.getByRole('combobox', { name: /Buscar lançamentos/ }).fill('seguro');
      await expect(page.getByRole('listbox')).toContainText('10 parcelas');
      await page.waitForTimeout(800);
    },
  },
  {
    slug: 'sair-do-casal-despesas-futuras',
    path: () => '/?escopo=casal',
    action: async (page) => {
      const leave = page.getByRole('button', { name: 'Sair do casal' });
      await leave.scrollIntoViewIfNeeded();
      await leave.click();
      const confirm = page.getByRole('alertdialog', { name: 'Sair do casal?' });
      await confirm.getByRole('button', { name: 'Sair do casal' }).click();
      await expect(confirm).toContainText('Ainda não dá para sair do casal');
    },
  },
];

for (const s of SCREENS) {
  for (const size of SIZES) {
    for (const theme of THEMES) {
      test(`${s.slug} ${size.name} ${theme}`, async ({ browser }) => {
        const context = await browser.newContext({
          storageState: SANDRO,
          viewport: { width: size.width, height: size.height },
          colorScheme: theme,
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          // Sem animação do Recharts: a captura de página inteira re-mede o gráfico e a
          // animação recomeçava do zero (linhas e barras sumiam no 360 — parecer Fase 6).
          reducedMotion: 'reduce',
          ...(size.name === '360' ? { isMobile: true, hasTouch: true } : {}),
        });
        const page = await context.newPage();
        if (s.slug === 'sair-do-casal-despesas-futuras') {
          // Saldo zerado e o 409 da API (ADR 0024) com a compra criada acima.
          await page.route(`**/api/households/${householdId}/balance`, async (route) => {
            const res = await route.fetch();
            const body = (await res.json()) as Record<string, unknown>;
            await route.fulfill({
              json: {
                ...body,
                status: 'settled',
                amountCents: 0,
                viewerRole: 'none',
                debtorUserId: null,
                creditorUserId: null,
              },
            });
          });
          await page.route(`**/api/households/${householdId}/leave`, (route) =>
            route.fulfill({
              status: 409,
              contentType: 'application/problem+json',
              json: {
                type: 'urn:financas:problem:household_has_future_expenses',
                title: 'Conflito',
                status: 409,
                code: 'household_has_future_expenses',
                detail: 'Ainda há despesas do casal com data futura (ex.: parcelas).',
                meta: {
                  reason: 'future_expenses',
                  purchaseCount: 1,
                  expenseCount: 4,
                  totalCents: 160_000,
                  lastDate: `${monthPlus(4)}-12`,
                  purchases: [
                    {
                      installmentGroupId: sofaGroup,
                      transactionId: sofaParcel,
                      description: 'E2E Sofá',
                      paidByUserId: null,
                      count: 4,
                      totalCents: 160_000,
                      nextDate: `${monthPlus(1)}-12`,
                      lastDate: `${monthPlus(4)}-12`,
                    },
                  ],
                },
              },
            }),
          );
        }
        await page.goto(s.path());
        await settle(page);
        if (s.action) {
          await s.action(page);
          await page.waitForTimeout(600);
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
