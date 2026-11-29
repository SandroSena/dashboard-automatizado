import type { SearchResponse } from '@repo/shared';
import { waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, server, session } from '@/test/api-mocks';
import { addPurchase, CAT, fake, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';
import { addMonths } from '@/lib/format';
import { installmentsText } from './components/purchase-panel';

const DESKTOP = '(min-width: 64rem)';
/** Computador largo (≥ 1280px): a busca do cabeçalho é o campo inteiro, não só a lupa. */
const WIDE_HEADER = '(min-width: 80rem)';

/** Seguro do carro, 10x de R$ 312,90, começou 2 meses atrás (dia 08). */
function seedSeguro(skip?: number[]) {
  // O seed antigo tem só as parcelas 2 e 3 de outro "Seguro do carro": sai, para não confundir.
  fake.transactions = fake.transactions.filter((t) => t.description !== 'Seguro do carro');
  return addPurchase({
    description: 'Seguro do carro',
    installmentCents: 31_290,
    count: 10,
    firstDate: `${addMonths(thisMonth(), -2)}-08`,
    categoryId: CAT.transport,
    ...(skip ? { skip } : {}),
  });
}

const idOf = (groupId: string, number: number) => {
  const t = fake.transactions.find(
    (x) => x.installment?.groupId === groupId && x.installment.number === number,
  );
  if (!t) throw new Error('parcela');
  return t.id;
};

const panel = (h: AppHarness) => h.screen.findByRole('dialog', { name: 'Seguro do carro' });

describe('Compra parcelada (Fase 6, opção B)', () => {
  it('editor de uma parcela → "Ver a compra inteira" → total, falta pagar, estados e volta', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const g = seedSeguro();
    const third = idOf(g, 3);
    const h = renderApp(`/lancamentos?lancamento=${third}`);
    const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(
      await within(editor).findByText(/Parcela 3 de 10 de uma compra de R\$\s3\.129,00/),
    ).toBeVisible();
    await h.user.click(within(editor).getByRole('button', { name: 'Ver a compra inteira' }));

    const p = await panel(h);
    expect(within(p).getByText('Compra parcelada')).toBeVisible();
    // O foco vai para o título.
    await waitFor(() => {
      expect(within(p).getByRole('heading', { name: 'Seguro do carro' })).toHaveFocus();
    });
    const text = plain(p.textContent);
    expect(text).toContain('Total da compraR$ 3.129,00');
    expect(text).toContain('10 parcelas de R$ 312,90');
    expect(text).toMatch(/Falta pagarR\$ [\d.,]+/);
    const items = within(p).getAllByRole('listitem');
    expect(items).toHaveLength(10);
    // Estado em ícone + texto (nunca só cor) e a parcela aberta marcada.
    expect(items[0]).toHaveTextContent('passou');
    expect(within(p).getByText('próxima')).toBeVisible();
    expect(within(p).getAllByText('a vencer').length).toBeGreaterThan(0);
    const opened = within(p).getByRole('button', { current: true });
    expect(opened).toHaveTextContent('aberta');
    expect(opened).toHaveTextContent('3/10');
    // Valor do lançamento: vermelho com "−".
    const value = opened.querySelector('[data-cents]');
    expect(value).toHaveClass('text-negative');
    expect(value?.textContent).toMatch(/^−R\$/);
    expect(currentHref(h.history)).toContain(`compra=${g}`);

    // "← Parcela 3" volta ao editor da parcela 3.
    await h.user.click(within(p).getByRole('button', { name: 'Voltar para a parcela 3' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(`lancamento=${third}`);
    });
    expect(await h.screen.findByRole('dialog', { name: 'Editar lançamento' })).toBeVisible();
  });

  it('tocar numa parcela abre o editor só dela', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const h = renderApp(`/lancamentos?compra=${g}`);
    const p = await panel(h);
    await within(p).findAllByRole('listitem');
    await h.user.click(within(p).getByRole('button', { name: /^Parcela 5\/10/ }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(`lancamento=${idOf(g, 5)}`);
    });
    const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(await within(editor).findByText(/Parcela 5 de 10/)).toBeVisible();
  });

  it('parcela excluída aparece no lugar dela, com a nota; total soma só as que existem', async () => {
    session.user = meSolo;
    const g = seedSeguro([4]);
    const h = renderApp(`/lancamentos?compra=${g}`);
    const p = await panel(h);
    expect(await within(p).findByText('parcela excluída')).toBeVisible();
    expect(plain(p.textContent)).toContain('Total da compraR$ 2.816,10');
    expect(within(p).getByText(/1 parcela excluída \(nº 4\)/)).toBeVisible();
  });

  it('1ª parcela com o centavo a mais: "12 parcelas de R$ 289,91 (a 1ª, R$ 289,99)"', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `0193a000-0000-7000-8000-00000000${String(i).padStart(4, '0')}`,
      number: i + 1,
      occurredOn: '2026-11-15',
      amountCents: i === 0 ? 28_999 : 28_991,
      status: 'upcoming' as const,
      paidByUserId: null,
    }));
    expect(
      installmentsText({
        groupId: '0193a000-0000-7000-8000-000000000001',
        context: 'personal',
        householdId: null,
        type: 'expense',
        description: 'Geladeira',
        category: {
          id: CAT.shopping,
          name: 'Compras',
          kind: 'expense',
          systemKey: 'shopping',
          colorIndex: 11,
          customColor: null,
        },
        paymentMethod: 'credit',
        bank: 'nubank',
        paidByUserId: null,
        installmentTotal: 12,
        missingNumbers: [],
        totalCents: 347_900,
        paidCents: 0,
        remainingCents: 347_900,
        items,
      }).replaceAll(String.fromCharCode(0xa0), ' '),
    ).toBe('12 parcelas de R$ 289,91 (a 1ª, R$ 289,99)');
  });

  it('casal: quem pagou por parcela, do ponto de vista de quem vê', async () => {
    session.user = meCouple;
    const g = addPurchase({
      description: 'Sofá',
      installmentCents: 40_000,
      count: 6,
      firstDate: `${addMonths(thisMonth(), -1)}-12`,
      categoryId: CAT.hhHome,
      paidByUserId: LAURA_ID,
    });
    const h = renderApp(`/?escopo=casal&compra=${g}`);
    const p = await h.screen.findByRole('dialog', { name: 'Sofá' });
    await within(p).findAllByRole('listitem');
    expect(within(p).getAllByText('Laura pagou').length).toBeGreaterThan(6 - 1);
    expect(plain(p.textContent)).toContain('casal, metade de cada um');
  });

  it('carregando → erro com "Tentar de novo" → recupera', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    fake.failures.set('/api/transactions/installments', 500);
    const h = renderApp(`/lancamentos?compra=${g}`);
    const p = await h.screen.findByRole('dialog');
    const retry = await within(p).findByRole(
      'button',
      { name: 'Tentar de novo' },
      { timeout: 10_000 },
    );
    fake.failures.clear();
    await h.user.click(retry);
    expect(await within(p).findByText('Total da compra')).toBeVisible();
  }, 30_000);

  it('privacidade: compra de um casal do qual a pessoa não faz parte → "não encontrada", sem dados', async () => {
    session.user = meSolo;
    const g = addPurchase({
      description: 'Sofá',
      installmentCents: 40_000,
      count: 6,
      firstDate: `${addMonths(thisMonth(), -1)}-12`,
      categoryId: CAT.hhHome,
      paidByUserId: LAURA_ID,
    });
    expect(fake.transactions.some((t) => t.householdId === HOUSEHOLD_ID)).toBe(true);
    const h = renderApp(`/lancamentos?compra=${g}`);
    const p = await h.screen.findByRole('dialog');
    expect(await within(p).findByText('Compra não encontrada')).toBeVisible();
    expect(within(p).queryByText(/Sofá/)).not.toBeInTheDocument();
    expect(within(p).queryByText(/R\$/)).not.toBeInTheDocument();
  });
});

describe('Próximas parcelas → compra inteira', () => {
  it('cada linha abre a compra marcando a parcela; "ver todas" liga "Só parcelados"', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Próximas parcelas' });
    const row = await within(block).findByRole('button', {
      name: /Seguro do carro.*parcela 4 de 10/,
    });
    expect(within(block).getByRole('link', { name: 'ver todas' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/lancamentos\?parcelados=true/),
    );
    await h.user.click(row);
    const p = await panel(h);
    await waitFor(() => {
      expect(within(p).getByRole('button', { current: true })).toHaveTextContent('4/10');
    });
    expect(currentHref(h.history)).toContain(`parcela=${idOf(g, 4)}`);
    // O grupo vem da API (`groupId`): abre direto, sem buscar o lançamento antes.
    expect(currentHref(h.history)).toContain(`compra=${g}`);
    // Fechar devolve ao painel, sem sair da visão geral.
    await h.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(h.screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(h.history.location.pathname).toBe('/');
  });
});

describe('Filtro "Só parcelados" (opção C) e lista por compra (L2)', () => {
  it('liga pela URL, mostra uma linha por compra e alterna "Por dia"; "Limpar filtros" desliga', async () => {
    session.user = meSolo;
    seedSeguro();
    const h = renderApp(`/lancamentos?mes=${thisMonth()}`);
    const toggle = await h.screen.findByRole('button', { name: 'Só parcelados' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await h.user.click(toggle);
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('parcelados=true');
    });
    expect(h.screen.getByRole('button', { name: 'Só parcelados' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const list = await h.screen.findByRole('list', { name: 'Compras parceladas' });
    // Uma linha por compra; nada avulso.
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(h.screen.queryByRole('button', { name: /Aluguel/ })).not.toBeInTheDocument();
    expect(h.screen.getByText(/1 compra parcelada/)).toBeVisible();
    await waitFor(() => {
      expect(plain(list.textContent)).toContain('R$ 3.129,00');
    });
    expect(plain(list.textContent)).toMatch(/falta R\$ [\d.,]+/);
    // "Falta pagar, ao todo" vem pronto da API (`remainingCentsTotal`), na linha-resumo.
    expect(plain(h.screen.getByText(/1 compra parcelada/).closest('p')?.textContent ?? '')).toMatch(
      /Falta pagar, ao todo: R\$ [\d.,]+/,
    );

    // "Agrupar por" (segmentado com nome único; o do topo é "Mostrar").
    expect(h.screen.getAllByRole('group', { name: 'Mostrar' })).toHaveLength(1);
    const groupBy = h.screen.getByRole('group', { name: 'Agrupar por' });
    expect(within(groupBy).getByRole('button', { name: 'Por compra' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await h.user.click(within(groupBy).getByRole('button', { name: 'Por dia' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain('ver=dia');
    });
    expect(within(groupBy).getByRole('button', { name: 'Por dia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(h.screen.queryByRole('list', { name: 'Compras parceladas' })).not.toBeInTheDocument();
    expect(await h.screen.findAllByRole('button', { name: /Seguro do carro/ })).toHaveLength(1);

    await h.user.click(h.screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/lancamentos');
    });
  });

  it('tocar numa compra da lista abre o painel dela', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const h = renderApp(`/lancamentos?parcelados=true&mes=${thisMonth()}`);
    const list = await h.screen.findByRole('list', { name: 'Compras parceladas' });
    await waitFor(() => {
      expect(plain(list.textContent)).toContain('R$ 3.129,00');
    });
    const row = within(list)
      .getAllByRole('button')
      .find((b) => plain(b.textContent).includes('R$ 3.129,00'));
    if (!row) throw new Error('linha');
    await h.user.click(row);
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(`compra=${g}`);
    });
    expect(await panel(h)).toBeVisible();
  });

  it('"Pagamento" vale no modo "Por compra"', async () => {
    session.user = meSolo;
    seedSeguro(); // crédito
    const h = renderApp(`/lancamentos?parcelados=true&mes=${thisMonth()}&pagamento=pix`);
    expect(await h.screen.findByText('Nenhuma compra parcelada com esses filtros')).toBeVisible();
    // Celular: os filtros ficam na folha "Filtros (n)" (mês e pagamento ativos).
    await h.user.click(h.screen.getByRole('button', { name: 'Filtros (2)' }));
    const sheet = await h.screen.findByRole('dialog', { name: 'Filtros' });
    await h.user.click(within(sheet).getByRole('combobox', { name: 'Pagamento' }));
    await h.user.click(await h.screen.findByRole('option', { name: 'Crédito' }));
    await h.user.click(within(sheet).getByRole('button', { name: 'Ver lançamentos' }));
    const list = await h.screen.findByRole('list', { name: 'Compras parceladas' });
    expect(
      await within(list).findByRole('button', { name: /^Seguro do carro, 10x/ }),
    ).toBeVisible();
  });

  it('vazio com o filtro: explica e oferece limpar', async () => {
    session.user = meSolo;
    fake.transactions = fake.transactions.filter((t) => !t.installment);
    const h = renderApp('/lancamentos?parcelados=true');
    expect(await h.screen.findByText('Nenhuma compra parcelada com esses filtros')).toBeVisible();
  });
});

describe('Busca: parcelas de uma compra viram um resultado', () => {
  it('um resultado por compra (abre o painel); avulsos continuam um por linha', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meSolo;
    const g = seedSeguro();
    const parcels = fake.transactions.filter((t) => t.installment?.groupId === g).slice(0, 4);
    const avulso = fake.transactions.find((t) => t.description === 'Uber');
    const [, , third, fourth] = parcels;
    if (!avulso || !third || !fourth) throw new Error('seed');
    // Contrato novo: a API já agrupa a compra (total e próxima parcela prontos).
    const purchaseResult = {
      transaction: third,
      purchase: {
        groupId: g,
        description: 'Seguro do carro',
        installmentTotal: 10,
        parcelCount: 10,
        matchedCount: 4,
        totalCents: 312_900,
        paidCents: 93_870,
        remainingCents: 219_030,
        firstDate: parcels[0]?.occurredOn ?? third.occurredOn,
        lastDate:
          fake.transactions.filter((t) => t.installment?.groupId === g).at(-1)?.occurredOn ??
          fourth.occurredOn,
        next: {
          id: fourth.id,
          number: 4,
          occurredOn: fourth.occurredOn,
          amountCents: 31_290,
          status: 'upcoming' as const,
          paidByUserId: null,
        },
      },
    };
    server.use(
      http.get('*/api/search', () =>
        HttpResponse.json({
          query: 'seguro',
          total: 11,
          resultTotal: 2,
          personal: {
            total: 11,
            items: [...parcels, avulso],
            results: [purchaseResult, { transaction: avulso, purchase: null }],
            resultTotal: 2,
          },
          households: [],
        } satisfies SearchResponse),
      ),
    );
    const paths: string[] = [];
    server.events.on('request:start', ({ request }) => {
      paths.push(new URL(request.url).pathname);
    });
    const h = renderApp('/');
    await h.user.type(
      await h.screen.findByRole('combobox', { name: /Buscar lançamentos/ }),
      'seguro',
    );
    const listbox = await h.screen.findByRole('listbox');
    await waitFor(() => {
      expect(within(listbox).getAllByRole('option')).toHaveLength(2);
    });
    const purchase = within(listbox).getAllByRole('option')[0];
    if (!purchase) throw new Error('opção');
    expect(purchase).toHaveTextContent('10 parcelas');
    expect(plain(purchase.textContent)).toContain('−R$ 3.129,00');
    // Período da compra (1ª e última parcela, da API).
    expect(plain(purchase.textContent)).toMatch(/de 08 \w{3} a 08 \w{3}/);
    // Sem requisição extra por compra: tudo veio da busca.
    expect(paths.some((x) => x.startsWith('/api/transactions/installments/'))).toBe(false);
    expect(plain(purchase.textContent)).toMatch(/próxima: .* 4\/10/);
    await h.user.click(purchase);
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(`compra=${g}`);
    });
    expect(await panel(h)).toBeVisible();
  });
});

describe('Sair do casal com despesas futuras (409 household_has_future_expenses)', () => {
  it('mostra o motivo e as compras pendentes; "Ver a compra inteira" abre o painel', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    // Saldo zerado: o 409 de despesas futuras vem antes do saldo.
    fake.settlements = [];
    fake.transactions = fake.transactions.filter((t) => t.context === 'personal');
    const g = addPurchase({
      description: 'Sofá',
      installmentCents: 40_000,
      count: 4,
      firstDate: `${addMonths(thisMonth(), 1)}-12`,
      categoryId: CAT.hhHome,
      paidByUserId: LAURA_ID,
    });
    const h = renderApp('/?escopo=casal');
    await h.user.click(await h.screen.findByRole('button', { name: 'Sair do casal' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Sair do casal?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Sair do casal' }));
    expect(await within(confirm).findByText('Ainda não dá para sair do casal')).toBeVisible();
    // Um botão só ("Entendi"): "Cancelar" faria a mesma coisa.
    expect(within(confirm).queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(within(confirm).getByRole('button', { name: 'Entendi' })).toBeVisible();
    expect(plain(confirm.textContent)).toMatch(
      /4 despesas com data futura \(parcelas, por exemplo\), somando R\$ 1\.600,00 até/,
    );
    const pending = within(confirm).getByRole('list', { name: 'Despesas futuras do casal' });
    expect(plain(pending.textContent)).toContain('Sofá');
    expect(plain(pending.textContent)).toContain('4 parcelas a vencer');
    expect(plain(pending.textContent)).toContain('Laura pagou');
    // O saldo pendente não aparece neste caso.
    expect(within(confirm).queryByText(/Antes, acertem as contas/)).not.toBeInTheDocument();
    expect(session.user.households).toHaveLength(1);

    await h.user.click(within(confirm).getByRole('button', { name: 'Ver a compra inteira: Sofá' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(`compra=${g}`);
    });
    expect(await h.screen.findByRole('dialog', { name: 'Sofá' })).toBeVisible();
  });
});
