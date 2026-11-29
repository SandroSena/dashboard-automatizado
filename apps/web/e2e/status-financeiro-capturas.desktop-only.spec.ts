import { expect, test, type Browser, type Page } from '@playwright/test';
import type { BalanceStatusDto } from '@repo/shared';
import {
  decemberNextScenario,
  emptyScenario,
  januaryNoIncomeScenario,
  recoversScenario,
  startsNextMonthScenario,
  worstCaseScenario,
} from '../src/test/balance-status-fixtures';
import { SANDRO } from './helpers';

/**
 * Capturas do Status financeiro com o mês corrente e o próximo (ADR 0028, revisão de
 * 2026-11-29; design aprovado em `opcoes-status-proximo-mes.pdf`, fora do repositório) para a
 * revisão de design, em `apps/web/e2e/.capturas/status-proximo-mes/`, fora do git (1440 e 360, claro e escuro).
 * Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop status-financeiro-capturas`.
 * "real-seed" usa os dados do seed; os outros respondem a API com os cenários de teste
 * (`src/test/balance-status-fixtures.ts`, "hoje" fixo): dezembro como próximo (números do
 * usuário, hoje 29/11), próximo sem receita (hoje 02/12 → janeiro), tudo começa no próximo mês,
 * volta ao positivo, pior caso, vazio, carregando e erro. As capturas anteriores (só o mês
 * corrente) ficam em `apps/web/e2e/.capturas/status-financeiro/` (fora do git).
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = 'e2e/.capturas/status-proximo-mes';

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

/** O cartão do mês corrente e o do próximo (nome = mês + estado escrito). */
const currentCard = (page: Page) => page.getByRole('region', { name: / Em andamento$/ });
const nextCard = (page: Page) => page.getByRole('region', { name: / Próximo mês$/ });

/** O clique rola a página: volta ao topo para o cabeçalho fixo não sair no meio da captura. */
const toTop = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, 0);
  });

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
        currentCard(page).or(page.getByRole('heading', { name: /Ainda não dá/ })),
      ).toBeVisible();
    },
  },
  {
    // Os números do usuário: novembro em andamento; dezembro sobra, mas termina negativo.
    slug: 'dezembro-proximo',
    run: async (page) => {
      await mockStatus(page, decemberNextScenario());
      await page.goto('/status-financeiro');
      await expect(nextCard(page).getByTestId('mismatch-note')).toBeVisible();
    },
  },
  {
    slug: 'dezembro-proximo-itens-abertos',
    run: async (page) => {
      await mockStatus(page, decemberNextScenario());
      await page.goto('/status-financeiro');
      await nextCard(page).getByRole('button', { name: 'Ver 7 recorrentes' }).click();
      await nextCard(page).getByRole('button', { name: 'Ver 4 gastos' }).click();
      await toTop(page);
    },
  },
  {
    // Hoje 02/12: dezembro em andamento (com a frase) e janeiro sem receita (o aviso).
    slug: 'proximo-sem-receita',
    run: async (page) => {
      await mockStatus(page, januaryNoIncomeScenario());
      await page.goto('/status-financeiro');
      await expect(nextCard(page).getByTestId('no-income-note')).toBeVisible();
    },
  },
  {
    // O 1º lançamento é de dezembro: novembro zerado e sem gráfico.
    slug: 'comeca-no-proximo',
    run: async (page) => {
      await mockStatus(page, startsNextMonthScenario());
      await page.goto('/status-financeiro');
      await expect(currentCard(page).getByTestId('starts-next-note')).toBeVisible();
    },
  },
  {
    // Dezembro em andamento que volta ao positivo; janeiro sem nada lançado.
    slug: 'volta-ao-positivo',
    run: async (page) => {
      await mockStatus(page, recoversScenario());
      await page.goto('/status-financeiro');
      await expect(nextCard(page).getByTestId('next-nothing-note')).toBeVisible();
    },
  },
  {
    // break-ui: valores de milhão nos dois pares, descrições de 200 caracteres, 130 gastos em
    // cada mês (a API manda 100), 84 meses na tabela.
    slug: 'pior-caso',
    run: async (page) => {
      await mockStatus(page, worstCaseScenario());
      await page.goto('/status-financeiro');
      await expect(currentCard(page)).toBeVisible();
    },
  },
  {
    slug: 'pior-caso-itens-abertos',
    run: async (page) => {
      await mockStatus(page, worstCaseScenario());
      await page.goto('/status-financeiro');
      await nextCard(page)
        .getByRole('button', { name: /^Ver \d+ recorrentes?$/ })
        .click();
      await nextCard(page)
        .getByRole('button', { name: /^Ver \d+ gastos?$/ })
        .click();
      await toTop(page);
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
