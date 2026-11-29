import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, session } from '@/test/api-mocks';
import { addPurchase, CAT, fake, showHighlights, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';
import { addMonths, formatMonthTitle } from '@/lib/format';

const DESKTOP = '(min-width: 64rem)';

/** Seguro (10x, começou 2 meses atrás) e Geladeira (12x, 1ª com centavo a mais), pessoais. */
function seedPersonalPurchases() {
  const m = thisMonth();
  addPurchase({
    description: 'Seguro do carro',
    installmentCents: 31_290,
    count: 10,
    firstDate: `${addMonths(m, -2)}-08`,
    categoryId: CAT.transport,
  });
  addPurchase({
    description: 'Geladeira',
    installmentCents: 28_991,
    firstCents: 28_999,
    count: 12,
    firstDate: `${addMonths(m, -1)}-15`,
    categoryId: CAT.shopping,
  });
}

const future = () => addMonths(thisMonth(), 3);

describe('Painel num mês futuro (Fase 6, opção A)', () => {
  it('faixa, "—" com motivo, "Já lançado" sem variação e manchete do que já está lançado', async () => {
    showHighlights(HOUSEHOLD_ID);
    session.user = meSolo;
    seedPersonalPurchases();
    const h = renderApp(`/?mes=${future()}`);
    const notice = await h.screen.findByText(
      'Mês futuro: aqui só aparece o que já foi lançado, como parcelas.',
    );
    expect(notice).toBeVisible();
    const strip = await h.screen.findByLabelText('Resumo do mês (mês futuro)');
    const text = plain(strip.textContent);
    expect(text).toContain('Já lançadoR$ 602,81');
    expect(text).toContain('Média por dia—sem valorAparece quando o mês começar');
    expect(text).toMatch(/Sem comparação com \w+/);
    expect(text).toContain('Recebido—sem valorNada lançado ainda');
    expect(text).toContain('Taxa de poupança—sem valorSem receitas lançadas');
    // Sem seta de variação (favorável/desfavorável) em nenhum número.
    expect(within(strip).queryByText(/favorável/)).not.toBeInTheDocument();
    // Topo: o número principal é o já lançado (o saldo só existe quando o mês começar).
    const hero = h.screen.getByRole('region', { name: /, Sandro$/ });
    expect(plain(hero.textContent)).toContain(
      `Em ${formatMonthTitle(future())} já estão lançados R$ 602,81 em gastos.`,
    );
    expect(plain(within(hero).getByTestId('hero-figure').textContent)).toContain('R$ 602,81');
    expect(plain(hero.textContent)).toMatch(/Já lançado em \S+/);
    // Outros blocos falam de "já lançado".
    expect(
      await h.screen.findByRole('figure', { name: 'Para onde vai o dinheiro' }),
    ).toHaveTextContent(/Já lançado: R\$\s602,81 em 2 categorias/);
    // Fase 7: sem régua (o mês não começou) e o mês dia a dia só com o já lançado, sem estimativa.
    expect(h.screen.queryByTestId('month-ruler')).toBeNull();
    const pace = h.screen.getByRole('figure', { name: 'Ritmo do mês' });
    await waitFor(() => {
      expect(pace).toHaveTextContent(/Já lançado em \S+, somado dia a dia/);
    });
    expect(pace).not.toHaveAccessibleDescription(/Estimativa/);
    expect(within(pace).queryByTestId('pace-estimate')).toBeNull();
    // P1 (parecer): só o já lançado → tracejado, com a mesma legenda da Evolução.
    expect(within(pace).getAllByText('Gasto já lançado (mês futuro)').length).toBeGreaterThan(0);
    // P2: legenda do calendário com "nada lançado" (tracejado) e sem "sem gasto".
    const days = h.screen.getByRole('figure', { name: 'Dias do mês' });
    // Escala "menos ↔ mais": o leitor de tela ouve as faixas em reais (sem "sem gasto" no futuro).
    const legend = await within(days).findByText(/^Legenda das cores:/);
    expect(legend).not.toHaveTextContent('sem gasto');
    expect(within(days).getByText('nada lançado')).toBeInTheDocument();
    const highlights = h.screen.getByRole('region', { name: 'Destaques' });
    expect(await within(highlights).findByText('Maior gasto')).toBeVisible();
    expect(within(highlights).queryByText('Fim do mês, se seguir assim')).toBeNull();
    expect(within(highlights).queryByText('Média por dia')).toBeNull();
    expect(h.screen.getByRole('region', { name: 'Lançamentos recentes' })).toHaveTextContent(
      /Já lançados em/,
    );
  });

  it('"Ir para o mês atual" volta para o mês corrente', async () => {
    session.user = meSolo;
    seedPersonalPurchases();
    const h = renderApp(`/?mes=${future()}`);
    await h.user.click(
      await h.screen.findByRole('button', { name: `Ir para ${formatMonthTitle(thisMonth())}` }),
    );
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/');
    });
    expect(h.screen.queryByText(/^Mês futuro:/)).not.toBeInTheDocument();
  });

  it('mês corrente e passado: sem faixa (nada muda)', async () => {
    session.user = meSolo;
    seedPersonalPurchases();
    const h = renderApp('/');
    await h.screen.findByLabelText('Resumo do mês');
    expect(h.screen.queryByText(/^Mês futuro:/)).not.toBeInTheDocument();
  });

  it('gráficos G1: resumo acessível e "ver tabela" marcam os meses futuros', async () => {
    session.user = meSolo;
    seedPersonalPurchases();
    // Fluxo de caixa começa oculto no padrão da Fase 7: um painel salvo com ele à vista.
    fake.layouts.set('personal', {
      updatedAt: '2026-11-20T12:00:00.000Z',
      layout: {
        version: 1,
        widgets: [
          { id: 'evolution', visible: true },
          { id: 'cash-flow', visible: true },
        ],
      },
    });
    const h = renderApp(`/?mes=${future()}`);
    const evolution = await h.screen.findByRole('figure', { name: 'Evolução mensal' });
    await waitFor(() => {
      expect(evolution).toHaveAccessibleDescription(/é o mês atual; .* só o que já foi lançado/);
    });
    await h.user.click(within(evolution).getByRole('button', { name: 'ver tabela' }));
    const rows = within(evolution).getAllByRole('row');
    const futureRow = rows.find((r) => r.textContent.includes('(já lançado)'));
    // Recebido para em hoje: "—" no mês futuro.
    expect(futureRow).toHaveTextContent('—');
    const flow = h.screen.getByRole('figure', { name: 'Fluxo de caixa' });
    expect(flow).toHaveAccessibleDescription(/Barras hachuradas nos meses futuros/);
    expect(within(flow).getByText('Já lançado (mês futuro)')).toBeInTheDocument();
  });

  it('seletor: meses futuros do pessoal em "Próximos meses", até o último com lançamento', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    seedPersonalPurchases();
    const h = renderApp('/');
    await h.user.click(await h.screen.findByRole('combobox', { name: 'Mês' }));
    const upcoming = await h.screen.findByRole('group', { name: /Próximos meses/ });
    // A Geladeira (12x, começou no mês passado) termina 10 meses à frente.
    const last = addMonths(thisMonth(), 10);
    expect(within(upcoming).getAllByRole('option')[0]).toHaveTextContent(formatMonthTitle(last));
    expect(within(upcoming).getAllByRole('option')).toHaveLength(10);
    expect(h.screen.getByRole('group', { name: 'Este mês' })).toBeInTheDocument();
  });

  it('com a parte do casal ligada: KPIs do consolidado no futuro', async () => {
    session.user = meCouple;
    seedPersonalPurchases();
    const h = renderApp(`/?mes=${future()}&consolidado=true`);
    const strip = await h.screen.findByLabelText(
      'Resumo do mês com a sua parte do casal (mês futuro)',
    );
    await waitFor(() => {
      expect(plain(strip.textContent)).toContain('Já lançadoR$ 602,81');
    });
    expect(plain(strip.textContent)).toContain('Sua parte do casal');
  });
});

describe('Casal num mês futuro', () => {
  const seedSofa = () =>
    addPurchase({
      description: 'Sofá',
      installmentCents: 40_000,
      count: 6,
      firstDate: `${addMonths(thisMonth(), -1)}-12`,
      categoryId: CAT.hhHome,
      paidByUserId: LAURA_ID,
    });

  it('faixa, "já lançados" nos números e o saldo do acerto que não muda com o mês', async () => {
    session.user = meCouple;
    seedSofa();
    const h = renderApp(`/?escopo=casal&mes=${future()}`);
    expect(
      await h.screen.findByText('Mês futuro: aqui só aparece o que já foi lançado, como parcelas.'),
    ).toBeVisible();
    const kpis = h.screen.getByLabelText('Gastos do casal');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('Gastos do casal · já lançados');
    });
    expect(plain(kpis.textContent)).toContain('R$ 400,00');
    expect(h.screen.getByText(/o saldo não muda com o mês escolhido\./)).toBeVisible();
    expect(h.screen.getByText(/Saldo acumulado desde o início até hoje/)).toBeVisible();
  });

  it('o saldo do acerto conta só despesas até hoje (parcelas futuras não entram)', async () => {
    session.user = meCouple;
    // Uma compra que começa no mês que vem não muda o saldo de hoje (o mesmo do seed).
    addPurchase({
      description: 'Viagem',
      installmentCents: 50_000,
      count: 3,
      firstDate: `${addMonths(thisMonth(), 1)}-05`,
      categoryId: CAT.hhLeisure,
      paidByUserId: LAURA_ID,
    });
    const h = renderApp('/?escopo=casal');
    expect(plain((await h.screen.findByTestId('balance-sentence')).textContent)).toBe(
      'Laura deve R$ 378,65 para você',
    );
  });

  it('privacidade: o seletor do casal usa só despesas do casal (parcelas pessoais não abrem meses)', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    seedPersonalPurchases(); // pessoais do Sandro, até 10 meses à frente
    seedSofa(); // casal, até 4 meses à frente
    const h = renderApp('/?escopo=casal');
    await h.user.click(await h.screen.findByRole('combobox', { name: 'Mês' }));
    const upcoming = await h.screen.findByRole('group', { name: /Próximos meses/ });
    expect(within(upcoming).getAllByRole('option')[0]).toHaveTextContent(
      formatMonthTitle(addMonths(thisMonth(), 4)),
    );
  });

  it('privacidade: fora do casal, nada do casal aparece (volta para o pessoal)', async () => {
    session.user = meSolo;
    seedSofa();
    const h = renderApp(`/?escopo=casal&mes=${future()}`);
    await h.screen.findByLabelText('Resumo do mês (mês futuro)');
    expect(h.screen.queryByRole('heading', { name: 'Espaço do casal' })).not.toBeInTheDocument();
    expect(h.screen.queryByText('Sofá')).not.toBeInTheDocument();
    expect(fake.transactions.some((t) => t.householdId === HOUSEHOLD_ID)).toBe(true);
  });
});
