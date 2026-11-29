import { expect, test } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

/** Mês civil em São Paulo ("2026-11"), mais `delta` meses. */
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

const title = (ym: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${ym}-15T12:00:00Z`),
  );

/**
 * Fase 6 (seed: "Seguro do carro" em 10x, set/26 → jun/27): o seletor oferece meses futuros,
 * o painel do mês futuro só mostra o já lançado, e a compra inteira abre pela lista "Só
 * parcelados", com o caminho parcela → editor → compra → volta.
 */
test('parcelas: mês futuro no painel, "Só parcelados" e compra inteira', async ({ page }) => {
  const next = monthPlus(1);
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Mês' }).click();
  const upcoming = page.getByRole('group', { name: /Próximos meses/ });
  await expect(upcoming).toBeVisible();
  await upcoming.getByRole('option', { name: title(next) }).click();
  await expect(page).toHaveURL(new RegExp(`mes=${next}`));
  // Por papel (não por texto): na troca de mês a cópia dos skeletons (`lib/motion.ts`, ≤300ms,
  // aria-hidden) pode repetir o aviso por cima; a consulta por papel ignora a cópia.
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Mês futuro: aqui só aparece o que já foi lançado, como parcelas.' }),
  ).toBeVisible();
  const strip = page.getByLabel('Resumo do mês (mês futuro)');
  await expect(strip).toContainText('Já lançado');
  await expect(strip).toContainText('Aparece quando o mês começar');

  // Lançamentos → "Só parcelados" → uma linha por compra → painel da compra.
  await page.goto('/lancamentos');
  await page.getByRole('button', { name: 'Só parcelados' }).click();
  await expect(page).toHaveURL(/parcelados=true/);
  const list = page.getByRole('list', { name: 'Compras parceladas' });
  const row = list.getByRole('button', { name: /^Seguro do carro, 10x/ });
  await expect(row).toBeVisible();
  await row.click();
  const panel = page.getByRole('dialog', { name: 'Seguro do carro' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Total da compra');
  await expect(panel).toContainText('R$ 3.129,00');
  await expect(panel.getByRole('listitem')).toHaveCount(10);

  // Tocar numa parcela abre o editor só dela; "Ver a compra inteira" volta ao painel.
  await panel.getByRole('button', { name: /^Parcela 4\/10/ }).click();
  const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
  await expect(editor).toContainText(/Parcela 4 de 10 de uma compra de R\$\s3\.129,00/);
  await editor.getByRole('button', { name: 'Ver a compra inteira' }).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Parcela 4\/10.*aberta$/ })).toBeVisible();
  await panel.getByRole('button', { name: 'Voltar para a parcela 4' }).click();
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
});

/**
 * Editar parcelas em lote (só esta / esta e as próximas / todas): cria uma compra pessoal em 4x
 * pela API, troca o banco da parcela 2 "e as próximas" e confere na API que a 1ª não mudou;
 * mudar o valor deixa as opções em lote indisponíveis. A compra é apagada no fim.
 */
test('editar parcelas: "Esta e as próximas" troca o banco a partir da escolhida', async ({
  page,
  playwright,
}) => {
  const origin = 'http://localhost:5173';
  const req = await playwright.request.newContext({
    baseURL: origin,
    storageState: SANDRO,
    extraHTTPHeaders: { origin },
  });
  const description = `E2E Notebook ${String(Date.now()).slice(-7)}`;
  const cats = (await (await req.get('/api/categories?context=personal')).json()) as {
    items: { id: string; kind: string }[];
  };
  const created = await req.post('/api/transactions', {
    data: {
      context: 'personal',
      type: 'expense',
      amountCents: 400_000,
      categoryId: cats.items.find((c) => c.kind === 'expense')?.id,
      occurredOn: `${monthPlus(0)}-05`,
      description,
      paymentMethod: 'credit',
      bank: 'nubank',
      installments: 4,
    },
  });
  expect(created.ok()).toBeTruthy();
  const { items } = (await created.json()) as { items: { id: string }[] };
  try {
    await page.goto(`/lancamentos?lancamento=${items[1]?.id ?? ''}`);
    const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
    const group = editor.getByRole('group', { name: 'Aplicar as alterações em' });
    await expect(group.getByRole('radio', { name: /Só esta parcela/ })).toBeChecked();

    // Valor alterado: só esta parcela.
    await editor.getByLabel('Valor').fill('999');
    await expect(group.getByRole('radio', { name: /Esta e as próximas/ })).toBeDisabled();
    await expect(group).toContainText('Valor, data e tipo mudam só nesta parcela.');
    await editor.getByLabel('Valor').fill('1.000,00');
    await expect(group.getByRole('radio', { name: /Esta e as próximas/ })).toBeEnabled();

    await editor.getByRole('group', { name: 'Banco' }).getByText('Itaú', { exact: true }).click();
    await group.getByText('Esta e as próximas').click();
    await editor.getByRole('button', { name: 'Salvar parcelas' }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByText('3 parcelas atualizadas').first()).toBeVisible();

    const banks = await Promise.all(
      items.map(async (t) => {
        const res = await req.get(`/api/transactions/${t.id}`);
        return ((await res.json()) as { bank: string }).bank;
      }),
    );
    expect(banks).toEqual(['nubank', 'itau', 'itau', 'itau']);
  } finally {
    await req.delete(`/api/transactions/${items[0]?.id ?? ''}?scope=following`);
    await req.dispose();
  }
});
