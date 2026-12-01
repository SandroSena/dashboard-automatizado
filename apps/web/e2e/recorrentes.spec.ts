import { expect, test } from '@playwright/test';
import { pick, SANDRO, unique } from './helpers';

test.use({ storageState: SANDRO });

/**
 * Recorrentes (ADR 0027): criar um pessoal pela aba Lançamentos → Recorrentes, vê-lo na
 * lista e cancelar (vai para "Cancelados"). Dia 28: a 1ª cobrança não é hoje (nada é lançado
 * nos totais do seed, salvo no dia 28).
 */
test('criar recorrente pessoal, ver na aba e cancelar', async ({ page }) => {
  const name = unique('E2E Streaming');
  await page.goto('/lancamentos');
  await page
    .getByRole('navigation', { name: 'Lançamentos e recorrentes' })
    .getByRole('link', { name: 'Recorrentes' })
    .click();
  await expect(page).toHaveURL(/\/lancamentos\/recorrentes/);
  await expect(page.getByRole('heading', { level: 1, name: 'Recorrentes' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo recorrente' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
  await expect(dialog.getByText('Só o que tem o mesmo valor todo mês')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Despesa' })).toBeChecked();
  await dialog.getByRole('textbox', { name: 'Descrição' }).fill(name);
  await dialog.getByLabel('Valor por mês').fill('34,90');
  await pick(page, 'Categoria', 'Assinaturas');
  await dialog.getByText('Nubank', { exact: true }).click();
  await expect(
    dialog.getByText('Escolha o dia da cobrança para ver as próximas datas.'),
  ).toBeVisible();
  await dialog.getByLabel('Dia da cobrança').fill('28');
  // Prévia calculada pela API (POST /api/recurring/preview).
  await expect(dialog.getByText(/Próximos lançamentos: 28\/\d{2}\/\d{4}, 28\//)).toBeVisible();
  await dialog.getByRole('button', { name: 'Criar recorrente' }).click();
  await expect(dialog).toBeHidden();

  const active = page.getByRole('list', { name: 'Recorrentes ativos' });
  const row = active.getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Todo dia 28');
  await expect(row).toContainText('R$ 34,90');

  await row.click();
  const editor = page.getByRole('dialog', { name: 'Editar recorrente' });
  await expect(editor.getByText(/Próximos lançamentos:/)).toBeVisible();
  await editor.getByRole('button', { name: 'Cancelar recorrente' }).click();
  const confirm = page.getByRole('alertdialog', { name: `Cancelar o recorrente ${name}?` });
  await expect(confirm).toContainText('Nenhum lançamento novo será criado');
  await confirm.getByRole('button', { name: 'Cancelar recorrente' }).click();
  await expect(confirm).toBeHidden();

  await expect(active.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await page.getByText(/^Cancelados \(\d+\)$/).click();
  await expect(
    page
      .getByRole('list', { name: 'Recorrentes cancelados' })
      .getByRole('button', { name: new RegExp(`^${name}`) }),
  ).toBeVisible();
});

/** Casal: o seed tem o "Seguro residencial" (R$ 89,75, criado pelo Sandro): metade da API. */
test('casal: "Sua metade" vem da API', async ({ page }) => {
  await page.goto('/lancamentos/recorrentes?escopo=casal');
  await expect(
    page.getByRole('list', { name: 'Recorrentes ativos' }).getByRole('button', {
      name: /^Seguro residencial/,
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Resumo dos recorrentes')).toContainText(/Sua metade: R\$\s[\d.,]+/);
});

/**
 * Receita recorrente (revisão 2026-12-01 do ADR 0027): só no pessoal. Cria um salário fixo, vê o
 * "+" na lista e o resumo "Receitas por mês" (do `summary` da API) e cancela para não sobrar nada
 * nos totais (dia 28: só lança na criação se hoje for 28).
 */
test('criar receita recorrente pessoal e cancelar', async ({ page }) => {
  const name = unique('E2E Salário fixo');
  await page.goto('/lancamentos/recorrentes?escopo=pessoal');
  await page.getByRole('button', { name: 'Novo recorrente' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Novo recorrente' });
  await dialog.getByText('Receita', { exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Descrição' }).fill(name);
  await dialog.getByLabel('Valor por mês').fill('1.234,00');
  await pick(page, 'Categoria', 'Salário');
  await dialog.getByText('Itaú', { exact: true }).click();
  await dialog.getByLabel('Dia do recebimento').fill('28');
  await dialog.getByRole('button', { name: 'Criar recorrente' }).click();
  await expect(dialog).toBeHidden();

  const active = page.getByRole('list', { name: 'Recorrentes ativos' });
  const row = active.getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(row).toContainText('+R$ 1.234,00');
  await expect(page.getByLabel('Resumo dos recorrentes')).toContainText('Receitas por mês');

  await row.click();
  const editor = page.getByRole('dialog', { name: 'Editar recorrente' });
  await expect(editor.getByRole('radio', { name: 'Despesa' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Cancelar recorrente' }).click();
  await page
    .getByRole('alertdialog', { name: `Cancelar o recorrente ${name}?` })
    .getByRole('button', { name: 'Cancelar recorrente' })
    .click();
  await expect(active.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveCount(0);
});
