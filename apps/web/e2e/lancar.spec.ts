import { expect, test } from '@playwright/test';
import { kpiCents, openLaunch, pick, SANDRO, unique } from './helpers';

test.use({ storageState: SANDRO });

test('lançar despesa → aparece no dashboard e na lista → editar → excluir', async ({ page }) => {
  const description = unique('E2E mercado');

  await page.goto('/');
  const before = await kpiCents(page, 'Gasto');

  const dialog = await openLaunch(page);
  await dialog.getByLabel('Valor').fill('12,34');
  await dialog.getByRole('textbox', { name: 'Descrição' }).fill(description);
  await pick(page, 'Categoria', 'Mercado');
  // Banco: obrigatório no pessoal — sem escolher, o formulário avisa e não envia.
  await dialog.getByRole('button', { name: 'Lançar' }).click();
  await expect(dialog.getByText('Escolha o banco.')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Bradesco' })).toBeFocused();
  // O rádio é visualmente oculto (segmentado): clica-se no botão, como a pessoa faz.
  await dialog.getByRole('group', { name: 'Banco' }).getByText('Nubank', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Lançar' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Despesa lançada').first()).toBeVisible();

  // Dashboard: o gasto do mês sobe exatamente R$ 12,34 (o total vem da API).
  await expect.poll(() => kpiCents(page, 'Gasto')).toBe(before + 1234);

  // Lista: aparece, filtrável pela busca.
  await page.goto(`/lancamentos?q=${encodeURIComponent(description)}`);
  const row = page.getByRole('button', { name: new RegExp(description) });
  await expect(row).toBeVisible();
  await expect(row).toContainText('R$ 12,34');
  await expect(row).toContainText('Nubank');

  // Filtro Banco na URL: "Itaú" esconde, "Nubank" mostra.
  await page.goto(`/lancamentos?q=${encodeURIComponent(description)}&banco=itau`);
  await expect(
    page.getByRole('heading', { name: 'Nada encontrado com esses filtros' }),
  ).toBeVisible();
  await page.goto(`/lancamentos?q=${encodeURIComponent(description)}&banco=nubank`);
  await expect(row).toBeVisible();

  // Editar.
  await row.click();
  const editor = page.getByRole('dialog', { name: 'Editar lançamento' });
  await expect(editor.getByLabel('Valor')).toHaveValue('12,34');
  await editor.getByLabel('Valor').fill('20');
  await editor.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(editor).toBeHidden();
  await expect(row).toContainText('R$ 20,00');

  // Excluir (com confirmação).
  await row.click();
  await page
    .getByRole('dialog', { name: 'Editar lançamento' })
    .getByRole('button', { name: 'Excluir' })
    .click();
  const confirm = page.getByRole('alertdialog', { name: 'Excluir lançamento?' });
  await confirm.getByRole('button', { name: 'Excluir' }).click();
  await expect(row).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Nada encontrado com esses filtros' }),
  ).toBeVisible();

  await page.goto('/');
  await expect.poll(() => kpiCents(page, 'Gasto')).toBe(before);
});
