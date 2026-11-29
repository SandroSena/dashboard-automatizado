import { expect, test, type Browser, type Page } from '@playwright/test';
import type { BalanceStatusDto } from '@repo/shared';
import {
  emptyScenario,
  noIncomeScenario,
  positiveScenario,
  recoversScenario,
  singleDayScenario,
  worstCaseScenario,
} from '../src/test/balance-status-fixtures';
import { SANDRO } from './helpers';

/**
 * Capturas do Status financeiro (ADR 0028) para a revisão de design, em
 * `docs/design/review/status-financeiro/` (1440 e 360, claro e escuro). Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop status-financeiro-capturas`.
 * "real" usa os dados do seed; os cenários do design (volta ao positivo, sem receita, sempre
 * positivo, vazio, carregando, erro) respondem a API com os cenários de teste
 * (`src/test/balance-status-fixtures.ts`, "hoje" fixo em dezembro de 2026).
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = '../../docs/design/review/status-financeiro';
const ORIGIN = 'http://localhost:5173';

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

async function snap(page: Page, slug: string, shot: Shot, fullPage = true) {
  await page.waitForTimeout(400);
  await page.screenshot({
    path: `${OUT}/${slug}-${shot.size}-${themeName[shot.theme]}.png`,
    fullPage,
  });
}

const mockStatus = (page: Page, body: BalanceStatusDto) =>
  page.route('**/api/dashboard/balance-status', (route) => route.fulfill({ json: body }));

const hero = (page: Page) => page.getByRole('region', { name: /Saldo previsto em/ });

const STATES: {
  slug: string;
  fullPage?: boolean;
  run: (page: Page) => Promise<void>;
}[] = [
  {
    slug: 'real-seed',
    run: async (page) => {
      await page.goto('/status-financeiro');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Status financeiro' }),
      ).toBeVisible();
      await expect(
        hero(page).or(page.getByRole('heading', { name: /Ainda não dá/ })),
      ).toBeVisible();
    },
  },
  {
    slug: 'volta-ao-positivo',
    run: async (page) => {
      await mockStatus(page, recoversScenario());
      await page.goto('/status-financeiro');
      await expect(hero(page)).toBeVisible();
    },
  },
  {
    slug: 'volta-ao-positivo-itens-abertos',
    run: async (page) => {
      await mockStatus(page, recoversScenario());
      await page.goto('/status-financeiro');
      await page.getByRole('button', { name: 'Ver 6 recorrentes' }).click();
      await page.getByRole('button', { name: 'Ver 3 gastos' }).click();
      // O clique rola a página: volta ao topo para o cabeçalho fixo não sair no meio da captura.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
    },
  },
  {
    // break-ui: valores de milhão, descrições de 200 caracteres, 130 gastos (a API manda 100),
    // 83 meses na tabela.
    slug: 'pior-caso',
    run: async (page) => {
      await mockStatus(page, worstCaseScenario());
      await page.goto('/status-financeiro');
      await expect(hero(page)).toBeVisible();
    },
  },
  {
    slug: 'pior-caso-itens-abertos',
    run: async (page) => {
      await mockStatus(page, worstCaseScenario());
      await page.goto('/status-financeiro');
      await page.getByRole('button', { name: /^Ver \d+ recorrentes?$/ }).click();
      await page.getByRole('button', { name: /^Ver \d+ gastos?$/ }).click();
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
    },
  },
  {
    slug: 'um-dia',
    run: async (page) => {
      await mockStatus(page, singleDayScenario());
      await page.goto('/status-financeiro');
      await expect(hero(page)).toBeVisible();
    },
  },
  {
    slug: 'sem-receita',
    run: async (page) => {
      await mockStatus(page, noIncomeScenario());
      await page.goto('/status-financeiro');
      await expect(hero(page)).toContainText('Nenhuma receita lançada');
    },
  },
  {
    slug: 'sempre-positivo',
    run: async (page) => {
      await mockStatus(page, positiveScenario());
      await page.goto('/status-financeiro');
      await expect(hero(page)).toContainText('positivo o mês todo');
    },
  },
  {
    slug: 'vazio',
    fullPage: false,
    run: async (page) => {
      await mockStatus(page, emptyScenario());
      await page.goto('/status-financeiro');
      await expect(page.getByRole('heading', { name: /Ainda não dá/ })).toBeVisible();
    },
  },
  {
    slug: 'carregando',
    fullPage: false,
    run: async (page) => {
      await page.route('**/api/dashboard/balance-status', () => {
        /* nunca responde: fica no esqueleto */
      });
      await page.goto('/status-financeiro');
      await expect(page.getByText('Carregando o status financeiro…')).toBeAttached();
    },
  },
  {
    slug: 'erro',
    fullPage: false,
    run: async (page) => {
      await page.route('**/api/dashboard/balance-status', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          json: {
            type: 'urn:financas:problem:internal',
            title: 'Erro',
            status: 500,
            code: 'internal',
            detail: 'Algo deu errado no servidor.',
          },
        }),
      );
      await page.goto('/status-financeiro');
      await expect(page.getByText('Não foi possível calcular o status financeiro.')).toBeVisible();
    },
  },
  {
    slug: 'preferencias-remover-confirmacao',
    fullPage: false,
    run: async (page) => {
      // Ponto de partida respondido pela rota (nada é gravado no banco).
      await page.route('**/api/me/starting-balance', (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({
              json: {
                startingBalance: {
                  date: '2026-10-31',
                  amountCents: 185000,
                  updatedAt: '2026-11-01T12:00:00.000Z',
                },
              },
            })
          : route.abort(),
      );
      await page.goto('/preferencias#ponto-de-partida');
      const section = page.getByRole('region', { name: 'Ponto de partida do saldo' });
      await section.getByRole('button', { name: 'Remover ponto de partida' }).click();
      await expect(
        page.getByRole('alertdialog', { name: 'Remover o ponto de partida?' }),
      ).toBeVisible();
    },
  },
  {
    // break-ui: o teto do valor (R$ 100 milhões) devendo, na frase de conferência.
    slug: 'preferencias-teto',
    fullPage: false,
    run: async (page) => {
      await page.goto('/preferencias#ponto-de-partida');
      const section = page.getByRole('region', { name: 'Ponto de partida do saldo' });
      await section.getByLabel('Data').fill('2020-01-31');
      await section.getByText('Estava devendo', { exact: true }).click();
      await section.getByLabel('Valor').fill('100.000.000,00');
      await page.evaluate(() => {
        document.getElementById('ponto-de-partida')?.scrollIntoView({ block: 'start' });
      });
    },
  },
  {
    slug: 'preferencias-ponto-de-partida',
    fullPage: false,
    run: async (page) => {
      await page.goto('/preferencias#ponto-de-partida');
      const section = page.getByRole('region', { name: 'Ponto de partida do saldo' });
      await section.getByLabel('Data').fill('2026-03-01');
      await section.getByText('Tinha dinheiro', { exact: true }).click();
      await section.getByLabel('Valor').fill('2.300,00');
      await section.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        document.getElementById('ponto-de-partida')?.scrollIntoView({ block: 'start' });
      });
    },
  },
];

for (const shot of SHOTS) {
  for (const state of STATES) {
    test(`${state.slug} · ${shot.size} ${themeName[shot.theme]}`, async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      try {
        await state.run(page);
        await snap(page, state.slug, shot, state.fullPage ?? true);
      } finally {
        await context.close();
      }
    });
  }
}

// O ponto de partida digitado nas capturas de Preferências não é salvo; garante que nada ficou.
test.afterAll(async ({ playwright }) => {
  const api = await playwright.request.newContext({ baseURL: ORIGIN, storageState: SANDRO });
  await api.delete('/api/me/starting-balance', { headers: { origin: ORIGIN } });
  await api.dispose();
});
