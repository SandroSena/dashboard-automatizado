import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
  type PlaywrightWorkerArgs,
} from '@playwright/test';
import { LAURA, SANDRO } from './helpers';

/**
 * Capturas dos gastos recorrentes (ADR 0027) para a revisão de design, em
 * `apps/web/e2e/.capturas/recorrentes/`, fora do git (1440 claro e 360 escuro). Só com `CAPTURE=1`:
 * `CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop recorrentes-capturas`.
 * Usa os recorrentes do seed; as telas do lançamento gerado e dos piores casos criam dados
 * pela API (rode `pnpm db:seed` depois para voltar ao seed).
 */
test.skip(!process.env.CAPTURE, 'capturas só com CAPTURE=1');

const OUT = 'e2e/.capturas/recorrentes';
const ORIGIN = 'http://localhost:5173';

const SHOTS = [
  { size: '1440', width: 1440, height: 1000, theme: 'light' },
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

async function snap(page: Page, slug: string, shot: Shot, fullPage = false) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${OUT}/${slug}-${shot.size}-${themeName[shot.theme]}.png`,
    fullPage,
  });
}

const STATES: { slug: string; fullPage?: boolean; run: (page: Page) => Promise<void> }[] = [
  {
    slug: 'lista-pessoal',
    fullPage: true,
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes');
      await expect(page.getByRole('list', { name: 'Recorrentes ativos' })).toBeVisible();
    },
  },
  {
    slug: 'lista-casal',
    fullPage: true,
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes?escopo=casal');
      await expect(page.getByRole('list', { name: 'Recorrentes ativos' })).toBeVisible();
    },
  },
  {
    slug: 'criar-pessoal',
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes?recorrente=novo');
      const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
      await dialog.getByLabel('Dia da cobrança').fill('5');
      await expect(dialog.getByText(/Próximos lançamentos:/)).toBeVisible();
    },
  },
  {
    slug: 'criar-casal',
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes?recorrente=novo&escopo=casal');
      const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
      await expect(dialog.getByText('Quem paga', { exact: true })).toBeVisible();
      await dialog.getByLabel('Dia da cobrança').fill('5');
      await expect(dialog.getByText(/Cada um divide meio a meio/)).toBeVisible();
      await dialog.getByLabel('Dia da cobrança').scrollIntoViewIfNeeded();
    },
  },
  {
    slug: 'editar-dia',
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes');
      await page.getByRole('button', { name: /^Netflix/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Editar recorrente' });
      await dialog.getByLabel('Dia da cobrança').fill('20');
      await expect(dialog.getByText(/Próximos lançamentos: 20\//)).toBeVisible();
    },
  },
  {
    slug: 'editar-valor',
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes');
      await page.getByRole('button', { name: /^Netflix/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Editar recorrente' });
      await dialog.getByLabel('Valor por mês').fill('65,90');
      await expect(dialog.getByText(/O novo valor vale/)).toBeVisible();
    },
  },
  {
    slug: 'cancelar',
    run: async (page) => {
      await page.goto('/lancamentos/recorrentes');
      await page.getByRole('button', { name: /^Netflix/ }).click();
      await page
        .getByRole('dialog', { name: 'Editar recorrente' })
        .getByRole('button', { name: 'Cancelar recorrente' })
        .click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
    },
  },
  {
    slug: 'lancar-atalho',
    run: async (page) => {
      await page.goto('/lancamentos');
      await page.getByRole('button', { name: 'Lançar', exact: true }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Lançar' });
      await dialog.getByRole('button', { name: 'Criar como recorrente' }).scrollIntoViewIfNeeded();
    },
  },
];

/** O seed não tem recorrentes do casal: um de cada membro (quem paga = quem criou). */
test('preparar recorrentes do casal', async ({ playwright }) => {
  for (const [who, body] of [
    [
      SANDRO,
      { description: 'Condomínio', amountCents: 68_000, dayOfMonth: 10, paymentMethod: 'boleto' },
    ],
    [
      LAURA,
      {
        description: 'Internet da casa',
        amountCents: 11_990,
        dayOfMonth: 15,
        paymentMethod: 'debit',
      },
    ],
  ] as const) {
    const req = await api(playwright, who);
    const me = (await (await req.get('/api/me')).json()) as { households: { id: string }[] };
    const householdId = me.households[0]?.id ?? '';
    const list = await req.get(
      `/api/recurring?context=household&householdId=${householdId}&status=active`,
    );
    const { items } = (await list.json()) as { items: { description: string }[] };
    if (!items.some((r) => r.description === body.description)) {
      const res = await req.post('/api/recurring', {
        data: {
          context: 'household',
          householdId,
          categoryId: await categoryId(req, 'housing', householdId),
          ...body,
        },
      });
      expect(res.ok()).toBeTruthy();
    }
    await req.dispose();
  }
});

for (const shot of SHOTS) {
  for (const s of STATES) {
    test(`${s.slug} ${shot.size} ${shot.theme}`, async ({ browser }) => {
      const { context, page } = await open(browser, shot);
      await s.run(page);
      await snap(page, s.slug, shot, s.fullPage);
      await context.close();
    });
  }
}

async function api(playwright: PlaywrightWorkerArgs['playwright'], storageState: string = SANDRO) {
  return playwright.request.newContext({
    baseURL: ORIGIN,
    storageState,
    extraHTTPHeaders: { origin: ORIGIN },
  });
}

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
  if (!c) throw new Error(key);
  return c.id;
}

/** "Spotify" cobrado hoje: o lançamento gerado aparece na lista com o selo. */
test('gerado: selo na lista e editor', async ({ browser, playwright }) => {
  const req = await api(playwright);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  const created = await req.post('/api/recurring', {
    data: {
      context: 'personal',
      description: 'Spotify',
      amountCents: 2190,
      categoryId: await categoryId(req, 'subscriptions'),
      paymentMethod: 'credit',
      bank: 'nubank',
      dayOfMonth: Number(today.slice(8)),
    },
  });
  expect(created.ok()).toBeTruthy();
  const { generated, recurring } = (await created.json()) as {
    generated: { id: string }[];
    recurring: { id: string };
  };
  const recurringId = recurring.id;
  const tx = generated[0];
  expect(tx).toBeDefined();
  for (const shot of SHOTS) {
    const { context, page } = await open(browser, shot);
    await page.goto('/lancamentos');
    const row = page.getByRole('button', { name: /^Spotify/ }).first();
    await expect(row).toBeVisible();
    await row.scrollIntoViewIfNeeded();
    await snap(page, 'lancamentos-selo', shot);
    await page.goto(`/lancamentos?lancamento=${tx?.id ?? ''}`);
    await expect(page.getByText(/Gerado pelo recorrente Spotify/)).toBeVisible();
    await snap(page, 'editor-gerado', shot);
    // "Ver lançamentos" do recorrente: lista filtrada pela API + aviso "Gerados por …".
    await page.goto(`/lancamentos?recorrente=${recurringId}`);
    await expect(page.getByText(/Gerados por/)).toBeVisible();
    await snap(page, 'ver-lancamentos', shot);
    await context.close();
  }
  await req.dispose();
});

/** Piores casos (skill break-ui): descrição de 200 caracteres, valor alto, R$ 0,01, dia 31. */
test('piores casos', async ({ browser, playwright }) => {
  const req = await api(playwright);
  const cat = await categoryId(req, 'education');
  const long =
    'Mensalidade da escola de inglês das crianças — unidade Vila Mariana (desconto de irmãos), material didático incluso e transporte escolar de ida e volta às terças e quintas-feiras do ano letivo';
  for (const body of [
    { description: long.slice(0, 200), amountCents: 148_735, dayOfMonth: 30, bank: 'bradesco' },
    {
      description: 'Financiamento do apartamento',
      amountCents: 1_487_352,
      dayOfMonth: 31,
      bank: 'itau',
    },
    { description: 'Pá', amountCents: 1, dayOfMonth: 1, bank: 'other' },
  ]) {
    const res = await req.post('/api/recurring', {
      data: { context: 'personal', categoryId: cat, paymentMethod: 'boleto', ...body },
    });
    expect(res.ok()).toBeTruthy();
  }
  for (const shot of SHOTS) {
    const { context, page } = await open(browser, shot);
    await page.goto('/lancamentos/recorrentes');
    await expect(page.getByRole('button', { name: /^Pá/ })).toBeVisible();
    await snap(page, 'piores-casos', shot, true);
    await context.close();
  }
  await req.dispose();
});
