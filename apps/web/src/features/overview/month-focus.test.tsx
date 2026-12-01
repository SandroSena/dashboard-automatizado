import type { DailyBreakdownDto } from '@repo/shared';
import { waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { bandOf } from '@/components/charts/days-calendar';
import {
  addMonths,
  formatMonthAxis,
  formatMonthName,
  formatMonthTitle,
  monthOf,
  monthRange,
} from '@/lib/format';
import { useLaunchStore } from '@/stores/launch-store';
import { HOUSEHOLD_ID, meCouple, meSolo, server, session } from '@/test/api-mocks';
import { dailyOf, fake, showHighlights, thisMonth, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';

// Dia fixo no meio do mês: os textos do ritmo e os dias do mês não podem depender do dia em que
// a suíte roda (no dia 1º não há "ontem" no mês e antes do dia 5 a API não estima o ritmo).
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-18T15:00:00-03:00') });
session.reset();
afterAll(() => {
  vi.useRealTimers();
});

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
  it('"Sobram até agora", medidor no ritmo e setas ‹ › dentro do que há', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    const hero = await h.screen.findByRole('region', { name: /, Sandro$/ });
    await waitFor(() => {
      expect(plain(hero.textContent)).toMatch(
        /Sobram até agora.*Entrou R\$ 11\.000,00 e saiu R\$ [\d.,]+ até agora em \S+\./,
      );
    });

    const ruler = await h.screen.findByTestId('month-ruler');
    expect(within(ruler).getByRole('heading', { name: 'O mês até aqui' })).toBeInTheDocument();
    // Marca "hoje · dia N" e o leitor de tela ouve "dia N de M".
    expect(plain(ruler.textContent)).toContain(`hoje · dia ${String(Number(today().slice(8)))}`);
    expect(plain(ruler.textContent)).toContain(
      `Hoje é o dia ${String(Number(today().slice(8)))} de ${String(Number(monthRange(m).to.slice(8)))}`,
    );
    expect(plain(ruler.textContent)).toMatch(/[\d,]+%do que entrou já saiu/);
    expect(plain(ruler.textContent)).toMatch(
      /No ritmo\. O mês está em [\d,]+% e o gasto, em [\d,]+% do que entrou\./,
    );
    expect(plain(ruler.textContent)).toMatch(/atualizado hoje, \d{2}:\d{2}/);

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
    // Mês fechado: "Mês fechado. Saíram X% do que entrou", sem a marca de hoje nem a opinião.
    const closed = await h.screen.findByTestId('month-ruler');
    await waitFor(() => {
      expect(plain(closed.textContent)).toContain(`${formatMonthName(prev)} inteiro`);
    });
    expect(plain(closed.textContent)).toMatch(/Mês fechado\. Saíram [\d,]+% do que entrou\./);
    expect(plain(closed.textContent)).toContain(
      `mês fechado em ${String(Number(monthRange(prev).to.slice(8)))} de ${formatMonthName(prev)}`,
    );
    expect(within(closed).queryByTestId('gauge-today')).toBeNull();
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
      'Quando você lançar o que entrou no mês, este medidor mostra quanto disso já saiu.',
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
    expect(text).toContain('6 lançamentos · 1º mês no app');
    expect(text).toContain('1 lançamento');
    // Média por dia (da API, `daily`) sem comparação, com os dias contados.
    expect(text).toMatch(/Média por diaR\$ [\d.,]+R\$ [\d.,]+em \d+ dias? até hoje/);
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
    showHighlights(HOUSEHOLD_ID);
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
    // Os skeletons ficam mudos; a tela anuncia "Carregando…" uma vez só (auditoria M4).
    await waitFor(() => {
      expect(document.querySelector('[data-loading="Carregando Ritmo do mês"]')).not.toBeNull();
    });
    expect(document.querySelector('[data-loading="Carregando Dias do mês"]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    const loading = h.screen
      .getAllByRole('status')
      .filter((s) => s.textContent.includes('Carregando'));
    expect(loading).toHaveLength(1);
    expect(loading[0]).toHaveTextContent('Carregando o painel…');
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
      expect(within(days).getByText('ainda não chegou')).toBeInTheDocument();
      // Escala "menos ↔ mais": o leitor de tela ouve as faixas em reais.
      expect(within(days).getByText(/^Legenda das cores:/)).toHaveTextContent('até R$ 100');
    }
    // P3: dia sem gasto tem um "–" (não só a cor) — no celular é tudo o que a célula mostra.
    const noSpend = within(grid)
      .getAllByRole('button')
      .find((b) => /, sem gasto/.test(b.getAttribute('aria-label') ?? ''));
    if (noSpend) expect(noSpend).toHaveTextContent('–');
    // Escala "menos ↔ mais" (as faixas em reais vão para o leitor de tela e o `title` das
    // amostras) e a frase do dia que mais pesou.
    expect(plain(days.textContent)).toMatch(/menos.*mais/);
    expect(within(days).getByText(/^Legenda das cores:/)).toHaveTextContent('mais de R$ 1 mil');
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
    showHighlights(HOUSEHOLD_ID);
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
    // A variação da média (ou o "Em N dias") depende do mês anterior da API falsa; o detalhe
    // fica nos testes da P4, abaixo, com `previousAverage` explícito.
    expect(text).toMatch(/Média por diaR\$ 333,30(Em \d+ dias?|[−+]?[\d,]+%vs |[\d,]+ vezes)/);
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
    showHighlights(HOUSEHOLD_ID);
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

// ─── P4 (2026-11-25): variação da média por dia e régua com a parte do casal ────────────────

const withPreviousAverage =
  (changeRatio: number, averageDailyExpenseCents = 27_581) =>
  (d: DailyBreakdownDto): DailyBreakdownDto => ({
    ...d,
    previousAverage: { month: prev, averageDailyExpenseCents, changeRatio },
  });

/** A linha "Média por dia" dos Destaques. */
async function averageRow(block: HTMLElement): Promise<HTMLElement> {
  const label = await within(block).findByText('Média por dia');
  const row = label.closest('li');
  if (!row) throw new Error('linha da média');
  return row;
}

const daysText = () => {
  const n = Number(today().slice(8));
  return `${String(n)} ${n === 1 ? 'dia' : 'dias'}`;
};

describe('Destaques: variação da média por dia (P4)', () => {
  it('com histórico: "−4,8% vs <mês>" positivo (gastar menos é bom) e a média do mês inteiro', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meSolo;
    withDaily(withPreviousAverage(-0.048));
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    const row = await averageRow(block);
    const tone = within(row).getByText('−4,8%', { exact: false });
    expect(tone).toHaveAttribute('data-tone', 'positive');
    expect(tone).toHaveClass('text-positive');
    expect(tone.querySelector('svg')).not.toBeNull();
    expect(tone).toHaveAttribute('aria-hidden', 'true');
    expect(within(row).getByText(`vs ${formatMonthAxis(prev)}`)).toBeInTheDocument();
    expect(plain(row.textContent)).toContain(`· em ${daysText()}`);
    expect(plain(row.textContent)).toContain(
      `${cap(formatMonthName(prev))} inteiro: R$ 275,81 por dia`,
    );
    // Leitor de tela: a frase inteira no lugar de "−4,8% vs out/26".
    expect(
      within(row).getByText(
        `4,8% a menos que a média de ${formatMonthName(prev)}, R$ 275,81 por dia (favorável)`,
        { normalizer: plain },
      ),
    ).toHaveClass('sr-only');
  });

  it('média subindo: "+12,0%" negativo e "(desfavorável)"', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meSolo;
    withDaily(withPreviousAverage(0.12, 20_000));
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    const row = await averageRow(block);
    expect(within(row).getByText('+12,0%', { exact: false })).toHaveAttribute(
      'data-tone',
      'negative',
    );
    expect(
      within(row).getByText(
        `12,0% a mais que a média de ${formatMonthName(prev)}, R$ 200,00 por dia (desfavorável)`,
        { normalizer: plain },
      ),
    ).toBeInTheDocument();
  });

  it('de +100% para cima (base pequena): "9,6 vezes a média de <mês>" no lugar do percentual', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meSolo;
    withDaily(withPreviousAverage(8.607, 645));
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    const row = await averageRow(block);
    const tone = row.querySelector('[data-tone]');
    expect(tone).toHaveTextContent('9,6 vezes');
    expect(tone).toHaveAttribute('data-tone', 'negative');
    expect(plain(row.textContent)).not.toContain('860');
    expect(within(row).getByText(`a média de ${formatMonthAxis(prev)}`)).toBeInTheDocument();
    expect(
      within(row).getByText(
        `9,6 vezes a média de ${formatMonthName(prev)}, R$ 6,45 por dia (desfavorável)`,
        { normalizer: plain },
      ),
    ).toHaveClass('sr-only');
  });

  it('1º mês (sem despesa no mês anterior): sem variação, como antes', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meSolo;
    onlyThisMonth();
    const h = renderApp('/');
    const block = await h.screen.findByRole('region', { name: 'Destaques' });
    const row = await averageRow(block);
    await waitFor(() => {
      expect(plain(row.textContent)).toContain(`Em ${daysText()} de ${formatMonthName(m)}.`);
    });
    expect(plain(row.textContent)).not.toContain('vs ');
    expect(plain(row.textContent)).not.toContain('inteiro:');
    expect(row.querySelector('[data-tone]')).toBeNull();
  });

  it('casal com histórico: a linha "Média por dia" entra com a variação', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meCouple;
    withDaily((d) =>
      d.context === 'household'
        ? withPreviousAverage(-0.2, 5_000)(d)
        : { ...d, previousAverage: null },
    );
    const h = renderApp('/?escopo=casal');
    const block = await h.screen.findByRole('region', { name: 'Destaques do casal' });
    const row = await averageRow(block);
    expect(within(row).getByText('−20,0%', { exact: false })).toHaveAttribute(
      'data-tone',
      'positive',
    );
    expect(within(row).getByText(`vs ${formatMonthAxis(prev)}`)).toBeInTheDocument();
    expect(plain(row.textContent)).toContain(
      `${cap(formatMonthName(prev))} inteiro: R$ 50,00 por dia`,
    );
    expect(
      within(row).getByText(
        `20,0% a menos que a média de ${formatMonthName(prev)}, R$ 50,00 por dia (favorável)`,
        { normalizer: plain },
      ),
    ).toBeInTheDocument();
  });

  it('casal no 1º mês: sem a linha "Média por dia" (como antes)', async () => {
    showHighlights(HOUSEHOLD_ID);
    desktop();
    session.user = meCouple;
    withDaily((d) => ({ ...d, previousAverage: null }));
    const h = renderApp('/?escopo=casal');
    const block = await h.screen.findByRole('region', { name: 'Destaques do casal' });
    await within(block).findByText('Maior despesa');
    expect(within(block).queryByText('Média por dia')).not.toBeInTheDocument();
    expect(block.querySelector('[data-tone]')).toBeNull();
  });
});

describe('Régua com a minha parte do casal (P4)', () => {
  it('no ritmo: usa o pace do consolidado e diz que conta a parte do casal', async () => {
    desktop();
    session.user = meCouple;
    const h = renderApp('/?consolidado=true');
    const ruler = await h.screen.findByTestId('month-ruler');
    expect(ruler).toHaveAttribute('data-basis', 'consolidated');
    expect(
      within(ruler).getByRole('heading', { name: 'O mês até aqui · com a sua parte do casal' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(plain(ruler.textContent)).toMatch(/No ritmo\. O mês está em [\d,]+% e o gasto/);
    });
    expect(ruler.querySelector('[data-pace="ok"]')).not.toBeNull();
    expect(plain(ruler.textContent)).toContain('contando a sua parte do casal');
  });

  it('na frente do calendário com a parte do casal: atenção em warning, nada vermelho', async () => {
    desktop();
    session.user = meCouple;
    const base = fake.transactions.find((t) => t.context === 'personal' && t.type === 'expense');
    if (!base) throw new Error('seed');
    fake.transactions.push({
      ...base,
      id: '0193a000-0000-7000-8000-9a0000000002',
      occurredOn: today(),
      description: 'Notebook',
      amountCents: 900_000,
      installment: null,
    });
    const h = renderApp('/?consolidado=true');
    const ruler = await h.screen.findByTestId('month-ruler');
    await waitFor(() => {
      expect(plain(ruler.textContent)).toContain('O gasto está na frente do calendário.');
    });
    expect(ruler).toHaveAttribute('data-basis', 'consolidated');
    expect(ruler.querySelector('[data-pace="ahead"] svg')).toHaveClass('text-warning');
    expect(ruler.querySelector('.text-negative')).toBeNull();
  });

  it('mês fechado sem receita: com a parte do casal o medidor só diz que não há o que comparar', async () => {
    desktop();
    session.user = meCouple;
    fake.transactions = fake.transactions.filter(
      (t) => !(t.type === 'income' && monthOf(t.occurredOn) === prev),
    );
    const h = renderApp(`/?mes=${prev}&consolidado=true`);
    const strip = await h.screen.findByLabelText('Resumo do mês com a sua parte do casal');
    await waitFor(() => {
      expect(plain(strip.textContent)).toContain('Sua parte do casal');
    });
    const ruler = h.screen.getByTestId('month-ruler');
    expect(plain(ruler.textContent)).toContain(
      `Sem receita lançada em ${formatMonthName(prev)}: não há o que comparar.`,
    );
    expect(ruler.querySelector('[data-enter="fill"]')).toBeNull();
  });
});
