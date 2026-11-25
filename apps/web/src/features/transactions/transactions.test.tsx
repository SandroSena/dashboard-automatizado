import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, session } from '@/test/api-mocks';
import { CAT, fake, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';

const DESKTOP = '(min-width: 64rem)';

async function pickOption(h: AppHarness, label: string, option: string | RegExp) {
  await h.user.click(h.screen.getByRole('combobox', { name: label }));
  await h.user.click(await h.screen.findByRole('option', { name: option }));
}

async function openLaunch(h: AppHarness) {
  await h.user.click(await h.screen.findByRole('button', { name: 'Lançar' }));
  return h.screen.findByRole('dialog', { name: 'Lançar' });
}

describe('Lançar (formulário completo)', () => {
  it('lança despesa pessoal: valor pt-BR vira centavos, data de hoje por padrão', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const dialog = await openLaunch(h);
    expect(within(dialog).getByLabelText('Data')).toHaveValue(today());
    await h.user.type(within(dialog).getByLabelText('Valor'), '1.234,56');
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Notebook novo');
    await pickOption(h, 'Categoria', 'Outros');
    await h.user.click(within(dialog).getByRole('button', { name: 'Lançar' }));

    await waitFor(() => {
      expect(h.screen.queryByRole('dialog', { name: 'Lançar' })).not.toBeInTheDocument();
    });
    const created = fake.transactions.find((t) => t.description === 'Notebook novo');
    expect(created).toMatchObject({
      amountCents: 123456,
      occurredOn: today(),
      type: 'expense',
      context: 'personal',
      category: { id: CAT.other },
    });
    // Aparece na lista (otimista + recarga).
    expect(await h.screen.findByRole('button', { name: /Notebook novo/ })).toBeVisible();
  });

  it('mostra erros de campo em pt-BR sem enviar', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    const dialog = await openLaunch(h);
    await h.user.type(within(dialog).getByLabelText('Valor'), 'abc');
    await h.user.click(within(dialog).getByRole('button', { name: 'Lançar' }));
    expect(await within(dialog).findByText('Digite um valor, como 45,90.')).toBeVisible();
    expect(within(dialog).getByText('Descreva o lançamento, por exemplo “Mercado”.')).toBeVisible();
    expect(within(dialog).getByText('Escolha uma categoria.')).toBeVisible();
    expect(within(dialog).getByLabelText('Valor')).toHaveAttribute('aria-invalid', 'true');
  });

  it('no casal: só despesa, "quem pagou" e parcelas vão no corpo', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.screen.findByRole('heading', { level: 1, name: 'Espaço do casal' });
    const dialog = await openLaunch(h);
    expect(within(dialog).getByRole('radio', { name: 'Casal' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Receita' })).toBeDisabled();
    await h.user.click(within(dialog).getByRole('radio', { name: 'Laura' }));
    await h.user.type(within(dialog).getByLabelText('Valor'), '300');
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Sofá');
    await pickOption(h, 'Categoria', 'Casa');
    const parcelas = within(dialog).getByRole('spinbutton', { name: 'Parcelas' });
    await h.user.clear(parcelas);
    await h.user.type(parcelas, '3');
    expect(within(dialog).getByLabelText('Valor total')).toBeVisible();
    await h.user.click(within(dialog).getByRole('button', { name: 'Lançar' }));

    await waitFor(() => {
      expect(fake.transactions.filter((t) => t.description === 'Sofá')).toHaveLength(3);
    });
    const [first] = fake.transactions.filter((t) => t.description === 'Sofá');
    expect(first).toMatchObject({
      context: 'household',
      householdId: HOUSEHOLD_ID,
      paidByUserId: LAURA_ID,
      installment: { number: 1, total: 3 },
    });
    expect(await h.screen.findByText('3 parcelas lançadas')).toBeInTheDocument();
  });
});

describe('Lançamentos (lista)', () => {
  it('agrupa por dia e mostra parcelas; filtros ficam na URL', async () => {
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    expect((await h.screen.findAllByRole('button', { name: /Seguro do carro/ })).length).toBe(2);
    expect(h.screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(1);

    await pickOption(h, 'Tipo', 'Receitas');
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('tipo=receita');
    });
    await waitFor(() => {
      expect(h.screen.queryByRole('button', { name: /Aluguel/ })).not.toBeInTheDocument();
    });
    expect(h.screen.getAllByRole('button', { name: /Salário/ }).length).toBeGreaterThan(0);

    await h.user.click(h.screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos');
    });
  });

  it('valor da receita em verde com "+" e da despesa em vermelho com "−"', async () => {
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    const [income] = await h.screen.findAllByRole('button', { name: /Salário/ });
    const [expense] = h.screen.getAllByRole('button', { name: /Aluguel/ });
    const incomeValue = income?.querySelector('[data-cents]');
    const expenseValue = expense?.querySelector('[data-cents]');
    expect(incomeValue).toHaveClass('text-positive');
    expect(incomeValue?.textContent).toMatch(/^\+R\$/);
    expect(expenseValue).toHaveClass('text-negative');
    expect(expenseValue?.textContent).toMatch(/^−R\$/);
  });

  it('parcelas futuras ficam em "Próximas parcelas", recolhida, com contagem e soma', async () => {
    session.user = meSolo;
    const base = fake.transactions.find((t) => t.installment?.number === 3);
    if (!base?.installment) throw new Error('seed');
    fake.transactions.push(
      {
        ...base,
        id: '0193a000-0000-7000-8000-900000000101',
        occurredOn: '2099-01-04',
        installment: { ...base.installment, number: 4 },
      },
      {
        ...base,
        id: '0193a000-0000-7000-8000-900000000102',
        occurredOn: '2099-02-04',
        installment: { ...base.installment, number: 5 },
      },
    );
    const h = renderApp('/lancamentos');
    const summary = await h.screen.findByText('Próximas parcelas');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(plain(details?.querySelector('summary')?.textContent ?? '')).toContain(
      '2 parcelas · −R$ 625,80',
    );
    // O histórico começa logo abaixo, a partir de hoje.
    const history = h.screen
      .getAllByRole('heading', { level: 2 })
      .filter((el) => !el.closest('details'));
    expect(history[0]).not.toHaveTextContent('2099');
    expect(details?.querySelectorAll('h2')).toHaveLength(2);
  });

  it('busca digitada vai para ?q= e "nada encontrado" oferece limpar', async () => {
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findAllByRole('button', { name: /Aluguel/ });
    await h.user.type(h.screen.getByRole('searchbox', { name: 'Buscar na descrição' }), 'xyzzy');
    expect(
      await h.screen.findByRole('heading', { name: 'Nada encontrado com esses filtros' }),
    ).toBeVisible();
    expect(currentHref(h.history)).toBe('/lancamentos?q=xyzzy');
  });

  it('sem lançamentos: vazio com "Lançar o primeiro gasto"', async () => {
    fake.transactions = [];
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.user.click(await h.screen.findByRole('button', { name: 'Lançar o primeiro gasto' }));
    expect(await h.screen.findByRole('dialog', { name: 'Lançar' })).toBeVisible();
  });

  it('paginação por cursor: "Carregar mais"', async () => {
    session.user = meSolo;
    const base = fake.transactions.find((t) => t.description === 'Uber');
    if (!base) throw new Error('seed');
    for (let i = 0; i < 60; i += 1) {
      fake.transactions.push({
        ...base,
        id: `0193a000-0000-7000-8000-9${String(i).padStart(11, '0')}`,
        description: `Café ${String(i)}`,
      });
    }
    const h = renderApp('/lancamentos');
    await h.screen.findAllByRole('button', { name: /Café/ });
    const before = h.screen.getAllByRole('button', {
      name: /Café|Uber|Aluguel|iFood|Salário|Seguro|Pão|Coco|Mercado/,
    }).length;
    expect(before).toBe(50);
    await h.user.click(h.screen.getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => {
      expect(h.screen.getByText('Isso é tudo.')).toBeInTheDocument();
    });
  });

  it('edita um lançamento (PATCH só com o que mudou)', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.user.click(await h.screen.findByRole('button', { name: /^Uber/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(currentHref(h.history)).toMatch(/lancamento=/);
    const valor = within(dialog).getByLabelText('Valor');
    expect(valor).toHaveValue('42,00');
    await h.user.clear(valor);
    await h.user.type(valor, '55,5');
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => {
      expect(fake.transactions.find((t) => t.description === 'Uber')?.amountCents).toBe(5550);
    });
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos');
    });
    expect(await h.screen.findByText('Lançamento atualizado')).toBeInTheDocument();
  });

  it('exclui parcela: "esta e as próximas" com confirmação', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    const [row] = await h.screen.findAllByRole('button', { name: /Seguro do carro.*3\/10/ });
    if (!row) throw new Error('linha');
    await h.user.click(row);
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    await h.user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Excluir parcela?' });
    expect(within(confirm).getByText('Esta é a parcela 3 de 10')).toBeInTheDocument();
    await h.user.click(within(confirm).getByRole('radio', { name: /Esta e as próximas/ }));
    await h.user.click(within(confirm).getByRole('button', { name: 'Excluir parcelas' }));
    await waitFor(() => {
      expect(fake.transactions.filter((t) => t.description === 'Seguro do carro')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(
        h.screen.queryByRole('button', { name: /Seguro do carro.*3\/10/ }),
      ).not.toBeInTheDocument();
    });
  });

  it('resultado da busca do cabeçalho abre o lançamento (sem toast provisório)', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    fake.transactions.push({
      ...(fake.transactions[0] ??
        (() => {
          throw new Error('seed');
        })()),
      id: '0193a000-0000-7000-8000-0000000000f1',
      description: 'iFood',
      type: 'expense',
      amountCents: 4590,
    });
    const h = renderApp('/');
    await h.user.type(
      await h.screen.findByRole('combobox', { name: /Buscar lançamentos/ }),
      'ifood',
    );
    const [option] = await h.screen.findAllByRole('option', { name: /^23 nov.*iFood/ });
    if (!option) throw new Error('opção');
    await h.user.click(option);
    await waitFor(() => {
      expect(h.history.location.pathname).toBe('/lancamentos');
    });
    expect(currentHref(h.history)).toContain('lancamento=0193a000-0000-7000-8000-0000000000f1');
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(within(dialog).getByRole('textbox', { name: 'Descrição' })).toHaveValue('iFood');
    expect(h.screen.queryByText(/chega em breve/)).not.toBeInTheDocument();
  });

  it('"Ver todos" da busca abre a lista com o termo, pessoal e casal', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/');
    await h.user.type(
      await h.screen.findByRole('combobox', { name: /Buscar lançamentos/ }),
      'ifood',
    );
    await h.user.click(await h.screen.findByRole('button', { name: /Ver todos os 3 resultados/ }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos?q=ifood&contexto=todos');
    });
    expect(await h.screen.findByRole('searchbox', { name: 'Buscar na descrição' })).toHaveValue(
      'ifood',
    );
    expect(plain(h.screen.getByRole('combobox', { name: 'Contexto' }).textContent)).toBe(
      'Pessoal e casal',
    );
  });
});
