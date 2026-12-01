import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { balanceStatusKeys } from '@/lib/api/balance-status';
import { meCouple, meSolo, session } from '@/test/api-mocks';
import {
  decemberNextScenario,
  emptyScenario,
  januaryNoIncomeScenario,
  noIncomeScenario,
  positiveScenario,
  recurringIncomeScenario,
  singleDayScenario,
  startsNextMonthScenario,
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

/** Cartão do mês corrente / do próximo (nome = mês + estado escrito). */
const currentCard = (h: AppHarness, month = 'Dezembro') =>
  h.screen.findByRole('region', { name: `${month} Em andamento` });
const nextCard = (h: AppHarness, month = 'Janeiro') =>
  h.screen.findByRole('region', { name: `${month} Próximo mês` });

/** Rótulos das linhas da conta de um cartão, na ordem. */
function accountLabels(card: HTMLElement): string[] {
  const list = within(card).getByRole('list', { name: /^A conta de / });
  return within(list)
    .getAllByRole('listitem')
    .filter((li) => li.parentElement === list)
    .map((li) => text(li.querySelector('p') as HTMLElement).replace(/^[=↳] ?/, ''));
}

/** A linha da conta que começa com `label`. */
function accountRow(card: HTMLElement, label: RegExp): HTMLElement {
  const list = within(card).getByRole('list', { name: /^A conta de / });
  const row = within(list)
    .getAllByRole('listitem')
    .find((li) => li.parentElement === list && label.test(text(li)));
  if (!row) throw new Error(`linha ${String(label)} não encontrada`);
  return row;
}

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
    expect(await currentCard(h)).toBeInTheDocument();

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
    await currentCard(h);
    expect(h.screen.queryByRole('tablist', { name: 'Escopo' })).not.toBeInTheDocument();
  });
});

describe('Status financeiro — o mês corrente e o próximo (números do usuário)', () => {
  it('dois cartões iguais: par Resultado + Fim e as mesmas linhas na mesma ordem', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    const dec = await nextCard(h, 'Dezembro');

    expect(text(within(nov).getByTestId('pair-result'))).toBe(
      'Resultado de novembro−R$ 5.155,35falta no mês',
    );
    expect(text(within(nov).getByTestId('pair-closing'))).toBe(
      'Fim de novembro−R$ 6.395,53com o que veio de outubro',
    );
    expect(text(within(dec).getByTestId('pair-result'))).toBe(
      'Resultado de dezembro+R$ 6.027,04sobra no mês',
    );
    expect(text(within(dec).getByTestId('pair-closing'))).toBe(
      'Fim de dezembro−R$ 368,49com o que veio de novembro',
    );

    const rows = [
      'Receitas lançadas',
      'Gastos lançados',
      'Recorrentes que ainda vão cair',
      'Resultado de MÊS',
      'Veio de ANTERIOR',
      'Fim de MÊS',
    ];
    expect(accountLabels(nov)).toEqual(
      rows.map((r) => r.replace('MÊS', 'novembro').replace('ANTERIOR', 'outubro')),
    );
    expect(accountLabels(dec)).toEqual(
      rows.map((r) => r.replace('MÊS', 'dezembro').replace('ANTERIOR', 'novembro')),
    );
  });

  it('a conta do corrente: receitas, gastos lançados, recorrentes, resultado, veio e fim', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    expect(text(accountRow(nov, /^Receitas lançadas/))).toContain('+R$ 12.613,47');
    expect(text(accountRow(nov, /^Receitas lançadas/))).toContain(
      '2 lançamentos · Salário 05/11, Reembolso do plano 28/11',
    );
    const spent = text(accountRow(nov, /^Gastos lançados/));
    expect(spent).toContain('16 lançamentos, 6 deles recorrentes');
    expect(spent).toContain('−R$ 17.379,82');
    const rec = text(accountRow(nov, /^Recorrentes/));
    expect(rec).toContain('1 recorrente · Curso de inglês 30/11');
    expect(rec).toContain('−R$ 389,00');
    expect(text(within(nov).getByTestId('result-row'))).toBe(
      '= Resultado de novembrofalta no mês−R$ 5.155,35',
    );
    expect(text(within(nov).getByTestId('carry-row'))).toBe(
      '↳ Veio de outubrofim de outubro−R$ 1.240,18',
    );
    expect(text(within(nov).getByTestId('closing-row'))).toBe('= Fim de novembro−R$ 6.395,53');
  });

  it('"Hoje" e o ponto mais baixo só no corrente; o próximo tem só a conta', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    const dec = await nextCard(h, 'Dezembro');
    expect(text(within(nov).getByTestId('today-line'))).toBe('Hoje, 29 de novembro: −R$ 6.006,53');
    expect(text(within(nov).getByTestId('lowest-note'))).toBe(
      'Seu saldo chegou a −R$ 6.620,00 no dia 27. Pelo que já está lançado, não volta ao positivo em novembro.',
    );
    expect(within(dec).queryByTestId('today-line')).not.toBeInTheDocument();
    expect(within(dec).queryByTestId('lowest-note')).not.toBeInTheDocument();
    expect(text(dec)).toContain('Soma só o que já tem data em dezembro');
    // Um gráfico só (do corrente).
    expect(h.screen.getAllByRole('figure', { name: 'Saldo dia a dia' })).toHaveLength(1);
  });

  it('a conta do próximo: o que tem data nele, recorrentes e o veio do corrente', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const dec = await nextCard(h, 'Dezembro');
    const income = text(accountRow(dec, /^Receitas lançadas/));
    expect(income).toContain('2 com data em dezembro · Salário 05/12, Freela 18/12');
    expect(income).toContain('+R$ 12.999,84');
    const spent = text(accountRow(dec, /^Gastos lançados/));
    expect(spent).toContain('4 com data em dezembro · Presentes 01/12, Notebook (4/10) 10/12');
    expect(spent).toContain('−R$ 3.398,30');
    const rec = text(accountRow(dec, /^Recorrentes/));
    expect(rec).toContain('7 recorrentes · Spotify 03/12, Aluguel 10/12, Academia 10/12 e mais 4');
    expect(rec).toContain('−R$ 3.574,50');
    expect(text(within(dec).getByTestId('result-row'))).toBe(
      '= Resultado de dezembrosobra no mês+R$ 6.027,04',
    );
    expect(text(within(dec).getByTestId('carry-row'))).toBe(
      '↳ Veio de novembrofim previsto de novembro−R$ 6.395,53',
    );
    expect(text(within(dec).getByTestId('closing-row'))).toBe('= Fim de dezembro−R$ 368,49');

    // As linhas do próximo abrem a lista dos itens, como no corrente.
    const toggle = within(dec).getByRole('button', { name: 'Ver 7 recorrentes' });
    await h.user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(text(list as HTMLElement)).toContain('31/12Curso de inglês−R$ 389,00');
  });

  it('a frase aparece só quando resultado e fim têm sinais diferentes', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    const dec = await nextCard(h, 'Dezembro');
    // Novembro: falta no mês e termina negativo (mesmo sinal) → sem frase.
    expect(within(nov).queryByTestId('mismatch-note')).not.toBeInTheDocument();
    // Dezembro: sobra no mês, mas termina negativo → frase.
    expect(text(within(dec).getByTestId('mismatch-note'))).toBe(
      'Dezembro sobra R$ 6.027,04, mas ainda termina negativo por causa dos −R$ 6.395,53 que vêm de novembro.',
    );
  });
});

describe('Status financeiro — receita recorrente prevista (salário fixo)', () => {
  it('linha "Receitas recorrentes a entrar" nos dois cartões; "Receitas lançadas" só as lançadas', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = recurringIncomeScenario();
    const h = await openPage();
    const dec = await currentCard(h, 'Dezembro');
    const jan = await nextCard(h, 'Janeiro');

    const rows = [
      'Receitas lançadas',
      'Receitas recorrentes a entrar',
      'Gastos lançados',
      'Recorrentes que ainda vão cair',
    ];
    expect(accountLabels(dec).slice(0, 4)).toEqual(rows);
    expect(accountLabels(jan).slice(0, 4)).toEqual(rows);

    // Corrente: a venda já lançada (R$ 180) e o salário de 15/12 ainda a entrar.
    expect(text(accountRow(dec, /^Receitas lançadas/))).toContain('+R$ 180,00');
    const decIncome = text(accountRow(dec, /^Receitas recorrentes a entrar/));
    expect(decIncome).toContain('1 recorrente · Salário 15/12');
    expect(decIncome).toContain('+R$ 12.000,00');
    expect(within(dec).queryByTestId('no-income-note')).not.toBeInTheDocument();

    // Próximo: o freela lançado e o salário de janeiro previsto.
    const janLaunched = text(accountRow(jan, /^Receitas lançadas/));
    expect(janLaunched).toContain('1 com data em janeiro · Freela 20/01');
    expect(janLaunched).toContain('+R$ 1.500,00');
    const janIncome = text(accountRow(jan, /^Receitas recorrentes a entrar/));
    expect(janIncome).toContain('1 recorrente · Salário 15/01');
    expect(janIncome).toContain('+R$ 12.000,00');

    // A lista abre com o sinal de receita.
    await h.user.click(
      within(accountRow(dec, /^Receitas recorrentes a entrar/)).getByRole('button', {
        name: /^Ver (1 )?receita recorrente/,
      }),
    );
    expect(text(accountRow(dec, /^Receitas recorrentes a entrar/))).toContain(
      '15/12Salário+R$ 12.000,00',
    );
  });

  it('sem receita recorrente nos dois meses, a linha não aparece', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    expect(accountLabels(nov)).not.toContain('Receitas recorrentes a entrar');
  });
});

describe('Status financeiro — próximo mês sem receita (hoje 02/12)', () => {
  it('aviso no próximo, linha de receitas zerada e a frase no corrente', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = januaryNoIncomeScenario();
    const h = await openPage();
    const dec = await currentCard(h, 'Dezembro');
    const jan = await nextCard(h, 'Janeiro');

    expect(text(within(jan).getByTestId('no-income-note'))).toBe(
      'Nenhuma receita lançada em janeiro ainda. Por enquanto só aparecem os gastos.',
    );
    const income = text(accountRow(jan, /^Receitas lançadas/));
    expect(income).toContain('nenhuma com data em janeiro');
    expect(income).toContain('R$ 0,00');
    expect(text(within(jan).getByTestId('pair-result'))).toBe(
      'Resultado de janeiro−R$ 6.468,59falta no mês',
    );
    expect(text(within(jan).getByTestId('pair-closing'))).toBe(
      'Fim de janeiro−R$ 6.837,08com o que veio de dezembro',
    );
    expect(text(accountRow(jan, /^Gastos lançados/))).toContain('−R$ 2.894,09');
    expect(within(jan).queryByTestId('mismatch-note')).not.toBeInTheDocument();

    // Dezembro (corrente) sobra, mas termina negativo: a frase diz de onde veio.
    expect(text(within(dec).getByTestId('mismatch-note'))).toBe(
      'Dezembro sobra R$ 6.027,04, mas ainda termina negativo por causa dos −R$ 6.395,53 que vieram de novembro.',
    );
    expect(text(within(dec).getByTestId('pair-closing'))).toContain('−R$ 368,49');

    const table = h.screen.getByRole('table', { name: /Saldo mês a mês/ });
    expect(text(within(table).getAllByRole('row').at(-1) as HTMLElement)).toContain(
      'jan/27Próximo · sem receita lançada',
    );
  });

  it('próximo sem nada lançado: "nada lançado ainda" e o fim igual ao veio', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const jan = await nextCard(h);
    expect(text(within(jan).getByTestId('next-nothing-note'))).toBe(
      'Nada lançado para janeiro ainda.',
    );
    expect(within(jan).queryByTestId('no-income-note')).not.toBeInTheDocument();
    expect(text(within(jan).getByTestId('pair-result'))).toBe(
      'Resultado de janeiroR$ 0,00nada lançado ainda',
    );
    expect(text(within(jan).getByTestId('closing-row'))).toBe('= Fim de janeiroR$ 801,48');
    expect(text(within(jan).getByTestId('carry-row'))).toContain('R$ 801,48');
  });
});

describe('Status financeiro — mês a mês até o próximo', () => {
  it('coluna "Resultado do mês" e a linha do próximo com "Próximo" escrito', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Mês', 'Veio do anterior', 'Receitas', 'Gastos', 'Resultado do mês', 'Fim do mês']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    const [sep, , nov, dec] = rows as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(text(sep)).toContain('−R$ 1.495,50');
    expect(text(nov)).toContain('nov/26Em andamento');
    expect(nov).toHaveAttribute('aria-current', 'date');
    expect(text(nov)).toContain('−R$ 5.155,35');
    expect(text(dec)).toContain('dez/26Próximo');
    expect(dec).not.toHaveAttribute('aria-current');
    expect(text(dec)).toContain('+R$ 6.027,04');
    expect(text(dec)).toContain('−R$ 368,49');

    // Celular: o cartão do próximo também diz "Próximo", com o resultado do mês.
    const cards = within(h.screen.getByRole('list', { name: 'Saldo mês a mês' })).getAllByRole(
      'listitem',
    );
    const last = text(cards.at(-1) as HTMLElement);
    expect(last).toContain('dez/26Próximo');
    expect(last).toContain('no mês +R$ 6.027,04');
    expect(last).toContain('veio −R$ 6.395,53');
  });

  it('a coluna "Mês" fica fixa à esquerda, com o fundo da própria linha', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = worstCaseScenario();
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    const header = within(table).getByRole('columnheader', { name: 'Mês' });
    expect(header).toHaveClass('sticky', 'left-0', 'bg-bg');
    const rows = within(table).getAllByRole('row').slice(1);
    const current = within(rows.at(-2) as HTMLElement).getByRole('rowheader');
    const next = within(rows.at(-1) as HTMLElement).getByRole('rowheader');
    expect(current).toHaveClass('sticky', 'bg-surface-sunken');
    expect(next).toHaveClass('sticky', 'bg-bg');
  });

  it('o transporte e o ponto de partida continuam na tabela', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    const [nov, dec, jan] = rows as [HTMLElement, HTMLElement, HTMLElement];
    expect(text(nov)).toContain('nov/26Fechado');
    expect(text(nov)).toContain('(ponto de partida)');
    expect(text(dec)).toContain('dez/26Em andamento');
    expect(text(jan)).toContain('jan/27Próximo · sem receita lançada');

    const cards = within(h.screen.getByRole('list', { name: 'Saldo mês a mês' })).getAllByRole(
      'listitem',
    );
    expect(text(cards[0] as HTMLElement)).toContain('veio R$ 1.850,00 (ponto de partida)');
    expect(text(cards[1] as HTMLElement)).not.toContain('ponto de partida');
  });
});

describe('Status financeiro — negativo que volta ao positivo', () => {
  it('par do corrente, hoje e a frase do ponto mais baixo', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const dec = await currentCard(h);
    expect(text(within(dec).getByTestId('pair-closing'))).toContain('R$ 801,48');
    expect(text(within(dec).getByTestId('today-line'))).toBe('Hoje, 8 de dezembro: −R$ 7.110,13');
    expect(text(within(dec).getByTestId('lowest-note'))).toBe(
      'Seu saldo chega a −R$ 10.298,83 por volta do dia 14. Volta ao positivo no dia 15.',
    );
    // Resultado e fim positivos: sem frase; tem receita: sem o aviso.
    expect(within(dec).queryByTestId('mismatch-note')).not.toBeInTheDocument();
    expect(within(dec).queryByTestId('no-income-note')).not.toBeInTheDocument();
  });

  it('as linhas listam o mês inteiro e abrem a lista dos itens', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const dec = await currentCard(h);
    const income = text(accountRow(dec, /^Receitas lançadas/));
    expect(income).toContain('2 lançamentos · Venda de livros 01/12, Salário 15/12');
    const rec = text(accountRow(dec, /^Recorrentes/));
    expect(rec).toContain('Aluguel 10/12, Academia 10/12, Netflix 12/12 e mais 3');
    expect(rec).toContain('−R$ 3.352,19');
    expect(text(accountRow(dec, /^Gastos lançados/))).toContain(
      '12 lançamentos, 1 deles recorrente',
    );

    const toggle = within(dec).getByRole('button', { name: 'Ver 6 recorrentes' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await h.user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(text(list as HTMLElement)).toContain('31/12Curso de inglês−R$ 389,00');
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
    expect(text(figure)).toContain('Dezembro · só o mês em andamento');
    expect(text(figure)).toContain('Mais baixo de dezembro: −R$ 10.298,83 em 14/12.');
    expect(text(figure)).toContain('Volta ao positivo em 15/12.');

    await h.user.click(within(figure).getByRole('button', { name: 'ver tabela' }));
    const table = within(figure).getByRole('table', { name: /Saldo no fim de cada dia/ });
    const row14 = within(table).getByRole('row', { name: /14\/12/ });
    expect(text(row14)).toContain('Ainda vai acontecer');
    expect(text(row14)).toContain('−R$ 10.298,83');
    expect(within(table).getAllByRole('row')).toHaveLength(31 + 1);
  });

  it('"Como a conta é feita" vai até o próximo mês e leva ao ponto de partida', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const note = await h.screen.findByRole('complementary', { name: 'Como a conta é feita' });
    expect(text(note)).toContain('O próximo mês soma o que já tem data nele');
    expect(text(note)).toContain('meses depois dele não entram');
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

describe('Status financeiro — celular', () => {
  it('os dois cartões empilham antes do gráfico: corrente, próximo, gráfico, mês a mês', async () => {
    session.user = meSolo;
    fake.balanceStatus = decemberNextScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    const dec = await nextCard(h, 'Dezembro');
    const chart = h.screen.getByRole('figure', { name: 'Saldo dia a dia' });
    const months = h.screen.getByRole('region', { name: 'Mês a mês' });
    const order = [nov, dec, chart, months];
    for (let i = 1; i < order.length; i++) {
      expect(
        (order[i - 1] as HTMLElement).compareDocumentPosition(order[i] as HTMLElement) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    // Os dois cartões dividem a mesma grade: uma coluna no celular, duas a partir de 1024px.
    const cards = h.screen.getByTestId('month-cards');
    expect(cards).toContainElement(nov);
    expect(cards).toContainElement(dec);
    expect(cards).not.toContainElement(chart);
    expect(cards.className).toContain('grid-cols-1');
    expect(cards.className).toContain('desktop:grid-cols-2');
  });
});

describe('Status financeiro — outros estados', () => {
  it('corrente sem receita: aviso discreto e sem a frase do ponto mais baixo', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = noIncomeScenario();
    const h = await openPage();
    const dec = await currentCard(h);
    expect(text(within(dec).getByTestId('today-line'))).toContain('Hoje, 1º de dezembro');
    expect(text(within(dec).getByTestId('no-income-note'))).toBe(
      'Nenhuma receita lançada em dezembro ainda.',
    );
    expect(within(dec).queryByTestId('lowest-note')).not.toBeInTheDocument();
    const table = h.screen.getByRole('table', { name: /Saldo mês a mês/ });
    expect(text(table)).toContain('Em andamento · sem receita lançada');
  });

  it('sempre positivo: frase tranquila e "Começo" quando o saldo parte do zero', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = positiveScenario();
    const h = await openPage();
    const dec = await currentCard(h);
    expect(text(within(dec).getByTestId('lowest-note'))).toBe(
      'Seu saldo fica positivo o mês todo. O mais baixo é R$ 1.400,00, por volta do dia 10.',
    );
    expect(text(within(dec).getByTestId('carry-row'))).toContain(
      'Começoseu primeiro lançamento é deste mês',
    );
    expect(text(within(dec).getByTestId('pair-closing'))).toContain('sem saldo anterior');
    expect(
      within(h.screen.getByRole('figure', { name: 'Saldo dia a dia' })).queryByTestId(
        'balance-recovers',
      ),
    ).not.toBeInTheDocument();
    const note = h.screen.getByRole('complementary', { name: 'Como a conta é feita' });
    expect(text(note)).toContain('Ponto de partida: seu primeiro lançamento, 01/12/2026');
  });

  it('tudo começa no próximo mês: o corrente zerado e coerente, sem gráfico', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = startsNextMonthScenario();
    const h = await openPage();
    const nov = await currentCard(h, 'Novembro');
    const dec = await nextCard(h, 'Dezembro');
    expect(text(within(nov).getByTestId('starts-next-note'))).toBe(
      'Seus lançamentos começam em 3 de dezembro: novembro fica zerado.',
    );
    expect(text(within(nov).getByTestId('pair-result'))).toBe(
      'Resultado de novembroR$ 0,00nada lançado ainda',
    );
    expect(within(nov).queryByTestId('today-line')).not.toBeInTheDocument();
    expect(within(nov).queryByTestId('lowest-note')).not.toBeInTheDocument();
    expect(text(within(nov).getByTestId('carry-row'))).toContain(
      'Começoseus lançamentos começam em dezembro',
    );
    // Sem gráfico de uma linha plana: o bloco explica.
    expect(h.screen.queryByRole('figure', { name: 'Saldo dia a dia' })).not.toBeInTheDocument();
    expect(text(h.screen.getByRole('region', { name: 'Saldo dia a dia' }))).toContain(
      'Nada lançado em novembro',
    );

    expect(text(within(dec).getByTestId('pair-result'))).toContain('+R$ 4.654,20');
    expect(text(dec)).toContain('Começa em 3 de dezembro · soma só o que já tem data em dezembro');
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
    expect(await currentCard(h)).toBeInTheDocument();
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
    expect(await currentCard(h)).toBeInTheDocument();
  });

  it('lançar algo invalida o status (busca de novo ao voltar)', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    await currentCard(h);
    await h.queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await waitFor(() => {
      expect(h.queryClient.getQueryState(balanceStatusKeys.all())?.dataUpdateCount).toBe(2);
    });
  });
});

describe('Status financeiro — pior caso (break-ui)', () => {
  it('84 meses (83 + o próximo): mostra os últimos 12 e abre os anteriores', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = worstCaseScenario();
    const h = await openPage();
    const table = await h.screen.findByRole('table', { name: /Saldo mês a mês/ });
    const rows = () => within(table).getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(12);
    // O corrente e o próximo continuam à vista (as duas últimas linhas).
    expect(rows().at(-2)).toHaveAttribute('aria-current', 'date');
    expect(text(rows().at(-1) as HTMLElement)).toContain('jan/27Próximo');
    const more = h.screen.getByRole('button', { name: 'Mostrar os 72 meses anteriores' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await h.user.click(more);
    expect(rows()).toHaveLength(84);
    expect(
      h.screen.getByRole('button', { name: 'Mostrar só os últimos 12 meses' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('listas acima de 100 (a API manda 100): "E mais N" nos dois cartões', async () => {
    desktop();
    session.user = meSolo;
    fake.balanceStatus = worstCaseScenario();
    const h = await openPage();

    const dec = await currentCard(h);
    const toggle = within(dec).getByRole('button', { name: 'Ver 132 gastos' });
    await h.user.click(toggle);
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(text(list as HTMLElement)).toContain(
      'E mais 32 itens: a lista mostra os 100 primeiros.',
    );
    expect(
      within(list as HTMLElement).getByRole('link', { name: 'Ver todos em Lançamentos' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/lancamentos\?mes=2026-12/));
    // Lista longa: "Esconder a lista" também no fim, que devolve o foco ao botão de cima.
    await h.user.click(within(dec).getByRole('button', { name: 'Esconder a lista' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();

    const jan = await nextCard(h);
    const nextToggle = within(jan).getByRole('button', { name: 'Ver 130 gastos' });
    await h.user.click(nextToggle);
    const nextList = document.getElementById(nextToggle.getAttribute('aria-controls') ?? '');
    expect(text(nextList as HTMLElement)).toContain(
      'E mais 30 itens: a lista mostra os 100 primeiros.',
    );
    expect(
      within(nextList as HTMLElement).getByRole('link', { name: 'Ver todos em Lançamentos' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/lancamentos\?mes=2027-01/));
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
