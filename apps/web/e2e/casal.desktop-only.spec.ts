import { expect, test, type Browser } from '@playwright/test';
import { LAURA, openLaunch, pick, SANDRO, unique } from './helpers';

async function as(browser: Browser, state: string) {
  const context = await browser.newContext({
    storageState: state,
    viewport: { width: 1500, height: 1000 },
  });
  return { context, page: await context.newPage() };
}

test('casal: Sandro lança no casal → Laura vê; acerto zera o saldo', async ({ browser }) => {
  const description = unique('E2E casal');
  const sandro = await as(browser, SANDRO);
  const laura = await as(browser, LAURA);

  // Sandro lança uma despesa do casal paga por ele.
  await sandro.page.goto('/?escopo=casal');
  await expect(sandro.page.getByTestId('balance-sentence')).toBeVisible();
  const dialog = await openLaunch(sandro.page);
  await expect(dialog.getByRole('radio', { name: 'Casal' })).toBeChecked();
  await dialog.getByLabel('Valor').fill('80,00');
  await dialog.getByRole('textbox', { name: 'Descrição' }).fill(description);
  await pick(sandro.page, 'Categoria', 'Mercado');
  await expect(dialog.getByRole('radio', { name: 'Você' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Lançar' }).click();
  await expect(dialog).toBeHidden();

  // Laura vê a despesa no espaço do casal, com quem pagou do ponto de vista dela.
  await laura.page.goto('/?escopo=casal');
  const latest = laura.page.getByRole('region', { name: 'Últimas despesas do casal' });
  const item = latest.getByRole('listitem').filter({ hasText: description });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Sandro pagou');

  // Sandro registra o acerto sugerido: vocês ficam quites (para os dois).
  await sandro.page.reload();
  await sandro.page.getByRole('button', { name: 'Registrar acerto', exact: true }).click();
  const settle = sandro.page.getByRole('dialog', { name: 'Registrar acerto' });
  await settle.getByLabel(/Observação/).fill('E2E acerto');
  await settle.getByRole('button', { name: 'Registrar acerto' }).click();
  await expect(sandro.page.getByTestId('balance-sentence')).toHaveText('Vocês estão quites');
  await laura.page.reload();
  await expect(laura.page.getByTestId('balance-sentence')).toHaveText('Vocês estão quites');

  // Limpeza: desfaz o acerto e exclui a despesa (o seed volta ao estado anterior).
  const acertos = sandro.page.getByRole('region', { name: 'Acertos' });
  await acertos
    .getByRole('button', { name: /^Excluir acerto/ })
    .first()
    .click();
  await sandro.page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Excluir acerto' })
    .click();
  await expect(sandro.page.getByTestId('balance-sentence')).not.toHaveText('Vocês estão quites');
  await sandro.page.goto(`/lancamentos?escopo=casal&q=${encodeURIComponent(description)}`);
  await sandro.page.getByRole('button', { name: new RegExp(description) }).click();
  await sandro.page
    .getByRole('dialog', { name: 'Editar lançamento' })
    .getByRole('button', { name: 'Excluir' })
    .click();
  await sandro.page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(sandro.page.getByRole('button', { name: new RegExp(description) })).toBeHidden();

  await sandro.context.close();
  await laura.context.close();
});
