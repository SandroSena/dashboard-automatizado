import { expect, test } from '@playwright/test';
import { SANDRO } from './helpers';

/**
 * Fase 7 ("Mês em foco", opção A) com a API real e o seed (nov/2026, com outubro de histórico):
 * régua do mês, Ritmo, Dias do mês pelo teclado (lista do dia), Destaques e o casal só com
 * despesas do casal. Desktop e 360.
 */
test.use({ storageState: SANDRO });

/**
 * Destaques vêm ocultos no padrão (2026-11-29): aqui o painel lido da API os mostra, como faria
 * quem os liga em "Editar painel" — sem gravar nada no banco de dev compartilhado.
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/dashboard/layout?**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as { context: string };
    const id = body.context === 'household' ? 'household-highlights' : 'highlights';
    await route.fulfill({
      response: res,
      json: {
        ...body,
        layout: { version: 1, widgets: [{ id, visible: true }] },
        newWidgetIds: [],
      },
    });
  });
});

test('pessoal: régua, ritmo, calendário com teclado e destaques', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/, Sandro/);
  // Topo (Fase 2 premium): o saldo é o número principal; a frase diz o que entrou e saiu.
  const hero = page.getByRole('region', { name: /, Sandro/ });
  await expect(hero.getByText('Sobram até agora')).toBeVisible();
  await expect(hero.getByTestId('hero-figure')).toContainText(/R\$\s?[\d.]+,\d{2}/);
  await expect(
    hero.getByText(/Entrou R\$\s[\d.,]+ e saiu R\$\s[\d.,]+ até agora em/),
  ).toBeVisible();

  const ruler = page.getByTestId('month-ruler');
  await expect(ruler).toContainText('O mês até aqui');
  await expect(ruler).toContainText(/do que entrou/);
  await expect(ruler.locator('[data-pace]')).toBeVisible();

  const pace = page.getByRole('figure', { name: 'Ritmo do mês' });
  await expect(pace.getByTestId('month-pace-chart')).toBeVisible();
  // Com histórico (outubro no seed), o mês anterior entra pontilhado para comparar.
  await expect(pace.getByText(/Outubro, para comparar/).first()).toBeVisible();

  const grid = page.getByRole('grid', { name: /Gasto por dia em/ });
  await grid.scrollIntoViewIfNeeded();
  const top = grid.getByRole('button', { name: /o maior do mês/ });
  await top.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(top).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Aluguel');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const highlights = page.getByRole('region', { name: 'Destaques' });
  await expect(highlights).toContainText('Maior gasto');
  await expect(highlights).toContainText('Categoria que mais pesou');
  // P4: com outubro no seed, a média por dia ganha a variação vs o mês anterior inteiro.
  const average = highlights.getByRole('listitem').filter({ hasText: 'Média por dia' });
  await expect(average).toContainText(/[−+]?\d+,\d%\s*vs out\/26/);
  await expect(average).toContainText(/Outubro inteiro: R\$\s[\d.,]+ por dia/);
  await expect(average.locator('[data-tone]')).toBeVisible();
});

test('com a minha parte do casal: a régua usa o consolidado e diz isso', async ({ page }) => {
  await page.goto('/?consolidado=true');
  await expect(page.getByLabel('Resumo do mês com a sua parte do casal')).toBeVisible();
  const ruler = page.getByTestId('month-ruler');
  await expect(ruler).toHaveAttribute('data-basis', 'consolidated');
  await expect(
    ruler.getByRole('heading', { name: 'O mês até aqui · com a sua parte do casal' }),
  ).toBeVisible();
  await expect(ruler).toContainText(/do que entrou/);
  await expect(ruler.locator('[data-pace]')).toBeVisible();
});

test('casal: ritmo, dias e destaques só com despesas do casal', async ({ page }) => {
  await page.goto('/?escopo=casal');
  await expect(page.getByTestId('balance-sentence')).toBeVisible();
  await expect(page.getByTestId('month-ruler')).toHaveCount(0);
  await expect(
    page.getByRole('figure', { name: 'Ritmo do casal' }).getByTestId('month-pace-chart'),
  ).toBeVisible();
  const highlights = page.getByRole('region', { name: 'Destaques do casal' });
  await expect(highlights).toContainText('Maior despesa');
  // Nada pessoal (o Aluguel é pessoal do Sandro).
  await expect(highlights).not.toContainText('Aluguel');
  // P4: a 1ª despesa do casal no seed é de out/26, então outubro é o 1º mês de uso e a média de
  // novembro não compara (só a partir do 3º mês — decisão de 2026-11-25). No casal, sem variação
  // a linha "Média por dia" não entra: a média aparece na linha da estimativa.
  await expect(highlights.getByRole('listitem').filter({ hasText: 'Média por dia' })).toHaveCount(
    0,
  );
  await expect(highlights).toContainText(/Média de R\$\s[\d.,]+ por dia no casal/);
  await expect(page.getByRole('grid', { name: /Gasto por dia em/ })).toBeVisible();
});
