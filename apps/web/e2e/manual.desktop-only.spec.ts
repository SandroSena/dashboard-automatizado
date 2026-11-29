import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { openLaunch, pick } from './helpers';

/**
 * Capturas do app para o manual (`docs/manual/capturas.md`, "Capturas do app que faltam").
 * Só roda pelo `e2e/manual.config.ts` (`pnpm --filter @repo/web capture:manual`), que sobe a
 * API num banco descartável (`finance_manual`): aqui há passos destrutivos (acerto, sair do
 * casal, token, ex-membro). No E2E normal fica pulado.
 *
 * Padrão: dados do seed (nov/2026), tema claro, escala 2, dica "Monte o painel" já dispensada
 * (PATCH /api/me, como quem clica "Entendi"), desktop 1440×1000 e celular 360×760.
 */
test.skip(!process.env.CAPTURE_MANUAL, 'capturas do manual só com e2e/manual.config.ts');
test.describe.configure({ mode: 'serial' });

const OUT = '../../docs/manual/capturas';
const ORIGIN = 'http://localhost:5188'; // manual.config.ts: portas próprias
/** `MANUAL_MODE=primeiro-mes`: banco só com o mês corrente (Fase 7, "1º mês no app"). */
const FIRST_MONTH = process.env.MANUAL_MODE === 'primeiro-mes';
/**
 * Cada rodada roda só os seus testes: a do 1º mês só "fase 7: o painel no primeiro mês"; a
 * normal, todos os outros. O login (primeiro teste) roda nas duas.
 */
// eslint-disable-next-line no-empty-pattern -- o Playwright exige o padrão de objeto
test.beforeEach(({}, testInfo) => {
  if (testInfo.title.startsWith('entrar como Sandro e Laura')) return;
  const firstMonthTest = testInfo.title.startsWith('fase 7: o painel no primeiro mês');
  test.skip(FIRST_MONTH !== firstMonthTest, 'teste da outra rodada (MANUAL_MODE)');
});
const PASSWORD = 'senha-dev-financas';
/**
 * `MANUAL_BOXES=<pasta fora do repo>`: grava, ao lado de cada captura, as caixas (px da imagem,
 * escala 2) dos elementos com nome — base para os recortes (`tools/recortes.json`) e para os
 * destaques do HTML, em vez de medir a olho.
 */
const BOXES = process.env.MANUAL_BOXES;
const AUTH = { sandro: 'e2e/.auth/manual-sandro.json', laura: 'e2e/.auth/manual-laura.json' };
type Who = keyof typeof AUTH;

const SIZES = {
  desktop: { width: 1440, height: 1000 },
  /** Abaixo de 1280px a busca do cabeçalho vira lupa (redesenho premium, Fase 3). */
  tablet: { width: 1024, height: 768 },
  mobile: { width: 360, height: 760 },
} as const;
type Size = keyof typeof SIZES;

async function newContext(
  browser: Browser,
  size: Size,
  who?: Who,
  theme: 'light' | 'dark' = 'light',
): Promise<BrowserContext> {
  return browser.newContext({
    ...(who ? { storageState: AUTH[who] } : {}),
    viewport: SIZES[size],
    deviceScaleFactor: 2,
    colorScheme: theme,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    ...(size === 'mobile' ? { isMobile: true, hasTouch: true } : {}),
  });
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(
    page.locator('[aria-busy="true"], [role="status"] [data-slot="skeleton"]'),
  ).toHaveCount(0, { timeout: 15_000 });
  // Entradas (ADR 0026: painel na 1ª carga, telas de entrada a cada abertura) terminam antes.
  await expect(page.locator('[data-entering]')).toHaveCount(0, { timeout: 5_000 });
  // Animações (Recharts, Motion) terminam antes da captura.
  await page.waitForTimeout(1800);
}

/** Caixas dos elementos com nome (ver `BOXES`), nas coordenadas da imagem salva. */
async function dumpBoxes(page: Page, file: string, fullPage: boolean) {
  if (!BOXES) return;
  const boxes = await page.evaluate((full) => {
    const sel =
      'h1,h2,h3,p,button,a,input,label,[role=combobox],[role=dialog],[role=alertdialog],' +
      '[role=menu],[role=menuitemradio],[role=listbox],[role=option],[role=radiogroup],' +
      '[role=radio],[role=tablist],[role=tab],[role=grid],[role=status],figure,section,' +
      '[data-testid],header,nav,main,form,dl,dt,dd,li,table,ol,ul,[data-slot]';
    const dx = full ? window.scrollX : 0;
    const dy = full ? window.scrollY : 0;
    return [...document.querySelectorAll(sel)].flatMap((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return [];
      const name = (el.getAttribute('aria-label') ?? el.textContent)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 70);
      const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
      const testid = el.getAttribute('data-testid') ?? undefined;
      const k = (v: number) => Math.round(v * 2);
      return [
        {
          role,
          name,
          testid,
          box: [k(r.left + dx), k(r.top + dy), k(r.right + dx), k(r.bottom + dy)],
        },
      ];
    });
  }, fullPage);
  mkdirSync(BOXES, { recursive: true });
  writeFileSync(join(BOXES, file.replace(/\.png$/, '.json')), JSON.stringify(boxes, null, 0));
}

/** Captura avulsa (fora do `shoot`), com as caixas. */
async function snap(page: Page, file: string, fullPage = false) {
  await page.screenshot({ path: `${OUT}/${file}`, fullPage });
  await dumpBoxes(page, file, fullPage);
}

interface Shot {
  file: string;
  size: Size;
  who?: Who;
  path: string;
  /** Prepara o estado (abrir diálogo, preencher…). */
  action?: (page: Page) => Promise<void>;
  /** Página inteira (padrão: só quando não há `action`). */
  fullPage?: boolean;
  /** Tema (padrão: claro). */
  theme?: 'light' | 'dark';
}

async function shoot(browser: Browser, s: Shot) {
  const context = await newContext(browser, s.size, s.who, s.theme);
  const page = await context.newPage();
  await page.goto(s.path);
  await settle(page);
  if (s.action) {
    await s.action(page);
    await page.waitForTimeout(700);
  }
  // Nenhuma captura pode sair com a dica de primeiro uso por cima.
  await expect(page.getByRole('dialog', { name: 'Monte o painel do seu jeito' })).toHaveCount(0);
  const fullPage = s.fullPage ?? !s.action;
  if (fullPage && s.size === 'mobile') {
    // No celular, `fullPage` deixa a barra fixa (Menu/Lançar) no meio da imagem e os gráficos
    // fora da janela sem desenhar: a janela cresce até a altura da página antes da captura.
    await growViewportToPage(page);
    await snap(page, s.file);
  } else {
    await snap(page, s.file, fullPage);
  }
  await context.close();
}

async function growViewportToPage(page: Page) {
  let height = 0;
  for (let i = 0; i < 5; i++) {
    const next = await page.evaluate(() => document.documentElement.scrollHeight);
    if (next === height) break;
    height = next;
    await page.setViewportSize({ width: SIZES.mobile.width, height });
    await page.waitForTimeout(1200);
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1800);
}

/**
 * Mostra Destaques (pessoal e casal) como logo depois do Resumo, só na resposta de
 * `GET /api/dashboard/layout` (nada é gravado): eles vêm guardados no padrão (2026-11-29).
 */
async function showHighlightsInLayout(page: Page) {
  await page.route('**/api/dashboard/layout?**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as { context: string };
    const id = body.context === 'household' ? 'household-highlights' : 'highlights';
    await route.fulfill({
      response: res,
      json: {
        ...body,
        layout: {
          version: 1,
          // Pessoal: Pequeno, ao lado do Ritmo (Médio), como fica quem o mostra.
          widgets:
            body.context === 'household'
              ? [{ id, visible: true }]
              : [
                  { id: 'summary', visible: true },
                  { id, visible: true, size: 'sm' },
                ],
        },
        newWidgetIds: [],
      },
    });
  });
}

async function api(
  playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } },
  who: Who,
) {
  return playwright.request.newContext({
    baseURL: ORIGIN,
    storageState: AUTH[who],
    extraHTTPHeaders: { origin: ORIGIN },
  });
}

interface Me {
  id: string;
  households: { id: string }[];
}

async function me(request: APIRequestContext): Promise<Me> {
  const res = await request.get('/api/me');
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as Me;
}

test('entrar como Sandro e Laura e dispensar a dica do painel', async ({ playwright }) => {
  for (const who of ['sandro', 'laura'] as const) {
    const request = await playwright.request.newContext({
      baseURL: ORIGIN,
      extraHTTPHeaders: { origin: ORIGIN },
    });
    const res = await request.post('/api/auth/sign-in/email', {
      data: { email: `${who}@exemplo.com`, password: PASSWORD },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    const patch = await request.patch('/api/me', { data: { dashboardHintDismissed: true } });
    expect(patch.ok(), await patch.text()).toBeTruthy();
    await request.storageState({ path: AUTH[who] });
    await request.dispose();
  }
});

test('entrar e criar conta (sem sessão)', async ({ browser }) => {
  await shoot(browser, { file: 'entrar-1440-claro.png', size: 'desktop', path: '/entrar' });
  await shoot(browser, { file: 'entrar-360-claro.png', size: 'mobile', path: '/entrar' });
  await shoot(browser, {
    file: 'criar-conta-1440-claro.png',
    size: 'desktop',
    path: '/criar-conta',
    fullPage: true,
    action: async (page) => {
      await page.getByLabel('Como podemos te chamar?').fill('Sandro');
      await page.getByLabel('E-mail').fill('sandro@exemplo.com');
      await page.getByLabel('Senha', { exact: true }).fill('uma frase fácil de lembrar');
      await page.getByLabel('Senha', { exact: true }).blur();
    },
  });
  await shoot(browser, { file: 'criar-conta-360-claro.png', size: 'mobile', path: '/criar-conta' });
});

test('visão geral, menu da conta e filtros', async ({ browser }) => {
  await shoot(browser, {
    file: 'menu-conta-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      await page.getByRole('button', { name: 'Conta de Sandro' }).click();
      await expect(page.getByRole('menu', { name: 'Conta de Sandro' })).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'visao-geral-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/',
  });
  await shoot(browser, {
    file: 'filtro-mes-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      await page.getByRole('combobox', { name: 'Mês' }).first().click();
      await expect(page.getByRole('option', { name: 'outubro de 2026' })).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'ver-tabela-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      const figure = page.getByRole('figure', { name: 'Para onde foi o dinheiro' });
      await figure.getByRole('button', { name: 'ver tabela' }).click();
      await expect(figure.getByRole('table')).toBeVisible();
      await figure.scrollIntoViewIfNeeded();
    },
  });
  await shoot(browser, {
    file: 'visao-geral-consolidado-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?consolidado=true',
  });
});

test('lançar, parcelas e editar', async ({ browser, playwright }) => {
  await shoot(browser, {
    file: 'lancar-parcelas-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      const dialog = await openLaunch(page);
      await dialog.getByLabel('Valor').fill('1.200,00');
      await dialog.getByLabel('Descrição').fill('Notebook');
      await pick(page, 'Categoria', 'Compras');
      await dialog.getByLabel('Parcelas').fill('10');
      await expect(dialog.getByText('O valor total vira 10 lançamentos mensais')).toBeVisible();
    },
  });

  // Lançar 45,00 no iFood: o formulário preenchido e a confirmação depois de lançar.
  const context = await newContext(browser, 'desktop', 'sandro');
  const page = await context.newPage();
  await page.goto('/');
  await settle(page);
  const dialog = await openLaunch(page);
  await dialog.getByLabel('Valor').fill('45,00');
  await dialog.getByLabel('Descrição').fill('iFood');
  await pick(page, 'Categoria', 'Restaurantes e delivery');
  // O rádio é visualmente oculto (segmentado): clica-se no botão, como a pessoa faz.
  await dialog.getByRole('group', { name: 'Banco' }).getByText('Nubank', { exact: true }).click();
  await page.waitForTimeout(500);
  await snap(page, 'lancar-preenchido-1440-claro.png');
  await dialog.getByRole('button', { name: 'Lançar', exact: true }).click();
  await expect(page.getByText('Despesa lançada', { exact: true })).toBeVisible();
  await page.waitForTimeout(900);
  await snap(page, 'lancar-confirmacao-1440-claro.png');
  await context.close();

  await shoot(browser, {
    file: 'editar-lancamento-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&q=Seguro',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await expect(editor.getByText(/Parcela 3 de 10/)).toBeVisible();
    },
  });
  // Editar parcelas em lote: "Todas as parcelas da compra" com o banco trocado para Itaú, o aviso
  // "10 parcelas atualizadas" depois de salvar e, num editor novo, o valor mudado deixando as
  // opções em lote indisponíveis. O banco volta para Nubank pela API (as capturas da fase 6
  // usam o mesmo "Seguro do carro").
  {
    const ctx = await newContext(browser, 'desktop', 'sandro');
    const p = await ctx.newPage();
    await p.goto('/lancamentos?mes=2026-11&q=Seguro');
    await settle(p);
    await p
      .getByRole('button', { name: /Seguro do carro/ })
      .first()
      .click();
    const editor = p.getByRole('dialog', { name: 'Editar lançamento' });
    await expect(editor.getByRole('group', { name: 'Aplicar as alterações em' })).toBeVisible();
    await editor.getByRole('group', { name: 'Banco' }).getByText('Itaú', { exact: true }).click();
    await editor.getByText('Todas as parcelas da compra').click();
    await expect(editor.getByRole('button', { name: 'Salvar parcelas' })).toBeVisible();
    await p.waitForTimeout(700);
    await snap(p, 'editar-parcelas-todas-1440-claro.png');
    await editor.getByRole('button', { name: 'Salvar parcelas' }).click();
    await expect(p.getByText('10 parcelas atualizadas', { exact: true })).toBeVisible();
    await p.waitForTimeout(900);
    await snap(p, 'editar-parcelas-salvo-1440-claro.png');
    await ctx.close();

    const req = await api(playwright, 'sandro');
    const found = (await (
      await req.get('/api/transactions?context=personal&installments=only&q=Seguro&limit=20')
    ).json()) as { items: { id: string }[] };
    const back = await req.patch(`/api/transactions/${found.items[0]?.id ?? ''}`, {
      data: { bank: 'nubank', scope: 'all' },
    });
    expect(back.ok()).toBeTruthy();
    await req.dispose();
  }
  await shoot(browser, {
    file: 'editar-parcelas-bloqueada-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&q=Seguro',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await editor.getByLabel('Valor').fill('350,00');
      await expect(editor.getByText('Valor, data e tipo mudam só nesta parcela.')).toBeVisible();
    },
  });
  // Extra: "Só esta parcela / Esta e as próximas" fica na confirmação de excluir (só abre).
  await shoot(browser, {
    file: 'excluir-parcela-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&q=Seguro',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Seguro do carro/ })
        .first()
        .click();
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await editor.getByRole('button', { name: 'Excluir' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Excluir parcela?' })).toBeVisible();
    },
  });

  // O iFood de exemplo sai do banco descartável (a rodada é apagada no fim de qualquer jeito).
  const request = await api(playwright, 'sandro');
  const list = await request.get('/api/transactions?context=personal&q=iFood&limit=50');
  const { items } = (await list.json()) as { items: { id: string; amountCents: number }[] };
  for (const t of items.filter((x) => x.amountCents === 4500)) {
    await request.delete(`/api/transactions/${t.id}?scope=this`);
  }
  await request.dispose();
});

/**
 * Campo banco (§22): erro "Escolha o banco.", completar um lançamento antigo (outubro de Sandro
 * no seed fica sem banco), o filtro Banco na lista e o bloco "Gastos por banco" do painel. As do
 * painel também atualizam `docs/design/review/banco/` (as antigas eram de antes dos ajustes).
 */
test('banco: formulário, lançamento antigo, filtro e painel', async ({ browser }) => {
  const REVIEW = '../../docs/design/review/banco';
  await shoot(browser, {
    file: 'banco-erro-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      const dialog = await openLaunch(page);
      await dialog.getByLabel('Valor').fill('45,00');
      await dialog.getByLabel('Descrição').fill('iFood');
      await pick(page, 'Categoria', 'Restaurantes e delivery');
      await dialog.getByRole('button', { name: 'Lançar', exact: true }).click();
      await expect(dialog.getByText('Escolha o banco.')).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'banco-completar-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-10&q=P%C3%A3o',
    action: async (page) => {
      await page
        .getByRole('button', { name: /Pão de Açúcar/ })
        .first()
        .click();
      const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
      await expect(editor.getByText(/de antes do campo Banco/)).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'banco-filtro-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11',
    action: async (page) => {
      await page.getByRole('combobox', { name: 'Banco' }).click();
      await expect(page.getByRole('option', { name: 'Sem banco' })).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'banco-filtrado-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&banco=nubank',
    fullPage: false,
    action: async (page) => {
      await expect(page.getByRole('combobox', { name: 'Banco' })).toContainText('Nubank');
    },
  });

  // O bloco no painel (novembro, com banco) e em outubro (tudo sem banco), mais o consolidado.
  const block = async (
    file: string,
    path: string,
    size: Size = 'desktop',
    theme: 'light' | 'dark' = 'light',
    review = false,
  ) => {
    const context = await newContext(browser, size, 'sandro', theme);
    const page = await context.newPage();
    await page.goto(path);
    await settle(page);
    const figure = page.getByRole('figure', { name: 'Gastos por banco' });
    await figure.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    if (review) {
      await page.screenshot({ path: `${REVIEW}/${file}` });
    } else {
      const box = await figure.boundingBox();
      if (!box) throw new Error('bloco Gastos por banco não encontrado');
      // Até o fim do conteúdo: a célula da grade estica até a altura do vizinho mais alto
      // (Dias do mês, no layout padrão de 2026-11-29).
      const contentBottom = await figure.evaluate((el) =>
        Math.max(...[...el.querySelectorAll('*')].map((c) => c.getBoundingClientRect().bottom)),
      );
      const height = Math.min(box.height, contentBottom - box.y);
      await page.screenshot({
        path: `${OUT}/${file}`,
        clip: { x: box.x - 16, y: box.y - 16, width: box.width + 32, height: height + 32 },
      });
    }
    await context.close();
  };
  await block('banco-painel-1440-claro.png', '/');
  await block('banco-painel-outubro-1440-claro.png', '/?mes=2026-10');
  await block('banco-painel-consolidado-1440-claro.png', '/?consolidado=true');
  await block('banco-painel-1440-claro.png', '/', 'desktop', 'light', true);
  await block('banco-painel-360-escuro.png', '/', 'mobile', 'dark', true);
  await block('banco-revisao-painel-1440-escuro.png', '/', 'desktop', 'dark', true);
  await block(
    'banco-revisao-painel-outubro-sem-banco-1440-claro.png',
    '/?mes=2026-10',
    'desktop',
    'light',
    true,
  );
});

test('categorias: nova categoria com a grade de cores', async ({ browser }) => {
  const action = async (page: Page) => {
    await page.getByRole('button', { name: 'Nova categoria' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Nova categoria' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Nome').fill('Farmácia');
    // Uma cor já em uso (com o ponto): aparece o aviso de cor repetida.
    await dialog.locator('label:has([data-em-uso])').first().click();
    await page.waitForTimeout(400);
  };
  await shoot(browser, {
    file: 'categoria-nova-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/categorias',
    action,
  });
  await shoot(browser, {
    file: 'categoria-nova-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/categorias',
    action,
  });
});

/**
 * Redesenho premium (Fase 4 do premium): as telas que o manual ainda tirava de
 * `docs/design/review/fase-5-*` — Preferências, Lançar, Categorias (e a cor personalizada),
 * Orçamentos, Membros com saldo pendente e Autorizar —, o cabeçalho com a lupa (1024) e
 * Lançamentos em "Pessoal e casal" rolado (dia fixo com a soma "saiu · entrou").
 */
test('premium: telas que vinham da revisão da fase 5', async ({ browser, playwright }) => {
  await shoot(browser, {
    file: 'preferencias-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/preferencias',
    fullPage: true,
  });
  for (const size of ['desktop', 'mobile'] as const) {
    await shoot(browser, {
      file: `lancar-${size === 'desktop' ? '1440' : '360'}-claro.png`,
      size,
      who: 'sandro',
      path: '/',
      fullPage: false,
      action: async (page) => {
        await openLaunch(page);
      },
    });
  }
  await shoot(browser, {
    file: 'categorias-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/categorias',
    fullPage: false,
  });
  await shoot(browser, {
    file: 'categoria-personalizada-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/categorias',
    action: async (page) => {
      await page.getByRole('button', { name: 'Nova categoria' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Nova categoria' });
      await dialog.getByLabel('Nome').fill('Jardim');
      // Pelo teclado: com o ponteiro, "Personalizada" abre o seletor nativo do sistema.
      await dialog.getByRole('radio', { name: 'Personalizada' }).focus();
      await page.keyboard.press('Space');
      await dialog.getByLabel('Escolher a cor personalizada').fill('#3a86ff');
      await expect(dialog.getByText(/Muito parecida com/)).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'orcamentos-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/orcamentos',
    fullPage: false,
  });
  await shoot(browser, {
    file: 'sair-casal-bloqueado-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    fullPage: true,
    action: async (page) => {
      await expect(page.getByRole('button', { name: 'Sair do casal' })).toBeDisabled();
    },
  });
  await shoot(browser, {
    file: 'cabecalho-1024-claro.png',
    size: 'tablet',
    who: 'sandro',
    path: '/',
    fullPage: false,
    action: async (page) => {
      await expect(page.getByRole('button', { name: 'Buscar lançamentos' })).toBeVisible();
    },
  });
  // Pessoal e casal: a nota do casal no alto da lista e as somas "saiu · entrou" de cada dia.
  await shoot(browser, {
    file: 'lancamentos-dia-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&contexto=todos',
    fullPage: false,
    action: async (page) => {
      // Nota única no alto da lista (antes era "(casal pelo total)" em cada dia).
      await expect(
        page.getByText('Somas de cada dia: despesas do casal pelo valor total.'),
      ).toBeVisible();
    },
  });

  // Autorizar: cliente OAuth "Claude" (callback do claude.ai) e um pedido pendente por captura.
  const anon = await playwright.request.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: { origin: ORIGIN },
  });
  const reg = await anon.post('/api/auth/oauth2/register', {
    data: {
      client_name: 'Claude',
      redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  });
  expect(reg.ok(), await reg.text()).toBeTruthy();
  const clientId = ((await reg.json()) as { client_id: string }).client_id;
  await anon.dispose();
  const authorizePath = () => {
    const challenge = createHash('sha256')
      .update(randomBytes(32).toString('base64url'))
      .digest()
      .toString('base64url');
    return `/api/auth/oauth2/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      scope: 'mcp:read mcp:write offline_access',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'manual',
      resource: `${ORIGIN}/mcp`,
    }).toString()}`;
  };
  for (const size of ['desktop', 'mobile'] as const) {
    await shoot(browser, {
      file: `autorizar-${size === 'desktop' ? '1440' : '360'}-claro.png`,
      size,
      who: 'sandro',
      path: authorizePath(),
      fullPage: true,
      action: async (page) => {
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Conectar Claude');
        await expect(page.locator('[data-entering]')).toHaveCount(0, { timeout: 5_000 });
      },
    });
  }
});

test('casal: Laura no celular e registrar acerto', async ({ browser }) => {
  await shoot(browser, {
    file: 'casal-laura-360-claro.png',
    size: 'mobile',
    who: 'laura',
    path: '/?escopo=casal',
  });
  await shoot(browser, {
    file: 'acerto-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    action: async (page) => {
      await page.getByRole('button', { name: 'Registrar acerto', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Registrar acerto' })).toBeVisible();
    },
  });
});

/**
 * Fase 6 (parcelas e meses futuros). Dados do seed: "Seguro do carro" 10x (set/26 → jun/27).
 * Para o casal, cria um "Sofá" 6x pago pela Laura (out/26 → mar/27), mostra o saldo "até hoje",
 * zera o saldo e mostra o bloqueio de sair com despesas futuras; no fim apaga o Sofá.
 */
/**
 * Fase 7 ("Mês em foco"), com o histórico do seed: o painel inteiro (claro, escuro e Petróleo),
 * a régua "na frente do calendário" (resposta simulada, sem mexer no banco), um dia aberto, o
 * Editar painel e o casal. Antes da fase 6, que mexe no saldo do casal.
 */
test('fase 7: o painel Mês em foco (com histórico)', async ({ browser }) => {
  await shoot(browser, {
    file: 'visao-geral-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
  });
  await shoot(browser, {
    file: 'visao-geral-1440-escuro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    theme: 'dark',
  });
  await shoot(browser, {
    file: 'casal-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
  });
  await shoot(browser, {
    file: 'dia-aberto-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: async (page) => {
      const grid = page.getByRole('grid', { name: /Gasto por dia em/ });
      await grid.scrollIntoViewIfNeeded();
      await grid.getByRole('button', { name: /o maior do mês/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  });
  // Destaques vêm guardados no padrão (2026-11-29): mostrados só na resposta do layout.
  {
    const ctx = await newContext(browser, 'desktop', 'sandro');
    const page = await ctx.newPage();
    await showHighlightsInLayout(page);
    await page.goto('/');
    await settle(page);
    const block = page.getByRole('region', { name: 'Destaques' });
    await block.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await block.screenshot({ path: `${OUT}/destaques-1440-claro.png` });
    await ctx.close();
  }
  for (const size of ['desktop', 'mobile'] as const) {
    await shoot(browser, {
      file: `editar-painel-${size === 'desktop' ? '1440' : '360'}-claro.png`,
      size,
      who: 'sandro',
      path: '/',
      action: async (page) => {
        await page
          .getByRole('button', { name: /^Editar( painel)?$/ })
          .first()
          .click();
        await expect(page.getByRole('heading', { name: 'Editar painel' })).toBeVisible();
      },
    });
  }

  // Régua "na frente do calendário": só a resposta do resumo é trocada (92% já saiu).
  const context = await newContext(browser, 'desktop', 'sandro');
  const page = await context.newPage();
  await page.route('**/api/dashboard/summary?*', async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { pace: Record<string, unknown> } & Record<string, unknown>;
    await route.fulfill({
      json: { ...body, pace: { ...body.pace, spentShare: 0.92, status: 'ahead' } },
    });
  });
  await page.goto('/');
  await settle(page);
  // Com folga em volta: o recorte justo do elemento cortava o "%" e o "30" da borda direita.
  const ruler = await page.getByTestId('month-ruler').boundingBox();
  if (!ruler) throw new Error('medidor do mês não encontrado');
  await page.screenshot({
    path: `${OUT}/regua-na-frente-1440-claro.png`,
    clip: { x: ruler.x - 24, y: ruler.y - 16, width: ruler.width + 48, height: ruler.height + 32 },
  });
  await context.close();

  // Cor de destaque Petróleo (fica no aparelho): escolhida no menu da conta.
  const ctx = await newContext(browser, 'desktop', 'sandro');
  const p2 = await ctx.newPage();
  await p2.goto('/');
  await settle(p2);
  await p2.getByRole('button', { name: 'Conta de Sandro' }).click();
  const menu = p2.getByRole('menu', { name: 'Conta de Sandro' });
  await menu.getByRole('menuitemradio', { name: /Petróleo/ }).click();
  await p2.keyboard.press('Escape');
  await p2.reload();
  await settle(p2);
  await snap(p2, 'visao-geral-petroleo-1440-claro.png', true);
  await ctx.close();
});

/**
 * Fase 7, rodada do 1º mês (`MANUAL_MODE=primeiro-mes`): o painel sem mês anterior (semanas no
 * lugar da evolução, KPIs sem comparação), o casal (quem pagou por semana) e, por último, o
 * aviso de blocos novos com o selo "Novo" (layout salvo antes da Fase 7).
 */
test('fase 7: o painel no primeiro mês', async ({ browser }) => {
  await shoot(browser, {
    file: 'primeiro-mes-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
  });
  await shoot(browser, {
    file: 'primeiro-mes-casal-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
  });
  await shoot(browser, {
    file: 'primeiro-mes-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/',
  });
  const context = await newContext(browser, 'desktop', 'sandro');
  const page = await context.newPage();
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
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.goto('/');
  await settle(page);
  await expect(page.getByTestId('new-blocks-notice')).toBeVisible();
  await snap(page, 'selo-novo-1440-claro.png', true);
  await context.close();
});

test('fase 6: parcelas, meses futuros e compra inteira', async ({ browser, playwright }) => {
  const sandro = await api(playwright, 'sandro');
  const laura = await api(playwright, 'laura');
  const list = (await (
    await sandro.get('/api/transactions?context=personal&installments=only&q=Seguro&limit=20')
  ).json()) as { items: { installment: { groupId: string } | null }[] };
  const seguroGroup = list.items[0]?.installment?.groupId ?? '';
  expect(seguroGroup).not.toBe('');

  await shoot(browser, {
    file: 'painel-mes-futuro-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?mes=2027-02',
  });
  await shoot(browser, {
    file: 'proximas-parcelas-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
  });
  await shoot(browser, {
    file: 'compra-parcelada-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: `/lancamentos?mes=2026-11&compra=${seguroGroup}`,
    action: async (page) => {
      await expect(page.getByRole('dialog', { name: 'Seguro do carro' })).toContainText(
        'Total da compra',
      );
    },
  });
  await shoot(browser, {
    file: 'compra-parcelada-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: `/lancamentos?mes=2026-11&compra=${seguroGroup}`,
    action: async (page) => {
      await expect(page.getByRole('dialog', { name: 'Seguro do carro' })).toContainText(
        'Total da compra',
      );
    },
  });
  await shoot(browser, {
    file: 'so-parcelados-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?parcelados=true&mes=2026-11',
    action: async (page) => {
      await expect(page.getByText(/Falta pagar, ao todo/)).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'lancamentos-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11',
    // Página inteira: o recorte do manual pega um trecho com receita (verde, +) e despesas.
    fullPage: true,
  });
  const search = async (page: Page) => {
    const lupa = page.getByRole('button', { name: 'Buscar lançamentos' });
    if (await lupa.isVisible()) await lupa.click();
    await page.getByRole('combobox', { name: /Buscar lançamentos/ }).fill('seguro');
    await expect(page.getByRole('listbox')).toContainText('10 parcelas');
    await page.waitForTimeout(800);
  };
  await shoot(browser, {
    file: 'busca-compra-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/',
    action: search,
  });
  await shoot(browser, {
    file: 'busca-compra-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/',
    action: search,
  });

  // Casal: compra parcelada paga pela Laura, com parcelas passadas e futuras.
  const meLaura = await me(laura);
  const householdId = meLaura.households[0]?.id;
  if (!householdId) throw new Error('seed sem casal');
  const cats = (await (
    await laura.get(`/api/categories?context=household&householdId=${householdId}`)
  ).json()) as { items: { id: string; name: string; kind: string }[] };
  const cat =
    cats.items.find((c) => c.name === 'Contas da casa') ??
    cats.items.find((c) => c.kind === 'expense');
  const created = await laura.post('/api/transactions', {
    data: {
      context: 'household',
      householdId,
      type: 'expense',
      amountCents: 240_000,
      categoryId: cat?.id,
      occurredOn: '2026-10-12',
      description: 'Sofá',
      paymentMethod: 'credit',
      paidByUserId: meLaura.id,
      installments: 6,
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();

  await shoot(browser, {
    file: 'casal-saldo-ate-hoje-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    fullPage: false,
  });

  // Saldo zerado (acerto), para o app chegar ao bloqueio por despesas futuras.
  const balance = (await (await sandro.get(`/api/households/${householdId}/balance`)).json()) as {
    debtorUserId: string | null;
    creditorUserId: string | null;
    amountCents: number;
  };
  if (balance.debtorUserId && balance.creditorUserId && balance.amountCents > 0) {
    const res = await sandro.post(`/api/households/${householdId}/settlements`, {
      data: {
        fromUserId: balance.debtorUserId,
        toUserId: balance.creditorUserId,
        amountCents: balance.amountCents,
        settledOn: '2026-11-25',
        note: 'Acerto de novembro',
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  await shoot(browser, {
    file: 'sair-casal-futuras-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    action: async (page) => {
      const leave = page.getByRole('button', { name: 'Sair do casal' });
      await leave.scrollIntoViewIfNeeded();
      await leave.click();
      const confirm = page.getByRole('alertdialog', { name: 'Sair do casal?' });
      await confirm.getByRole('button', { name: 'Sair do casal' }).click();
      await expect(confirm).toContainText('Ainda não dá para sair do casal');
    },
  });

  // O Sofá sai (o teste seguinte precisa sair do casal); o saldo é zerado de novo lá.
  const sofa = (await (
    await sandro.get('/api/transactions?context=all&q=Sof%C3%A1&limit=50')
  ).json()) as { items: { id: string }[] };
  for (const t of sofa.items) {
    expect((await sandro.delete(`/api/transactions/${t.id}?scope=this`)).ok()).toBeTruthy();
  }
  await sandro.dispose();
  await laura.dispose();
});

/**
 * Gastos recorrentes (ADR 0027, design §23): lista pessoal (seed: Aluguel, Netflix, Internet),
 * criar com a prévia das datas, o atalho do "Lançar", mudar o valor, cancelar (só abre), um
 * gerado hoje (selo, editor e "Ver lançamentos") e o casal com "Sua metade". O Spotify gerado e
 * os do casal ficam só no banco descartável; a saída do casal (último teste) os cancela.
 */
test('recorrentes: lista, criar, valor, cancelar, gerado e casal', async ({
  browser,
  playwright,
}) => {
  await shoot(browser, {
    file: 'recorrentes-lista-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes',
    fullPage: true,
  });
  await shoot(browser, {
    file: 'recorrentes-lista-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/lancamentos/recorrentes',
  });
  await shoot(browser, {
    file: 'recorrente-novo-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes',
    action: async (page) => {
      await page.getByRole('button', { name: 'Novo recorrente' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
      await dialog.getByLabel('Descrição').fill('Academia');
      await dialog.getByLabel('Valor por mês').fill('119,90');
      await pick(page, 'Categoria', 'Assinaturas');
      await pick(page, 'Forma de pagamento', 'Débito');
      await dialog.getByRole('group', { name: 'Banco' }).getByText('Itaú', { exact: true }).click();
      await dialog.getByLabel('Dia da cobrança').fill('10');
      await expect(dialog.getByText(/Próximos lançamentos: 10\/12\/2026/)).toBeVisible();
      await dialog.getByLabel('Dia da cobrança').blur();
    },
  });
  await shoot(browser, {
    file: 'lancar-recorrente-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos',
    action: async (page) => {
      const dialog = await openLaunch(page);
      await dialog.getByLabel('Valor').fill('119,90');
      await dialog.getByLabel('Descrição').fill('Academia');
      await dialog.getByRole('button', { name: 'Criar como recorrente' }).scrollIntoViewIfNeeded();
    },
  });
  await shoot(browser, {
    file: 'recorrente-valor-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes',
    action: async (page) => {
      await page.getByRole('button', { name: /^Netflix/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Editar recorrente' });
      await dialog.getByLabel('Valor por mês').fill('65,90');
      await expect(dialog.getByText(/O novo valor vale/)).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'recorrente-cancelar-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes',
    action: async (page) => {
      await page.getByRole('button', { name: /^Netflix/ }).click();
      await page
        .getByRole('dialog', { name: 'Editar recorrente' })
        .getByRole('button', { name: 'Cancelar recorrente' })
        .click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
    },
  });

  // Spotify cobrado hoje: sai na hora ao criar (o lançamento gerado tem o selo).
  const sandro = await api(playwright, 'sandro');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  const created = await sandro.post('/api/recurring', {
    data: {
      context: 'personal',
      description: 'Spotify',
      amountCents: 2190,
      categoryId: await categoryId(sandro, 'subscriptions'),
      paymentMethod: 'credit',
      bank: 'nubank',
      dayOfMonth: Number(today.slice(8)),
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { generated, recurring } = (await created.json()) as {
    generated: { id: string }[];
    recurring: { id: string };
  };
  const txId = generated[0]?.id ?? '';
  expect(txId).not.toBe('');
  await shoot(browser, {
    file: 'recorrente-selo-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos',
    action: async (page) => {
      await expect(page.getByRole('button', { name: /^Spotify/ }).first()).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'recorrente-gerado-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: `/lancamentos?lancamento=${txId}`,
    action: async (page) => {
      await expect(page.getByText(/Gerado pelo recorrente Spotify/)).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'recorrente-ver-lancamentos-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: `/lancamentos?recorrente=${recurring.id}`,
    action: async (page) => {
      await expect(page.getByText(/Gerados por/)).toBeVisible();
    },
  });

  // Casal: um de cada membro (quem paga = quem criou) além do seguro do seed.
  const laura = await api(playwright, 'laura');
  const householdId = (await me(sandro)).households[0]?.id ?? '';
  for (const [req, body] of [
    [
      sandro,
      { description: 'Condomínio', amountCents: 68_000, dayOfMonth: 10, paymentMethod: 'boleto' },
    ],
    [
      laura,
      {
        description: 'Internet da casa',
        amountCents: 11_990,
        dayOfMonth: 15,
        paymentMethod: 'debit',
      },
    ],
  ] as const) {
    const res = await req.post('/api/recurring', {
      data: {
        context: 'household',
        householdId,
        categoryId: await categoryId(req, 'housing', householdId),
        ...body,
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  await shoot(browser, {
    file: 'recorrentes-casal-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes?escopo=casal',
    fullPage: true,
  });
  await shoot(browser, {
    file: 'recorrente-casal-novo-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes?escopo=casal',
    action: async (page) => {
      await page.getByRole('button', { name: 'Novo recorrente' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
      await dialog.getByLabel('Descrição').fill('Diarista');
      await dialog.getByLabel('Valor por mês').fill('600,00');
      await pick(page, 'Categoria', 'Moradia');
      await dialog.getByLabel('Dia da cobrança').fill('5');
      await expect(dialog.getByText(/Cada um divide meio a meio/)).toBeVisible();
      await dialog.getByLabel('Dia da cobrança').blur();
    },
  });
  await sandro.dispose();
  await laura.dispose();
});

/** Capturas de revisão do designer (§23.3), fora do manual. */
const REVIEW = '../../docs/design/review/recorrentes';

test('previsto do mês: painel pessoal, casal e com a parte do casal', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(300_000); // 6 blocos + a conta completa (painéis, editor e Lançamentos)
  // O seed só cobra a partir de dezembro: para novembro ter o que "ainda vai cair", um pessoal e
  // um do casal (da Laura) no dia 30 — cancelados no fim, para não mudar as capturas seguintes.
  const sandro = await api(playwright, 'sandro');
  const laura = await api(playwright, 'laura');
  const householdId = (await me(sandro)).households[0]?.id ?? '';
  const made: { req: APIRequestContext; id: string }[] = [];
  for (const [req, body] of [
    [
      sandro,
      {
        context: 'personal',
        description: 'Curso de inglês',
        amountCents: 38_900,
        categoryId: await categoryId(sandro, 'education'),
        paymentMethod: 'pix',
        bank: 'itau',
        dayOfMonth: 30,
      },
    ],
    [
      laura,
      {
        context: 'household',
        householdId,
        description: 'Diarista',
        amountCents: 30_000,
        categoryId: await categoryId(laura, 'housing', householdId),
        paymentMethod: 'pix',
        dayOfMonth: 30,
      },
    ],
  ] as const) {
    const res = await req.post('/api/recurring', { data: body });
    expect(res.ok(), await res.text()).toBeTruthy();
    made.push({ req, id: ((await res.json()) as { recurring: { id: string } }).recurring.id });
  }
  // Revisão de 29/11 (PR #27): uma compra em 3x com a 1ª parcela amanhã (30/11) — no mês em
  // andamento, entra em "Ainda vai cair" junto com o recorrente ("recorrentes e parcelas").
  // Apagada no fim, como os recorrentes.
  const phone = await sandro.post('/api/transactions', {
    data: {
      context: 'personal',
      type: 'expense',
      amountCents: 44_970,
      categoryId: await categoryId(sandro, 'shopping'),
      occurredOn: '2026-11-30',
      description: 'Fone de ouvido',
      paymentMethod: 'credit',
      bank: 'nubank',
      installments: 3,
    },
  });
  expect(phone.ok(), await phone.text()).toBeTruthy();
  const phoneIds = ((await phone.json()) as { items: { id: string }[] }).items.map((t) => t.id);

  const shots: {
    path: string;
    size: Size;
    theme: 'light' | 'dark';
    files: string[];
    consolidated?: boolean;
  }[] = [
    {
      path: '/',
      size: 'desktop',
      theme: 'light',
      files: [`${OUT}/previsto-mes-1440-claro.png`, `${REVIEW}/previsto-pessoal-1440-claro.png`],
    },
    {
      path: '/?escopo=casal',
      size: 'desktop',
      theme: 'light',
      files: [
        `${OUT}/previsto-mes-casal-1440-claro.png`,
        `${REVIEW}/previsto-casal-1440-claro.png`,
      ],
    },
    {
      path: '/',
      size: 'desktop',
      theme: 'light',
      consolidated: true,
      files: [`${REVIEW}/previsto-consolidado-1440-claro.png`],
    },
    {
      path: '/?mes=2026-12',
      size: 'desktop',
      theme: 'light',
      files: [`${REVIEW}/previsto-futuro-1440-claro.png`],
    },
    {
      path: '/',
      size: 'mobile',
      theme: 'dark',
      files: [`${REVIEW}/previsto-pessoal-360-escuro.png`],
    },
    {
      path: '/?escopo=casal',
      size: 'mobile',
      theme: 'dark',
      files: [`${REVIEW}/previsto-casal-360-escuro.png`],
    },
  ];
  for (const s of shots) {
    const context = await newContext(browser, s.size, 'sandro', s.theme);
    const page = await context.newPage();
    await page.goto(s.path);
    await settle(page);
    if (s.consolidated) {
      await page.getByRole('switch', { name: 'Com a minha parte do casal' }).click();
      await settle(page);
    }
    const block = page.getByRole('region', { name: 'Previsto do mês' });
    await expect(block).toBeVisible();
    if (s.size === 'mobile') {
      // Celular: o bloco sozinho (a página inteira fica longa demais para revisar).
      await block.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      for (const file of s.files) await block.screenshot({ path: file });
    } else {
      // Computador: a linha do bloco no meio da janela (com os vizinhos da linha).
      await block.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      await page.waitForTimeout(600);
      for (const file of s.files) {
        await page.screenshot({ path: file });
        if (file.startsWith(OUT)) await dumpBoxes(page, file.slice(OUT.length + 1), false);
      }
    }
    await context.close();
  }

  // A conta completa (PR #27, design §23.3.1): o valor com a seta abre o painel lateral (folha no
  // celular). Dezembro (o mês que vem no seed) tem os recorrentes a cair e a parcela já lançada;
  // novembro, a parcela de amanhã e o recorrente do dia 30.
  const openPanel = async (page: Page, path: string, overline: string) => {
    await page.goto(path);
    await settle(page);
    const block = page.getByRole('region', { name: 'Previsto do mês' });
    await block.scrollIntoViewIfNeeded();
    await block.getByRole('button', { name: /^Fim do mês com os recorrentes, / }).click();
    const dialog = page.getByRole('dialog', { name: /^[A-Z][a-zç]+ de \d{4}$/ });
    await expect(dialog.getByText(overline)).toBeVisible();
    await expect(dialog.getByRole('list').first()).toBeVisible();
    await page.mouse.move(1, 1);
    await settle(page);
    return dialog;
  };
  const panels: { file: string; size: Size; path: string; overline: string }[] = [
    {
      file: 'previsto-painel-1440-claro.png',
      size: 'desktop',
      path: '/?mes=2026-12',
      overline: 'Previsto do mês · Pessoal',
    },
    {
      file: 'previsto-painel-360-claro.png',
      size: 'mobile',
      path: '/?mes=2026-12',
      overline: 'Previsto do mês · Pessoal',
    },
    {
      file: 'previsto-painel-corrente-1440-claro.png',
      size: 'desktop',
      path: '/',
      overline: 'Previsto do mês · Pessoal',
    },
    {
      file: 'previsto-painel-casal-1440-claro.png',
      size: 'desktop',
      path: '/?escopo=casal&mes=2026-12',
      overline: 'Previsto do mês · Casal',
    },
  ];
  for (const s of panels) {
    const context = await newContext(browser, s.size, 'sandro');
    const page = await context.newPage();
    const dialog = await openPanel(page, s.path, s.overline);
    if (s.file.startsWith('previsto-painel-corrente')) {
      // Novembro: a lista do gasto é longa; a captura mostra a parte "Ainda vai cair".
      await dialog
        .getByRole('heading', { name: 'Lançados com data depois de hoje' })
        .evaluate((el) => {
          el.closest('section')?.parentElement?.scrollIntoView({ block: 'start' });
        });
      await page.waitForTimeout(600);
    }
    await snap(page, s.file);
    await context.close();
  }

  // Tocar numa linha: o editor abre por cima, com "← Previsto do mês".
  {
    const context = await newContext(browser, 'desktop', 'sandro');
    const page = await context.newPage();
    const dialog = await openPanel(page, '/?mes=2026-12', 'Previsto do mês · Pessoal');
    await dialog
      .getByRole('list', { name: /^Já lançado em / })
      .getByRole('button')
      .first()
      .click();
    const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
    await expect(
      editor.getByRole('button', { name: 'Voltar para o previsto do mês' }),
    ).toBeVisible();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(900);
    await snap(page, 'previsto-editor-1440-claro.png');
    await context.close();
  }

  // "Ver em Lançamentos" (novembro): o mês, só despesas, com "Próximos lançamentos" já aberto.
  {
    const context = await newContext(browser, 'desktop', 'sandro');
    const page = await context.newPage();
    const dialog = await openPanel(page, '/', 'Previsto do mês · Pessoal');
    await dialog.getByRole('link', { name: 'Ver em Lançamentos' }).click();
    await expect(page).toHaveURL(/proximos=aberto/);
    await settle(page);
    await expect(page.locator('details[open]').first()).toBeVisible();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(400);
    await snap(page, 'previsto-ver-lancamentos-1440-claro.png');
    await context.close();
  }

  for (const id of phoneIds) {
    const del = await sandro.delete(`/api/transactions/${id}`);
    expect(del.ok() || del.status() === 404, await del.text()).toBeTruthy();
  }
  for (const { req, id } of made) {
    expect((await req.post(`/api/recurring/${id}/cancel`)).ok()).toBeTruthy();
  }
  await sandro.dispose();
  await laura.dispose();
});

async function categoryId(
  req: APIRequestContext,
  key: string,
  householdId?: string,
): Promise<string> {
  const res = await req.get(
    householdId
      ? `/api/categories?context=household&householdId=${householdId}`
      : '/api/categories?context=personal',
  );
  const { items } = (await res.json()) as { items: { id: string; systemKey: string | null }[] };
  const c = items.find((x) => x.systemKey === key);
  if (!c) throw new Error(`categoria ${key} não encontrada`);
  return c.id;
}

/**
 * Status financeiro (ADR 0028 + revisão "próximo mês") e o ponto de partida em Preferências, com
 * o seed (hoje = 29/11/2026: novembro em andamento e dezembro como próximo, sem receita). Depois
 * lança um "Salário" com data 15/12 (o caso de uso: salário lançado à mão com data futura) e
 * captura de novo; define o ponto de partida, mostra o status com ele, remove pelo diálogo e
 * captura o aviso com "Desfazer". No fim apaga o salário: nada fica para os testes seguintes.
 * Também as telas do celular da auditoria (PR #24): o menu com o X e os filtros em folha.
 */
test('status financeiro, ponto de partida e o celular', async ({ browser, playwright }) => {
  const status = async (page: Page) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Status financeiro' })).toBeVisible();
    await expect(page.getByRole('region', { name: / Em andamento$/ })).toBeVisible();
  };
  await shoot(browser, {
    file: 'status-financeiro-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/status-financeiro',
    fullPage: true,
    action: status,
  });
  await shoot(browser, {
    file: 'status-financeiro-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/status-financeiro',
    fullPage: true,
    action: status,
  });

  // O salário de dezembro lançado à mão, com a data em que cai.
  const sandro = await api(playwright, 'sandro');
  const salary = await sandro.post('/api/transactions', {
    data: {
      context: 'personal',
      type: 'income',
      amountCents: 1_100_000,
      categoryId: await categoryId(sandro, 'salary'),
      occurredOn: '2026-12-15',
      description: 'Salário',
      paymentMethod: 'transfer',
      bank: 'itau',
    },
  });
  expect(salary.ok(), await salary.text()).toBeTruthy();
  const salaryId = ((await salary.json()) as { items: { id: string }[] }).items[0]?.id ?? '';
  await shoot(browser, {
    file: 'status-salario-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/status-financeiro',
    fullPage: true,
    action: status,
  });
  expect((await sandro.delete(`/api/transactions/${salaryId}`)).ok()).toBeTruthy();

  // Ponto de partida: preencher, salvar, ver no status, remover (diálogo) e o aviso com Desfazer.
  const context = await newContext(browser, 'desktop', 'sandro');
  const page = await context.newPage();
  await page.goto('/preferencias#ponto-de-partida');
  await settle(page);
  const section = page.locator('#ponto-de-partida');
  await section.getByLabel('Data').fill('2026-08-31');
  await section.getByText('Tinha dinheiro', { exact: true }).click();
  await section.getByLabel('Valor').fill('2.300,00');
  await section.getByLabel('Valor').blur();
  await expect(section.getByText(/^Em 31 de agosto de 2026 você tinha/)).toBeVisible();
  const centerSection = async () => {
    await section.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(700);
  };
  await centerSection();
  await snap(page, 'ponto-partida-1440-claro.png');
  await section.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Ponto de partida salvo', { exact: true })).toBeVisible();
  await expect(section.getByRole('button', { name: 'Remover ponto de partida' })).toBeVisible();

  const withStart = await newContext(browser, 'desktop', 'sandro');
  const statusPage = await withStart.newPage();
  await statusPage.goto('/status-financeiro');
  await settle(statusPage);
  await status(statusPage);
  await expect(statusPage.getByText(/você tinha R\$\s2\.300,00/)).toBeVisible();
  await snap(statusPage, 'status-ponto-1440-claro.png', true);
  await withStart.close();

  // Espera o aviso "salvo" sair para não aparecer junto do diálogo.
  await expect(page.getByText('Ponto de partida salvo', { exact: true })).toHaveCount(0, {
    timeout: 15_000,
  });
  await centerSection();
  await section.getByRole('button', { name: 'Remover ponto de partida' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Remover o ponto de partida?' });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(700);
  await snap(page, 'ponto-partida-remover-1440-claro.png');
  await dialog.getByRole('button', { name: 'Remover ponto de partida' }).click();
  await expect(page.getByText('Ponto de partida removido', { exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await snap(page, 'ponto-partida-removido-1440-claro.png');
  await context.close();
  const left = (await (await sandro.get('/api/me/starting-balance')).json()) as {
    startingBalance: unknown;
  };
  expect(left.startingBalance).toBeNull();
  await sandro.dispose();

  // Celular: o menu em folha com o X (sem alça) e os filtros de Lançamentos em "Filtros (n)".
  await shoot(browser, {
    file: 'menu-celular-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/status-financeiro',
    fullPage: false,
    action: async (p) => {
      await p
        .getByRole('group', { name: 'Ações principais' })
        .getByRole('button', { name: 'Menu' })
        .click();
      await expect(p.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'lancamentos-filtros-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&banco=nubank',
    fullPage: false,
    action: async (p) => {
      await expect(p.getByRole('button', { name: 'Filtros (2)' })).toBeVisible();
    },
  });
  await shoot(browser, {
    file: 'filtros-folha-360-claro.png',
    size: 'mobile',
    who: 'sandro',
    path: '/lancamentos?mes=2026-11&banco=nubank',
    fullPage: false,
    action: async (p) => {
      await p.getByRole('button', { name: 'Filtros (2)' }).click();
      await expect(p.getByRole('dialog', { name: 'Filtros' })).toBeVisible();
    },
  });
});

test('Claude: token criado e lista de tokens', async ({ browser, playwright }) => {
  const context = await newContext(browser, 'desktop', 'sandro');
  const page = await context.newPage();
  await page.goto('/preferencias/claude');
  await settle(page);
  await page.getByRole('button', { name: 'Criar token' }).click();
  const created = page.getByRole('dialog', { name: 'Token criado' });
  await expect(created).toBeVisible();
  await page.waitForTimeout(700);
  await snap(page, 'token-criado-1440-claro.png');
  await created.getByRole('button', { name: 'Já copiei' }).click();
  await expect(created).toHaveCount(0);
  await page.waitForTimeout(700);
  await snap(page, 'claude-tokens-1440-claro.png', true);
  await context.close();

  // Revoga o token criado (o banco é descartável, mas nenhum token fica valendo).
  const request = await api(playwright, 'sandro');
  const { items } = (await (await request.get('/api/tokens')).json()) as {
    items: { id: string; revokedAt: string | null }[];
  };
  for (const t of items.filter((x) => !x.revokedAt)) {
    expect((await request.delete(`/api/tokens/${t.id}`)).ok()).toBeTruthy();
  }
  await request.dispose();
});

test('sair do casal, ex-membro, convite e excluir conta', async ({ browser, playwright }) => {
  const sandro = await api(playwright, 'sandro');
  const laura = await api(playwright, 'laura');
  const householdId = (await me(sandro)).households[0]?.id;
  if (!householdId) throw new Error('seed sem casal');

  // Zera o saldo: Laura paga o que deve (acerto), como pela tela "Registrar acerto".
  const balance = (await (await sandro.get(`/api/households/${householdId}/balance`)).json()) as {
    debtorUserId: string | null;
    creditorUserId: string | null;
    amountCents: number;
  };
  if (balance.debtorUserId && balance.creditorUserId && balance.amountCents > 0) {
    const res = await laura.post(`/api/households/${householdId}/settlements`, {
      data: {
        fromUserId: balance.debtorUserId,
        toUserId: balance.creditorUserId,
        amountCents: balance.amountCents,
        settledOn: '2026-11-25',
        note: 'Pix do acerto',
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
  }

  await shoot(browser, {
    file: 'sair-casal-confirmar-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    action: async (page) => {
      await page.getByRole('button', { name: 'Sair do casal' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Sair do casal?' })).toBeVisible();
    },
  });

  // Laura sai; Sandro fica e vê o histórico com ela como ex-membro.
  const left = await laura.post(`/api/households/${householdId}/leave`, { data: {} });
  expect(left.ok(), await left.text()).toBeTruthy();
  // Sair do casal cancela os recorrentes do casal (os gerados ficam no histórico).
  await shoot(browser, {
    file: 'recorrentes-casal-cancelados-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/lancamentos/recorrentes?escopo=casal',
    fullPage: true,
  });
  await shoot(browser, {
    file: 'casal-ex-membro-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
  });

  // Convite novo (o link aparece uma vez) e a tela que a pessoa convidada abre no celular.
  let inviteUrl = '';
  await shoot(browser, {
    file: 'convite-criar-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/?escopo=casal',
    action: async (page) => {
      await page.getByRole('button', { name: 'Gerar link de convite' }).first().click();
      const field = page.getByLabel('Link de convite');
      await expect(field).toHaveValue(/\/convite#/);
      inviteUrl = await field.inputValue();
    },
  });
  expect(inviteUrl).toContain('/convite#');
  await shoot(browser, {
    file: 'convite-abrir-360-claro.png',
    size: 'mobile',
    path: new URL(inviteUrl).pathname + new URL(inviteUrl).hash,
    fullPage: true,
    action: async (page) => {
      await expect(page.getByRole('heading', { level: 1 })).toContainText('convid');
    },
  });

  // Excluir conta exige estar fora do casal: Sandro sai também (saldo zerado) e só ABRE o diálogo.
  const sandroLeft = await sandro.post(`/api/households/${householdId}/leave`, { data: {} });
  expect(sandroLeft.ok(), await sandroLeft.text()).toBeTruthy();
  await shoot(browser, {
    file: 'excluir-conta-1440-claro.png',
    size: 'desktop',
    who: 'sandro',
    path: '/preferencias',
    action: async (page) => {
      await page.getByRole('button', { name: 'Excluir minha conta' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Excluir sua conta?' })).toBeVisible();
    },
  });

  await sandro.dispose();
  await laura.dispose();
});
