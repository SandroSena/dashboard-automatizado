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
  await expect(
    page.getByText('Mês futuro: aqui só aparece o que já foi lançado, como parcelas.'),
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
