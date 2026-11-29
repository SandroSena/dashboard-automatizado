import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { balanceStatusKeys } from '@/lib/api/balance-status';
import { meCouple, meSolo, session } from '@/test/api-mocks';
import {
  emptyScenario,
  noIncomeScenario,
  positiveScenario,
  singleDayScenario,
  worstCaseScenario,
} from '@/test/balance-status-fixtures';
import { fake } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';

const DESKTOP = '(min-width: 64rem)';
const WIDE_HEADER = '(min-width: 80rem)';

function desktop() {
  setMedia(DESKTOP, true);
  setMedia(WIDE_HEADER, true);
}

async function openPage(path = '/status-financeiro') {
  const h = renderApp(path);
  await h.screen.findByRole('heading', { level: 1, name: 'Status financeiro' });
  return h;
}

const text = (el: HTMLElement) => plain(el.textContent);

const hero = (h: AppHarness) =>
  h.screen.findByRole('region', { name: /Saldo previsto em 31 de dezembro/ });

describe('Status financeiro — menu e escopo', () => {
  it('item próprio no menu, entre Lançamentos e Orçamentos, marcado na página', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const nav = h.screen.getByRole('navigation', { name: 'Principal' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((a) => a.textContent);
    expect(labels).toEqual([
      'Visão geral',
      'Lançamentos',
      'Status financeiro',
      'Orçamentos',
      'Categorias',
    ]);
    expect(within(nav).getByRole('link', { name: 'Status financeiro' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('é só pessoal: com ?escopo=casal mostra o pessoal e o "Casal" fica indisponível', async () => {
    desktop();
    session.user = meCouple;
    const h = await openPage('/status-financeiro?escopo=casal');
    expect(h.screen.getByText('Só seu · Pessoal')).toBeInTheDocument();
    expect(await hero(h)).toBeInTheDocument();

    const tabs = h.screen.getByRole('tablist', { name: 'Escopo' });
    expect(within(tabs).getByRole('tab', { name: 'Pessoal' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const couple = within(tabs).getByRole('tab', { name: 'Casal' });
    expect(couple).toHaveAttribute('aria-disabled', 'true');
    expect(couple).toHaveAccessibleDescription(/só seu/);
    await h.user.click(couple);
    expect(currentHref(h.history)).toBe('/status-financeiro?escopo=casal');
    expect(within(tabs).getByRole('tab', { name: 'Pessoal' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('no celular não mostra as abas Pessoal/Casal na página', async () => {
    session.user = meCouple;
    const h = await openPage();
    await hero(h);
    expect(h.screen.queryByRole('tablist', { name: 'Escopo' })).not.toBeInTheDocument();
  });
});

describe('Status financeiro — negativo que volta ao positivo', () => {
  it('número grande, hoje e a frase do ponto mais baixo', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const top = await hero(h);
    expect(text(within(top).getByTestId('status-figure'))).toContain('R$ 801,48');
    expect(text(top)).toContain('Hoje, 8 de dezembro: −R$ 7.110,13');
    expect(text(within(top).getByTestId('lowest-note'))).toBe(
      'Seu saldo chega a −R$ 10.298,83 por volta do dia 14. Volta ao positivo no dia 15.',
    );
    // Tem receita no mês: sem o aviso.
    expect(within(top).queryByText(/Nenhuma receita lançada/)).not.toBeInTheDocument();
  });

  it('a conta de dezembro: veio, já aconteceu, hoje, ainda vai acontecer e o fim', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const account = await h.screen.findByRole('region', { name: 'A conta de dezembro' });
    const t = text(account);
    expect(t).toContain('Veio de novembro');
    expect(t).toContain('−R$ 6.395,53');

    const happened = within(account).getByRole('group', {
      name: /Já aconteceu · 1 a 8 de dezembro/,
    });
    expect(text(happened)).toContain('Receitas lançadas1 lançamento+R$ 180,00');
    expect(text(happened)).toContain('9 lançamentos, 1 deles recorrente');
    expect(text(happened)).toContain('−R$ 894,60');

    expect(text(within(account).getByTestId('today-row'))).toBe('Hoje, 8 de dezembro−R$ 7.110,13');

    const upcoming = within(account).getByRole('group', {
      name: /Ainda vai acontecer · 9 a 31 de dezembro/,
    });
    expect(text(upcoming)).toContain('Receitas com data marcada');
    expect(text(upcoming)).toContain('Salário 15/12');
    expect(text(upcoming)).toContain('+R$ 12.000,00');
    expect(text(upcoming)).toContain('Aluguel 10/12, Academia 10/12, Netflix 12/12 e mais 3');
    expect(text(upcoming)).toContain('−R$ 3.352,19');
    expect(text(upcoming)).toContain('−R$ 736,20');

    // A linha abre a lista dos itens (botão com aria-expanded).
    const toggle = within(upcoming).getByRole('button', { name: 'Ver 6 recorrentes' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await h.user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(list).not.toBeNull();
    expect(text(list as HTMLElement)).toContain('31/12Curso de inglês−R$ 389,00');

    expect(text(within(account).getByTestId('closing-row'))).toBe(
      'Saldo previsto em 31 de dezembroR$ 801,48',
    );
  });

  it('gráfico com resumo em texto, rodapé e "ver tabela"', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const figure = await h.screen.findByRole('figure', { name: 'Saldo dia a dia' });
    expect(figure).toHaveAccessibleDescription(
      /Começa o mês em −R\$\s6\.395,53.*hoje \(08\/12\).*mais baixo do mês é −R\$\s10\.298,83 em 14\/12, volta ao positivo em 15\/12/,
    );
    expect(within(figure).getByTestId('balance-lowest')).toBeInTheDocument();
    expect(within(figure).getByTestId('balance-recovers')).toBeInTheDocument();
    expect(within(figure).getByTestId('balance-today')).toBeInTheDocument();
    expect(text(figure)).toContain('Mais baixo de dezembro: −R$ 10.298,83 em 14/12.');
    expect(text(figure)).toContain('Volta ao positivo em 15/12.');

    await h.user.click(within(figure).getByRole('button', { name: 'ver tabela' }));
    const table = within(figure).getByRole('table', { name: /Saldo no fim de cada dia/ });
    const row14 = within(table).getByRole('row', { name: /14\/12/ });
    expect(text(row14)).toContain('Ainda vai acontecer');
    expect(text(row14)).toContain('−R$ 10.298,83');
    expect(within(table).getAllByRole('row')).toHaveLength(31 + 1);
  });

  it('mês a mês do início até o mês atual, com o transporte e o mês em andamento', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const [nov, dec] = rows as [HTMLElement, HTMLElement];
    expect(text(nov)).toContain('nov/26Fechado');
    expect(text(nov)).toContain('(ponto de partida)');
    expect(text(nov)).toContain('−R$ 6.395,53');
    expect(text(dec)).toContain('dez/26Em andamento');
    expect(dec).toHaveAttribute('aria-current', 'date');
    expect(text(dec)).toContain('R$ 801,48');

    // Celular: o cartão do mês que começa pelo ponto de partida diz de onde veio.
    const cards = within(h.screen.getByRole('list', { name: 'Saldo mês a mês' })).getAllByRole(
      'listitem',
    );
    expect(text(cards[0] as HTMLElement)).toContain('veio R$ 1.850,00 (ponto de partida)');
    expect(text(cards[1] as HTMLElement)).not.toContain('ponto de partida');
  });

  it('"Como a conta é feita" e o link para ajustar o ponto de partida', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const note = await h.screen.findByRole('complementary', { name: 'Como a conta é feita' });
    expect(text(note)).toContain('Compra no cartão conta na data da compra');
    expect(text(note)).toContain('Ponto de partida: você tinha R$ 1.850,00 no fim de 31/10/2026');
    await h.user.click(within(note).getByRole('link', { name: 'Ajustar ponto de partida' }));
    await h.screen.findByRole('heading', { level: 1, name: 'Preferências' });
    expect(h.history.location.pathname).toBe('/preferencias');
    expect(h.history.location.hash).toBe('#ponto-de-partida');
    expect(
      await h.screen.findByRole('region', { name: 'Ponto de partida do saldo' }),
    ).toHaveAttribute('id', 'ponto-de-partida');
  });
});

describe('Status financeiro — outros estados', () => {
  it('mês sem receita: aviso discreto e sem a frase do ponto mais baixo', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = noIncomeScenario();
    const h = await openPage();
    const top = await hero(h);
    expect(text(top)).toContain('Hoje, 1º de dezembro');
    expect(within(top).getByText('Nenhuma receita lançada em dezembro ainda.')).toBeVisible();
    expect(within(top).queryByTestId('lowest-note')).not.toBeInTheDocument();
    const table = h.screen.getByRole('table', { name: /Saldo mês a mês/ });
    expect(text(table)).toContain('Em andamento · sem receita lançada');
  });

  it('sempre positivo: frase tranquila e "Começo" quando o saldo parte do zero', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = positiveScenario();
    const h = await openPage();
    const top = await hero(h);
    expect(text(within(top).getByTestId('lowest-note'))).toBe(
      'Seu saldo fica positivo o mês todo. O mais baixo é R$ 1.400,00, por volta do dia 10.',
    );
    const account = h.screen.getByRole('region', { name: 'A conta de dezembro' });
    expect(text(account)).toContain('Começoseu primeiro lançamento é deste mês');
    expect(
      within(h.screen.getByRole('figure', { name: 'Saldo dia a dia' })).queryByTestId(
        'balance-recovers',
      ),
    ).not.toBeInTheDocument();
    const note = h.screen.getByRole('complementary', { name: 'Como a conta é feita' });
    expect(text(note)).toContain('Ponto de partida: seu primeiro lançamento, 01/12/2026');
  });

  it('vazio: explica, oferece o Lançar (pessoal) e o ponto de partida', async () => {
    desktop();
    session.user = meCouple;
    fake.balanceStatus = emptyScenario();
    const h = await openPage();
    expect(
      await h.screen.findByRole('heading', { name: 'Ainda não dá para mostrar o seu status' }),
    ).toBeInTheDocument();
    expect(h.screen.getByText('“recebi 5 mil de salário dia 15”')).toBeInTheDocument();
    expect(
      h.screen.getByRole('link', { name: 'Ajustar ponto de partida' }).getAttribute('href'),
    ).toMatch(/^\/preferencias(\?.*)?#ponto-de-partida$/);
    const main = h.screen.getByRole('main');
    await h.user.click(within(main).getByRole('button', { name: 'Lançar' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Lançar' });
    expect(within(dialog).getByRole('radio', { name: 'Pessoal' })).toBeChecked();
  });

  it('carregando: esqueleto com aviso ao leitor de tela', async () => {
    desktop();
    session.user = meSolo;
    fake.delayMs = 200;
    const h = renderApp('/status-financeiro');
    expect(await h.screen.findByText('Carregando o status financeiro…')).toBeInTheDocument();
    expect(await hero(h)).toBeInTheDocument();
  });

  it('erro: mensagem e "Tentar de novo" busca outra vez', async () => {
    desktop();
    session.user = meSolo;
    fake.failures.set('/api/dashboard/balance-status', 500);
    const h = await openPage();
    const alert = await h.screen.findByRole('alert');
    expect(text(alert)).toContain('Não foi possível calcular o status financeiro.');
    fake.failures.clear();
    await h.user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await hero(h)).toBeInTheDocument();
  });

  it('lançar algo invalida o status (busca de novo ao voltar)', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    await hero(h);
    await h.queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await waitFor(() => {
      expect(h.queryClient.getQueryState(balanceStatusKeys.all())?.dataUpdateCount).toBe(2);
    });
  });
});

describe('Status financeiro — pior caso (break-ui)', () => {
  it('83 meses: mostra os últimos 12 e abre os anteriores', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = worstCaseScenario();
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(12);
    // O mês corrente continua à vista.
    expect(within(table).getAllByRole('row').at(-1)).toHaveAttribute('aria-current', 'date');
    const more = h.screen.getByRole('button', { name: 'Mostrar os 71 meses anteriores' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await h.user.click(more);
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(83);
    expect(
      h.screen.getByRole('button', { name: 'Mostrar só os últimos 12 meses' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('130 gastos e a API manda 100: a lista diz quantos faltam e onde ver', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = worstCaseScenario();
    const h = await openPage();
    const account = await h.screen.findByRole('region', { name: 'A conta de dezembro' });
    const toggle = within(account).getByRole('button', { name: 'Ver 131 gastos' });
    await h.user.click(toggle);
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(text(list as HTMLElement)).toContain(
      'E mais 31 itens: a lista mostra os 100 primeiros.',
    );
    expect(
      within(list as HTMLElement).getByRole('link', { name: 'Ver todos em Lançamentos' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/lancamentos\?mes=2026-12/));
    // Lista longa: "Esconder a lista" também no fim, que devolve o foco ao botão de cima.
    await h.user.click(within(account).getByRole('button', { name: 'Esconder a lista' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('um dia só: a legenda não mostra linhas que não existem', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = singleDayScenario();
    const h = await openPage();
    const figure = await h.screen.findByRole('figure', { name: 'Saldo dia a dia' });
    expect(text(figure)).not.toContain('Aconteceu');
    expect(text(figure)).not.toContain('Ainda vai acontecer');
    expect(text(figure)).toContain('Mais baixo do mês');
  });
});
