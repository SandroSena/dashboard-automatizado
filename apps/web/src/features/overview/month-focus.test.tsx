import type { DailyBreakdownDto } from '@repo/shared';
import { waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { bandOf } from '@/components/charts/days-calendar';
import { addMonths, formatMonthName, formatMonthTitle, monthOf, monthRange } from '@/lib/format';
import { useLaunchStore } from '@/stores/launch-store';
import { meSolo, server, session } from '@/test/api-mocks';
import { dailyOf, fake, thisMonth, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';

/**
 * Painel "Mês em foco" (Fase 7, opção A, ADR 0025): cabeçalho (manchete, setas do mês e régua),
 * KPIs do 1º mês, Ritmo do mês, Dias do mês, Destaques, Lançamentos recentes, semanas do mês na
 * Evolução e os vazios compactos. Números da API falsa (`dailyOf` imita o `GET /dashboard/daily`).
 */

const DESKTOP = '(min-width: 64rem)';
const TABLET = '(min-width: 40rem)';
const desktop = () => {
  setMedia(DESKTOP, true);
  setMedia(TABLET, true);
};

const m = thisMonth();
const prev = addMonths(m, -1);
const next = addMonths(m, 1);
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);

/** 1º mês de uso: some tudo antes do mês corrente. */
const onlyThisMonth = () => {
  fake.transactions = fake.transactions.filter((t) => monthOf(t.occurredOn) >= m);
};

/**
 * Troca a resposta do `daily` do mês corrente (o "hoje" dos testes é o dia real; antes do dia 5
 * a API não estima — aqui o teste escolhe).
 */
function withDaily(patch: (d: DailyBreakdownDto) => DailyBreakdownDto) {
  server.use(
    http.get('*/api/dashboard/daily', ({ request }) => {
      const sp = new URL(request.url).searchParams;
      const month = sp.get('month') ?? m;
      const householdId = sp.get('householdId');
      const d = dailyOf(
        householdId ? { context: 'household', householdId } : { context: 'personal' },
        month,
      );
      return HttpResponse.json(month === m ? patch(d) : d);
    }),
  );
}

const withProjection = (d: DailyBreakdownDto): DailyBreakdownDto => ({
  ...d,
  averageDailyExpenseCents: 33_330,
  projection: {
    expenseCents: 999_900,
    method: 'daily-average',
    basedOnDays: Math.max(5, d.elapsedDays),
    exceedsIncome: false,
  },
});

describe('Cabeçalho: manchete, setas do mês e régua', () => {
  it('"Sobram … até agora", régua no ritmo e setas ‹ › dentro do que há', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    const headline = (await h.screen.findByRole('heading', { level: 1, name: /, Sandro$/ }))
      .parentElement;
    await waitFor(() => {
      expect(plain(headline?.textContent ?? '')).toMatch(
        /Sobram R\$ [\d.,]+ até agora: entrou R\$ 11\.000,00 e saiu R\$ [\d.,]+ em \S+\./,
      );
    });

    const ruler = await h.screen.findByTestId('month-ruler');
    expect(within(ruler).getByRole('heading', { name: 'O mês até aqui' })).toBeInTheDocument();
    expect(plain(ruler.textContent)).toContain(
      `dia ${String(Number(today().slice(8)))} de ${String(Number(monthRange(m).to.slice(8)))}`,
    );
    expect(plain(ruler.textContent)).toMatch(/No ritmo\. Já saiu [\d,]+% do que entrou/);

    // Seta da frente parada no mês corrente (sem meses futuros); a de trás vai para o anterior.
    expect(
      h.screen.getByRole('button', { name: `Próximo mês: ${formatMonthTitle(next)}` }),
    ).toBeDisabled();
    await h.user.click(
      h.screen.getByRole('button', { name: `Mês anterior: ${formatMonthTitle(prev)}` }),
    );
    await waitFor(() => {
      expect(currentHref(h.history)).toBe(`/?mes=${prev}`);
    });
    // O mês anterior é o 1º com lançamento: a seta de trás para nele.
    expect(
      await h.screen.findByRole('button', {
        name: `Mês anterior: ${formatMonthTitle(addMonths(prev, -1))}`,
      }),
    ).toBeDisabled();
    // Mês fechado: a régua vira "Saiu X% do que entrou", sem o dia nem a opinião.
    const closed = await h.screen.findByTestId('month-ruler');
    await waitFor(() => {
      expect(plain(closed.textContent)).toContain(`${formatMonthName(prev)} inteiro`);
    });
    expect(plain(closed.textContent)).toMatch(/Saiu[\d,]+% do que entrou/);
    expect(plain(closed.textContent)).not.toMatch(/No ritmo|calendário/);
  });

  it('na frente do calendário: ícone de atenção e texto neutro — nada vermelho', async () => {
    desktop();
    session.user = meSolo;
    const base = fake.transactions.find((t) => t.context === 'personal' && t.type === 'expense');
    if (!base) throw new Error('seed');
    fake.transactions.push({
      ...base,
      id: '0193a000-0000-7000-8000-9a0000000001',
      occurredOn: today(),
      description: 'Notebook',
      amountCents: 900_000,
      installment: null,
    });
    const h = renderApp('/');
    const ruler = await h.screen.findByTestId('month-ruler');
    await waitFor(() => {
      expect(plain(ruler.textContent)).toContain('O gasto está na frente do calendário.');
    });
    const status = ruler.querySelector('[data-pace="ahead"]');
    expect(status?.querySelector('svg')).toHaveClass('text-warning');
    expect(ruler.querySelector('.text-negative')).toBeNull();
  });

  it('sem receita lançada: a régua do dinheiro fica hachurada e explica', async () => {
    desktop();
    session.user = meSolo;
    fake.transactions = fake.transactions.filter(
      (t) => !(t.type === 'income' && monthOf(t.occurredOn) === m),
    );
    const h = renderApp('/');
    const ruler = await h.screen.findByTestId('month-ruler');
    await waitFor(() => {
      expect(plain(ruler.textContent)).toContain('sem receita lançada');
    });
    expect(plain(ruler.textContent)).toContain(
      'Quando você lançar o que entrou no mês, esta régua mostra quanto disso já saiu.',
    );
  });
});

describe('KPIs no 1º mês', () => {
  it('sem "vs <mês>": contexto (lançamentos, por dia) e a nota de quando a comparação começa', async () => {
    desktop();
    session.user = meSolo;
    onlyThisMonth();
    const h = renderApp('/');
    const strip = await h.screen.findByLabelText('Resumo do mês');
    await waitFor(() => {
      expect(plain(strip.textContent)).toContain('1º mês no app');
    });
    const text = plain(strip.textContent);
    expect(text).not.toMatch(/vs \w{3}\/\d{2}/);
    expect(within(strip).queryByText(/favorável/)).toBeNull();
    expect(text).toMatch(/6 lançamentos · R\$ [\d.,]+ por dia/);
    expect(text).toContain('1 lançamento');
    expect(text).toContain('do que entrou até agora');
    expect(
      h.screen.getByText(
        `Primeiro mês no app: a comparação com o mês anterior começa em ${formatMonthName(next)}. Até lá, o painel mostra o mês dia a dia.`,
      ),
    ).toBeVisible();
  });
});

describe('Ritmo do mês', () => {
  it('estimativa marcada (legenda, resumo e tabela) e o mês anterior pontilhado com histórico', async () => {
    desktop();
    session.user = meSolo;
    withDaily(withProjection);
    const h = renderApp('/');
    const pace = await h.screen.findByRole('figure', { name: 'Ritmo do mês' });
    await waitFor(() => {
      expect(pace).toHaveAccessibleDescription(
        /Estimativa de R\$\s9\.999,00 no dia \d+, se seguir no ritmo de R\$\s333,30 por dia \(é estimativa, não total\)/,
      );
    });
    expect(
      within(pace).getAllByText('Estimativa (se seguir no ritmo de R$ 333,30 por dia)', {
        normalizer: plain,
      }).length,
    ).toBeGreaterThan(0);
    expect(within(pace).getAllByText('O que entrou').length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(
        within(pace).getAllByText(`${cap(formatMonthName(prev))}, para comparar`).length,
      ).toBeGreaterThan(0);
    });
    await h.user.click(within(pace).getByRole('button', { name: 'ver tabela' }));
    expect(within(pace).getByRole('cell', { name: /\(estimativa\)$/ })).toBeInTheDocument();
    // A estimativa nunca entra nos KPIs nem na manchete.
    expect(plain(h.screen.getByLabelText('Resumo do mês').textContent)).not.toContain('9.999,00');
  });

  it('1º mês: sem linha de comparação', async () => {
    desktop();
    session.user = meSolo;
    onlyThisMonth();
    withDaily(withProjection);
    const h = renderApp('/');
    const pace = await h.screen.findByRole('figure', { name: 'Ritmo do mês' });
    await within(pace).findByTestId('month-pace-chart');
    expect(within(pace).queryByText(/para comparar/)).toBeNull();
  });

  it('antes do dia 5: "A estimativa aparece a partir do dia 5" (no Ritmo e nos Destaques)', async () => {
    desktop();
    session.user = meSolo;
    withDaily((d) => ({ ...d, projection: null, projectionAvailableFrom: `${m}-05` }));
    const h = renderApp('/');
    const pace = await h.screen.findByRole('figure', { name: 'Ritmo do mês' });
    expect(await within(pace).findByText('A estimativa aparece a partir do dia 5.')).toBeVisible();
    expect(within(pace).queryByText(/^Estimativa \(se seguir/)).toBeNull();
    const highlights = h.screen.getByRole('region', { name: 'Destaques' });
    expect(
      await within(highlights).findByText('A estimativa aparece a partir do dia 5.'),
    ).toBeVisible();
  });

  it('sem nenhum gasto: vazio que convida a lançar', async () => {
    desktop();
    session.user = meSolo;
    fake.transactions = [];
    const h = renderApp('/');
    const pace = await h.screen.findByRole('figure', { name: 'Ritmo do mês' });
    expect(
      await within(pace).findByRole('heading', {
        name: `Nenhum gasto em ${formatMonthName(m)} até agora`,
      }),
    ).toBeVisible();
    await h.user.click(within(pace).getByRole('button', { name: 'Lançar o primeiro gasto' }));
    expect(useLaunchStore.getState().open).toBe(true);
  });

  it('carregando: skeleton com a forma do gráfico', async () => {
    desktop();
    session.user = meSolo;
    // O daily não responde: os blocos que dependem dele ficam no skeleton.
    server.use(http.get('*/api/dashboard/daily', () => delay('infinite')));
    const h = renderApp('/');
    expect(await h.screen.findByText('Carregando Ritmo do mês')).toBeInTheDocument();
    expect(await h.screen.findByText('Carregando Dias do mês')).toBeInTheDocument();
  });
});

describe('Dias do mês', () => {
  it('cada dia com data e valor no nome, setas do teclado e Enter abre a lista do dia', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    const days = await h.screen.findByRole('figure', { name: 'Dias do mês' });
    const grid = await within(days).findByRole('grid', {
      name: `Gasto por dia em ${formatMonthName(m)}`,
    });
    const day1 = within(grid).getByRole('button', { name: /^1 de \S+, / });
    expect(day1).toHaveAccessibleName(/R\$\s2\.400,00, 2 lançamentos, o maior do mês$/);
    // Só um dia entra na ordem do Tab (o de hoje); as setas andam pela grade.
    const tabbable = within(grid)
      .getAllByRole('button')
      .filter((b) => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toHaveAttribute('aria-current', 'date');
    day1.focus();
    await h.user.keyboard('{ArrowDown}');
    expect(within(grid).getByRole('button', { name: /^8 de / })).toHaveFocus();
    await h.user.keyboard('{ArrowUp}{Home}');
    expect(day1).toHaveFocus();
    // Dias que ainda não chegaram são anunciados assim (e tracejados).
    const last = Number(today().slice(8));
    const after = within(grid).queryByRole('button', {
      name: new RegExp(`^${String(last + 1)} de `),
    });
    if (after) {
      expect(after).toHaveAccessibleName(/ainda não chegou$/);
      // P2: a legenda ganha a amostra tracejada.
      expect(
        within(within(days).getByRole('list', { name: 'Legenda das cores' })).getByText(
          'ainda não chegou',
        ),
      ).toBeInTheDocument();
    }
    // P3: dia sem gasto tem um "–" (não só a cor) — no celular é tudo o que a célula mostra.
    const noSpend = within(grid)
      .getAllByRole('button')
      .find((b) => /, sem gasto/.test(b.getAttribute('aria-label') ?? ''));
    if (noSpend) expect(noSpend).toHaveTextContent('–');
    // Legenda em reais (não só cor) e a frase do dia que mais pesou.
    expect(within(days).getByText('mais de R$ 1 mil')).toBeInTheDocument();
    expect(plain(days.textContent)).toContain('O dia que mais pesou foi');
    expect(plain(days.textContent)).toContain('(Aluguel)');

    await h.user.keyboard('{Enter}');
    const dialog = await h.screen.findByRole('dialog', { name: /, 1 de / });
    expect(await within(dialog).findByText('Aluguel')).toBeVisible();
    expect(plain(dialog.textContent)).toContain('+R$ 11.000,00');
    expect(plain(dialog.textContent)).toContain('−R$ 2.400,00');
  });

  it('faixas fixas em reais', () => {
    expect([0, 1, 10_000, 10_001, 30_000, 100_000, 100_001].map(bandOf)).toEqual([
      0, 1, 1, 2, 2, 3, 4,
    ]);
  });
});

describe('Destaques', () => {
  it('estimativa, média por dia, maior gasto e categoria que mais pesou (com atalhos)', async () => {
    desktop();
    session.user = meSolo;
    withDaily(withProjection);
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    expect(await within(block).findByText('Fim do mês, se seguir assim')).toBeVisible();
    const text = plain(block.textContent);
    expect(text).toContain('estimativa');
    expect(text).toContain('R$ 9.999,00');
    expect(text).toContain('Ritmo de R$ 333,30 por dia. Fica abaixo do que entrou.');
    expect(text).toMatch(/Média por diaR\$ 333,30Em \d+ dias? de \S+\./);
    expect(text).toContain('Maior gastoR$ 2.400,00');
    expect(text).toContain('Aluguel, 01');
    expect(text).toContain('Categoria que mais pesouMoradia');

    await h.user.click(within(block).getByRole('link', { name: /Categoria que mais pesou/ }));
    await waitFor(() => {
      expect(currentHref(h.history)).toMatch(/^\/lancamentos\?/);
    });
    expect(currentHref(h.history)).toContain(`mes=${m}`);
    expect(currentHref(h.history)).toContain('tipo=despesa');
  });

  it('maior gasto abre o lançamento', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    await h.user.click(await within(block).findByRole('button', { name: /^Maior gasto: Abrir/ }));
    await waitFor(() => {
      expect(currentHref(h.history)).toMatch(/lancamento=/);
    });
  });
});

describe('Lançamentos recentes', () => {
  it('agrupados por dia, com + e − além da cor, e "ver todos" do mês', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Lançamentos recentes' });
    const list = await within(block).findByRole('list', {
      name: `Lançamentos recentes de ${formatMonthName(m)}`,
    });
    const salary = within(list).getByText('+R$ 11.000,00', { normalizer: plain });
    expect(salary).toHaveClass('text-positive');
    const rent = within(list).getByText('−R$ 2.400,00', { normalizer: plain });
    expect(rent).toHaveClass('text-negative');
    expect(within(list).getAllByRole('button')).toHaveLength(7);
    expect(within(block).getByRole('link', { name: 'ver todos' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/lancamentos?mes=${m}`),
    );
  });
});

describe('1º mês: semanas no lugar da evolução e vazios compactos', () => {
  it('Evolução e Fluxo de caixa mostram as semanas do mês', async () => {
    desktop();
    session.user = meSolo;
    onlyThisMonth();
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
    const h = renderApp('/');
    const weeks = await h.screen.findByRole('figure', {
      name: `Semanas de ${formatMonthName(m)}`,
    });
    expect(h.screen.queryByRole('figure', { name: 'Evolução mensal' })).toBeNull();
    expect(await within(weeks).findByTestId('weeks-chart')).toBeInTheDocument();
    expect(weeks).toHaveTextContent(
      'Enquanto não há um mês anterior, a evolução mostra as semanas',
    );
    await h.user.click(within(weeks).getByRole('button', { name: 'ver tabela' }));
    expect(within(weeks).getAllByText(/\(até hoje\)$/).length).toBeGreaterThan(0);
    const flow = h.screen.getByRole('figure', { name: 'Fluxo de caixa' });
    expect(flow).toHaveTextContent(`Semanas de ${formatMonthName(m)}`);
  });

  it('Orçamentos e Próximas parcelas vazios viram uma linha com botão', async () => {
    desktop();
    session.user = meSolo;
    fake.budgets = [];
    fake.transactions = fake.transactions.map((t) => ({ ...t, installment: null }));
    const h = renderApp('/');
    const budgets = await h.screen.findByRole('region', { name: 'Orçamentos' });
    expect(budgets).toHaveTextContent(`Nenhum limite em ${formatMonthName(m)}.`);
    expect(within(budgets).getByRole('link', { name: 'Definir orçamentos' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/orcamentos?mes=${m}`),
    );
    // Enquanto carrega é o bloco normal (skeleton); vazio, vira a linha compacta.
    await h.screen.findByText('Nenhuma compra parcelada.');
    const installments = h.screen.getByRole('region', { name: 'Próximas parcelas' });
    await h.user.click(
      within(installments).getByRole('button', { name: 'Lançar uma compra parcelada' }),
    );
    expect(useLaunchStore.getState().open).toBe(true);
  });
});
