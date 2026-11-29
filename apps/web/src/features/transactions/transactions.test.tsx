import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, session } from '@/test/api-mocks';
import { CAT, fake, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';
import { formatDayHeading, formatMoney, formatMonthName } from '@/lib/format';

const DESKTOP = '(min-width: 64rem)';
/** Computador largo (≥ 1280px): a busca do cabeçalho é o campo inteiro, não só a lupa. */
const WIDE_HEADER = '(min-width: 80rem)';

async function pickOption(h: AppHarness, label: string, option: string | RegExp) {
  await h.user.click(h.screen.getByRole('combobox', { name: label }));
  await h.user.click(await h.screen.findByRole('option', { name: option }));
}

function groupOf(group: HTMLElement | null): HTMLElement {
  if (!group) throw new Error('grupo Banco');
  return group;
}

async function openLaunch(h: AppHarness) {
  await h.user.click(await h.screen.findByRole('button', { name: 'Lançar' }));
  return h.screen.findByRole('dialog', { name: 'Lançar' });
}

describe('Lançar (formulário completo)', () => {
  it('lança despesa pessoal: valor pt-BR vira centavos, data de hoje por padrão', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const dialog = await openLaunch(h);
    expect(within(dialog).getByLabelText('Data')).toHaveValue(today());
    await h.user.type(within(dialog).getByLabelText('Valor'), '1.234,56');
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Notebook novo');
    await pickOption(h, 'Categoria', 'Outros');
    // Banco: obrigatório no pessoal, nenhum pré-marcado.
    const bank = within(dialog).getByRole('group', { name: 'Banco' });
    expect(
      within(bank)
        .getAllByRole('radio')
        .map((r) => r.getAttribute('value')),
    ).toEqual(['bradesco', 'itau', 'nubank', 'other']);
    for (const radio of within(bank).getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(
      within(bank).getByText('Banco da conta ou do cartão de onde saiu o dinheiro.'),
    ).toBeVisible();
    await h.user.click(within(bank).getByRole('radio', { name: 'Itaú' }));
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
      bank: 'itau',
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

  it('pessoal sem banco: "Escolha o banco." no grupo, foco no 1º botão, nada enviado', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    const dialog = await openLaunch(h);
    await h.user.type(within(dialog).getByLabelText('Valor'), '45,90');
    await h.user.type(
      within(dialog).getByRole('textbox', { name: 'Descrição' }),
      'iFood sem banco',
    );
    await pickOption(h, 'Categoria', 'Restaurantes');
    await h.user.click(within(dialog).getByRole('button', { name: 'Lançar' }));

    const bank = within(dialog).getByRole('group', { name: 'Banco' });
    expect(await within(bank).findByText('Escolha o banco.')).toBeVisible();
    expect(bank).toHaveAttribute('aria-invalid', 'true');
    expect(bank).toHaveAccessibleDescription(
      'Banco da conta ou do cartão de onde saiu o dinheiro. Escolha o banco.',
    );
    expect(within(bank).getByRole('radio', { name: 'Bradesco' })).toHaveFocus();
    expect(fake.transactions.some((t) => t.description === 'iFood sem banco')).toBe(false);

    // Escolher tira o erro e lança.
    await h.user.click(within(bank).getByRole('radio', { name: 'Nubank' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Lançar' }));
    await waitFor(() => {
      expect(fake.transactions.find((t) => t.description === 'iFood sem banco')?.bank).toBe(
        'nubank',
      );
    });
  });

  it('receita pessoal: a dica do banco fala de onde o dinheiro entrou', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    const dialog = await openLaunch(h);
    await h.user.click(within(dialog).getByRole('radio', { name: 'Receita' }));
    const bank = within(dialog).getByRole('group', { name: 'Banco' });
    expect(within(bank).getByText('Banco onde o dinheiro entrou.')).toBeVisible();
  });

  it('casal não tem banco: some ao escolher Casal e volta vazio no Pessoal', async () => {
    session.user = meCouple;
    const h = renderApp('/');
    const dialog = await openLaunch(h);
    const bankGroup = () => within(dialog).queryByRole('group', { name: 'Banco' });
    await h.user.click(within(groupOf(bankGroup())).getByRole('radio', { name: 'Nubank' }));
    await h.user.click(within(dialog).getByRole('radio', { name: 'Casal' }));
    expect(bankGroup()).not.toBeInTheDocument();
    await h.user.click(within(dialog).getByRole('radio', { name: 'Pessoal' }));
    for (const radio of within(groupOf(bankGroup())).getAllByRole('radio')) {
      expect(radio).not.toBeChecked();
    }
  });

  it('no casal: só despesa, "quem pagou" e parcelas vão no corpo', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.screen.findByRole('heading', { level: 1, name: 'Espaço do casal' });
    const dialog = await openLaunch(h);
    expect(within(dialog).getByRole('radio', { name: 'Casal' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Receita' })).toBeDisabled();
    expect(within(dialog).queryByRole('group', { name: 'Banco' })).not.toBeInTheDocument();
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
      bank: null,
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

    // Segmentado "Mostrar" do topo (pílula deslizante): Receitas vai para ?tipo=receita.
    const show = h.screen.getByRole('group', { name: 'Mostrar' });
    expect(within(show).getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await h.user.click(within(show).getByRole('button', { name: 'Receitas' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('tipo=receita');
    });
    expect(within(show).getByRole('button', { name: 'Receitas' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => {
      expect(h.screen.queryByRole('button', { name: /Aluguel/ })).not.toBeInTheDocument();
    });
    expect(h.screen.getAllByRole('button', { name: /Salário/ }).length).toBeGreaterThan(0);

    await h.user.click(h.screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos');
    });
  });

  it('topo: sobretítulo, título Fraunces e frase do mês com os números da API', async () => {
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    const title = await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    expect(title).toHaveClass('font-display');
    const header = title.closest('[data-page-title]');
    expect(plain(header?.textContent ?? '')).toContain('Todo o período · Pessoal');
    // "Todo o período": a API não tem o total do período, então a frase é a do mês corrente com
    // o rótulo "Este mês:" (sem dizer "em novembro" como se fosse a lista inteira).
    await waitFor(() => {
      expect(plain(header?.textContent ?? '')).toMatch(
        /Este mês: \d+ lançamentos? até hoje\. Saiu R\$ [\d.,]+ e entrou R\$ [\d.,]+\./,
      );
    });
    expect(plain(header?.textContent ?? '')).not.toContain(
      `em ${formatMonthName(today().slice(0, 7))}`,
    );
  });

  it('com um mês escolhido, a frase fala daquele mês (sem o rótulo "Este mês")', async () => {
    session.user = meSolo;
    const month = today().slice(0, 7);
    const h = renderApp(`/lancamentos?mes=${month}`);
    const title = await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const header = title.closest('[data-page-title]');
    await waitFor(() => {
      expect(plain(header?.textContent ?? '')).toContain(`até hoje em ${formatMonthName(month)}.`);
    });
    expect(plain(header?.textContent ?? '')).not.toContain('Este mês:');
  });

  it('"Pessoal e casal": as abas Pessoal/Casal ficam neutras; escolher uma sai desse contexto', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const h = renderApp('/lancamentos?contexto=todos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const tabs = within(h.screen.getByRole('tablist', { name: 'Escopo' })).getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'false']);
    const indicator = h.screen
      .getByRole('tablist', { name: 'Escopo' })
      .querySelector<HTMLElement>('[data-slide-indicator]');
    expect(indicator?.style.opacity).toBe('0');
    await h.user.click(
      within(h.screen.getByRole('tablist', { name: 'Escopo' })).getByRole('tab', { name: 'Casal' }),
    );
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos?escopo=casal');
    });
    expect(
      within(h.screen.getByRole('tablist', { name: 'Escopo' })).getByRole('tab', { name: 'Casal' }),
    ).toHaveAttribute('aria-selected', 'true');
  });

  it('cabeçalho de cada dia fica fixo ao rolar e traz a soma das linhas do dia', async () => {
    session.user = meSolo;
    // O dia (até hoje) com mais lançamentos pessoais do seed.
    const byDay = new Map<string, number[]>();
    for (const t of fake.transactions) {
      if (t.context !== 'personal' || t.occurredOn > today()) continue;
      const cents = t.type === 'income' ? t.amountCents : -t.amountCents;
      byDay.set(t.occurredOn, [...(byDay.get(t.occurredOn) ?? []), cents]);
    }
    const [day, values] = [...byDay.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    if (!day || !values) throw new Error('seed');
    const out = -values.filter((v) => v < 0).reduce((a, b) => a + b, 0);
    const inc = values.filter((v) => v > 0).reduce((a, b) => a + b, 0);
    // "Todos": "saiu R$ X · entrou R$ Y" (ou só o tipo que houver), nunca um líquido sem nome.
    const expected = [
      out > 0 ? `saiu ${formatMoney(out)}` : null,
      inc > 0 ? `entrou ${formatMoney(inc)}` : null,
    ]
      .filter(Boolean)
      .join(' · , ');
    const h = renderApp('/lancamentos');
    const heading = await h.screen.findByRole('heading', {
      level: 2,
      name: formatDayHeading(day, Number(today().slice(0, 4))),
    });
    const bar = heading.closest('[data-day-header]');
    expect(bar).toHaveClass('sticky', 'top-(--layout-masthead-height)');
    expect(plain(bar?.textContent ?? '')).toContain(plain(`Soma do dia: ${expected}`));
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
    // Um "Limpar filtros" só: o do estado vazio.
    expect(h.screen.getAllByRole('button', { name: 'Limpar filtros' })).toHaveLength(1);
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
    // Com mais páginas, o último dia carregado pode estar incompleto: ele não mostra soma.
    const days = h.screen.getAllByRole('heading', { level: 2 });
    const lastBar = days.at(-1)?.closest('[data-day-header]');
    expect(lastBar?.textContent).not.toMatch(/Soma do dia/);
    await h.user.click(h.screen.getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => {
      expect(h.screen.getByText('Isso é tudo.')).toBeInTheDocument();
    });
    // Tudo carregado: o mesmo dia agora mostra a soma.
    const sameDay = h.screen.getByRole('heading', {
      level: 2,
      name: days.at(-1)?.textContent ?? '',
    });
    expect(sameDay.closest('[data-day-header]')?.textContent).toMatch(/Soma do dia/);
  });

  it('edita um lançamento (PATCH só com o que mudou)', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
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

  it('editar um pessoal antigo (sem banco): dica, exige escolher e envia o banco', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const uber = fake.transactions.find((t) => t.description === 'Uber');
    if (!uber) throw new Error('Uber');
    uber.bank = null;
    const h = renderApp('/lancamentos');
    await h.user.click(await h.screen.findByRole('button', { name: /^Uber/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    const bank = within(dialog).getByRole('group', { name: 'Banco' });
    expect(
      within(bank).getByText(
        'Este lançamento é de antes do campo Banco. Escolha um para completar.',
      ),
    ).toBeVisible();
    for (const radio of within(bank).getAllByRole('radio')) expect(radio).not.toBeChecked();

    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));
    expect(await within(bank).findByText('Escolha o banco.')).toBeVisible();
    expect(uber.bank).toBeNull();

    await h.user.click(within(bank).getByRole('radio', { name: 'Itaú' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => {
      expect(uber.bank).toBe('itau');
    });
  });

  it('editar uma despesa do casal: sem campo Banco', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const h = renderApp('/lancamentos?escopo=casal');
    await h.user.click(await h.screen.findByRole('button', { name: /^Cinema/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(within(dialog).queryByRole('group', { name: 'Banco' })).not.toBeInTheDocument();
  });

  it('banco na lista ("Itaú · Pix") e filtro Banco na URL, que some no Casal', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const h = renderApp('/lancamentos');
    const [aluguel] = await h.screen.findAllByRole('button', { name: /^Aluguel/ });
    expect(aluguel).toHaveTextContent(/Itaú · .*Pix/);
    expect(aluguel).toHaveAccessibleName(/banco ?Itaú, ?Pix/);

    await pickOption(h, 'Banco', 'Bradesco');
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('banco=bradesco');
    });
    await waitFor(() => {
      expect(h.screen.queryByRole('button', { name: /^Aluguel/ })).not.toBeInTheDocument();
    });
    expect(h.screen.getAllByRole('button', { name: /^Coco Bambu/ }).length).toBeGreaterThan(0);

    // "Sem banco": os pessoais antigos, com o texto em itálico para confirmar o que se vê.
    await pickOption(h, 'Banco', 'Sem banco');
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('banco=sem');
    });
    const [old] = await h.screen.findAllByRole('button', { name: /^Mercado/ });
    expect(within(groupOf(old ?? null)).getAllByText('Sem banco')[0]).toHaveClass('italic');
    expect(h.screen.queryByRole('button', { name: /^Coco Bambu/ })).not.toBeInTheDocument();

    // Contexto = Casal: o filtro some e sai da URL.
    await pickOption(h, 'Contexto', 'Casal');
    await waitFor(() => {
      expect(currentHref(h.history)).not.toContain('banco=');
    });
    expect(h.screen.queryByRole('combobox', { name: 'Banco' })).not.toBeInTheDocument();
    const [cinema] = await h.screen.findAllByRole('button', { name: /^Cinema/ });
    expect(cinema).not.toHaveTextContent('Nubank');
  });

  it('exclui parcela: "esta e as próximas" com confirmação', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    const [row] = await h.screen.findAllByRole('button', {
      name: /Seguro do carro.*parcela 3 de 10/,
    });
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
        h.screen.queryByRole('button', { name: /Seguro do carro.*parcela 3 de 10/ }),
      ).not.toBeInTheDocument();
    });
  });

  it('resultado da busca do cabeçalho abre o lançamento (sem toast provisório)', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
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
    setMedia(WIDE_HEADER, true);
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

describe('Filtros no celular (auditoria M8)', () => {
  it('abaixo de 1024px: busca à vista e o resto na folha "Filtros (n)"; Limpar zera a folha', async () => {
    session.user = meCouple;
    const h = renderApp(`/lancamentos?pagamento=pix&categoria=${CAT.groceries}`);
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const filtersArea = h.screen.getByRole('search', { name: 'Filtrar lançamentos' });
    expect(
      within(filtersArea).getByRole('searchbox', { name: 'Buscar na descrição' }),
    ).toBeVisible();
    expect(within(filtersArea).queryByRole('combobox', { name: 'Pagamento' })).toBeNull();

    await h.user.click(within(filtersArea).getByRole('button', { name: 'Filtros (2)' }));
    const sheet = await h.screen.findByRole('dialog', { name: 'Filtros' });
    for (const label of ['Período', 'Categoria', 'Pagamento', 'Banco', 'Contexto']) {
      expect(within(sheet).getByRole('combobox', { name: label })).toBeVisible();
    }
    // Cada escolha vale na hora (URL), e o contador acompanha.
    await h.user.click(within(sheet).getByRole('combobox', { name: 'Banco' }));
    await h.user.click(await h.screen.findByRole('option', { name: 'Nubank' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('banco=nubank');
    });

    await h.user.click(within(sheet).getByRole('button', { name: 'Limpar' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos');
    });
    await h.user.click(within(sheet).getByRole('button', { name: 'Ver lançamentos' }));
    await waitFor(() => {
      expect(h.screen.queryByRole('dialog', { name: 'Filtros' })).not.toBeInTheDocument();
    });
    expect(within(filtersArea).getByRole('button', { name: 'Filtros' })).toBeVisible();
  });

  it('no desktop os filtros continuam em linha, sem a folha', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const filtersArea = h.screen.getByRole('search', { name: 'Filtrar lançamentos' });
    expect(within(filtersArea).getByRole('combobox', { name: 'Pagamento' })).toBeVisible();
    expect(within(filtersArea).queryByRole('button', { name: /^Filtros/ })).toBeNull();
  });
});
