import { expect, test, type Browser, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Capturas da conta completa do "Previsto do mês" (C1 + P1 + B1, design aprovado em
 * `opcoes-previsto-detalhes.pdf`, fora do repositório) para a revisão de design, em
 * `apps/web/e2e/.capturas/previsto-detalhes/`, fora do git (1440 e 360, claro e escuro). Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop previsto-detalhes-capturas`.
 * Usa o seed (mês que vem: todos os recorrentes ativos; mês corrente: o que falta). Só leitura.
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = 'e2e/.capturas/previsto-detalhes';

const SHOTS = [
  { size: '1440', width: 1440, height: 1000, theme: 'light' },
  { size: '1440', width: 1440, height: 1000, theme: 'dark' },
  { size: '360', width: 360, height: 760, theme: 'light' },
  { size: '360', width: 360, height: 760, theme: 'dark' },
] as const;
type Shot = (typeof SHOTS)[number];
const themeName = { light: 'claro', dark: 'escuro' } as const;

function monthFromToday(delta: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  const [y = 0, m = 0] = today.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${String(d.getUTCFullYear())}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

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

const file = (slug: string, shot: Shot) =>
  `${OUT}/${slug}-${shot.size}-${themeName[shot.theme]}.png`;

async function settle(page: Page) {
  // O ponteiro sai de cima das linhas (o hover do clique não fica na captura).
  await page.mouse.move(1, 1);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
}

async function block(page: Page, path: string) {
  await page.goto(path);
  const region = page.getByRole('region', { name: 'Previsto do mês' });
  await region.scrollIntoViewIfNeeded();
  await expect(
    region.getByRole('button', { name: /^Fim do mês com os recorrentes, / }),
  ).toBeVisible();
  return region;
}

async function panel(page: Page, path: string, overline: string) {
  const region = await block(page, path);
  await region.getByRole('button', { name: /^Fim do mês com os recorrentes, / }).click();
  const dialog = page.getByRole('dialog', { name: /^[A-Z][a-zç]+ de \d{4}$/ });
  await expect(dialog.getByText(overline)).toBeVisible();
  await expect(dialog.getByRole('list').first()).toBeVisible();
  await settle(page);
  return dialog;
}

const next = monthFromToday(1);

/**
 * Cenário que o banco de dev não tem (revisão 2026-11-29): no mês em andamento os recorrentes já
 * saíram e falta uma parcela com data depois de hoje. Intercepta as duas respostas reais do
 * pessoal e acrescenta a parcela (como a API faria: `scheduledCents` em "Ainda vai cair").
 */
async function withScheduledInstallment(page: Page) {
  const CENTS = 45_990;
  const lastDay = (() => {
    const [y = 0, m = 0] = monthFromToday(0).split('-').map(Number);
    const d = new Date(Date.UTC(y, m, 0));
    return `${monthFromToday(0)}-${String(d.getUTCDate()).padStart(2, '0')}`;
  })();
  const patchTotals = (b: Record<string, unknown>) => {
    const spent = Number(b.spentSoFarCents);
    return {
      ...b,
      items: [],
      recurringCents: 0,
      scheduledCents: CENTS,
      forecastCents: CENTS,
      projectedTotalCents: spent + CENTS,
    };
  };
  await page.route(
    (url) =>
      url.pathname === '/api/dashboard/recurring-forecast' &&
      url.searchParams.get('context') === 'personal' &&
      url.searchParams.get('month') === monthFromToday(0),
    async (route) => {
      const res = await route.fetch();
      const body = patchTotals((await res.json()) as Record<string, unknown>);
      await route.fulfill({ response: res, json: body });
    },
  );
  await page.route(
    (url) =>
      url.pathname === '/api/dashboard/recurring-forecast/details' &&
      url.searchParams.get('context') === 'personal' &&
      url.searchParams.get('month') === monthFromToday(0),
    async (route) => {
      const res = await route.fetch();
      const real = (await res.json()) as Record<string, unknown> & {
        spent: { items: Record<string, unknown>[] };
      };
      const base = real.spent.items[0];
      if (!base) throw new Error('sem lançamentos no mês para servir de base');
      const totals = patchTotals(real);
      await route.fulfill({
        response: res,
        json: {
          ...totals,
          scheduled: {
            count: 1,
            totalCents: CENTS,
            yourShareCents: null,
            truncated: false,
            items: [
              {
                ...base,
                id: '0193a000-0000-7000-8000-00000000ca01',
                description: 'Geladeira (4/10)',
                occurredOn: lastDay,
                amountCents: CENTS,
                bank: 'nubank',
                paymentMethod: 'credit',
                recurringId: null,
                installment: {
                  groupId: '0193a000-0000-7000-8000-00000000ca00',
                  number: 4,
                  total: 10,
                },
              },
            ],
          },
          recurring: { count: 0, totalCents: 0, yourShareCents: null, truncated: false, items: [] },
        },
      });
    },
  );
}

for (const shot of SHOTS) {
  test.describe(`${shot.size} ${themeName[shot.theme]}`, () => {
    test('bloco com o foco no total', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      const region = await block(page, `/?mes=${next}`);
      // Foco pelo teclado (anel no total inteiro): Tab a partir do primeiro botão do bloco.
      await region.getByRole('button', { name: /^Ainda vai cair/ }).focus();
      await page.keyboard.press('Tab');
      await settle(page);
      // Com margem: o anel e o fundo do total passam 10px da borda do bloco.
      const box = await region.boundingBox();
      if (!box) throw new Error('bloco fora da tela');
      await page.screenshot({
        path: file('bloco-foco', shot),
        clip: {
          x: Math.max(0, box.x - 16),
          y: Math.max(0, box.y - 16),
          width: Math.min(shot.width - Math.max(0, box.x - 16), box.width + 32),
          height: box.height + 32,
        },
      });
      await context.close();
    });

    test('painel pessoal (mês que vem)', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      await panel(page, `/?mes=${next}`, 'Previsto do mês · Pessoal');
      await page.screenshot({ path: file('painel-pessoal', shot) });
      await context.close();
    });

    test('mês em andamento só com parcela a cair (bloco e painel)', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      await withScheduledInstallment(page);
      const region = await block(page, '/');
      await expect(
        region.getByRole('button', { name: /^Lançados com data depois de hoje/ }),
      ).toBeVisible();
      await settle(page);
      const box = await region.boundingBox();
      if (!box) throw new Error('bloco fora da tela');
      await page.screenshot({
        path: file('bloco-corrente', shot),
        clip: {
          x: Math.max(0, box.x - 16),
          y: Math.max(0, box.y - 16),
          width: Math.min(shot.width - Math.max(0, box.x - 16), box.width + 32),
          height: box.height + 32,
        },
      });
      await region.getByRole('button', { name: /^Fim do mês com os recorrentes, / }).click();
      const dialog = page.getByRole('dialog', { name: /^[A-Z][a-zç]+ de \d{4}$/ });
      await expect(dialog.getByText(/^Em andamento/)).toBeVisible();
      await expect(
        dialog.getByRole('heading', { name: 'Lançados com data depois de hoje' }),
      ).toBeVisible();
      await settle(page);
      await page.screenshot({ path: file('painel-corrente', shot) });
      await context.close();
    });

    test('painel do casal', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      await panel(page, `/?escopo=casal&mes=${next}`, 'Previsto do mês · Casal');
      await page.screenshot({ path: file('painel-casal', shot) });
      await context.close();
    });

    test('painel consolidado', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      await panel(
        page,
        `/?mes=${next}&consolidado=true`,
        'Previsto do mês · Com a sua parte do casal',
      );
      await page.screenshot({ path: file('painel-consolidado', shot) });
      await context.close();
    });

    test('recorrente aberto por cima, com a volta', async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      const dialog = await panel(page, `/?mes=${next}`, 'Previsto do mês · Pessoal');
      await dialog
        .getByRole('list', { name: /^Recorrentes que ainda vão cair em / })
        .getByRole('button')
        .first()
        .click();
      await expect(page.getByRole('dialog', { name: 'Editar recorrente' })).toBeVisible();
      await settle(page);
      await page.screenshot({ path: file('editor-com-volta', shot) });
      await context.close();
    });
  });
}
