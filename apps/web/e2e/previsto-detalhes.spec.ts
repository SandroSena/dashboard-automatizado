import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

/** Mês que vem (São Paulo), `AAAA-MM`: todos os recorrentes ativos do seed caem nele. */
function nextMonth(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
  const [y = 0, m = 0] = today.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${String(d.getUTCFullYear())}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function openPanel(page: Page) {
  await page.goto(`/?mes=${nextMonth()}`);
  const block = page.getByRole('region', { name: 'Previsto do mês' });
  await block.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await block.getByRole('button', { name: /^Fim do mês com os recorrentes, / }).click();
  const panel = page.getByRole('dialog', { name: /^[A-Z][a-zç]+ de \d{4}$/ });
  await expect(panel.getByText('Previsto do mês · Pessoal')).toBeVisible();
  // Abrir o painel muda só a URL (`?previsto`): a página não pode pular para o topo.
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThan(2);
  await expect(panel.getByRole('table', { name: 'A conta do mês' })).toBeVisible();
  await expect(
    panel.getByRole('list', { name: /^Recorrentes que ainda vão cair em / }),
  ).toBeVisible();
  return panel;
}

/**
 * "Previsto do mês" → a conta completa (C1 + P1 + B1): o total abre o painel; um recorrente abre
 * "Editar recorrente" por cima com "← Previsto do mês"; "Ver em Lançamentos" abre o mês com
 * "Próximos lançamentos/Próximas parcelas" já aberto. Só leitura (nada é salvo).
 */
test('conta completa do previsto: recorrente por cima, volta e Ver em Lançamentos', async ({
  page,
}) => {
  let panel = await openPanel(page);
  await expect(page).toHaveURL(/previsto=true/);

  await panel
    .getByRole('list', { name: /^Recorrentes que ainda vão cair em / })
    .getByRole('button')
    .first()
    .click();
  const editor = page.getByRole('dialog', { name: 'Editar recorrente' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Voltar para o previsto do mês' }).click();
  await expect(editor).toBeHidden();
  panel = page.getByRole('dialog', { name: /^[A-Z][a-zç]+ de \d{4}$/ });
  await expect(panel.getByRole('table', { name: 'A conta do mês' })).toBeVisible();

  await panel.getByRole('link', { name: 'Ver em Lançamentos' }).click();
  await expect(page).toHaveURL(/\/lancamentos\?.*proximos=aberto/);
  const upcoming = page
    .locator('details')
    .filter({ hasText: /Próxim(as parcelas|os lançamentos)/ });
  if ((await upcoming.count()) > 0) {
    await expect(upcoming.first()).toHaveAttribute('open', '');
  }
});
