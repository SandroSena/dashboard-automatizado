import type { BudgetVsActualDto, MonthlySummaryDto } from '@repo/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, meCouple, meSolo, session } from '@/test/api-mocks';
import { CAT, fake, showHighlights, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { addMonths, formatMonthAxis } from '@/lib/format';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';
import {
  budgetSentence,
  consolidatedHeroFigure,
  consolidatedHeroLede,
  heroFigure,
  heroLede,
} from './lib/headline';

const summary = (o: Partial<MonthlySummaryDto>): MonthlySummaryDto => ({
  context: 'personal',
  householdId: null,
  month: '2026-11',
  period: { from: '2026-11-01', to: '2026-11-24' },
  isPartialMonth: true,
  monthStatus: 'current',
  incomeCents: 1_248_000,
  expenseCents: 891_347,
  balanceCents: 356_653,
  savingsRate: 0.2858,
  count: 30,
  incomeCount: 2,
  expenseCount: 28,
  previous: {
    month: '2026-10',
    period: { from: '2026-10-01', to: '2026-10-24' },
    incomeCents: 0,
    expenseCents: 0,
    balanceCents: 0,
    savingsRate: null,
    count: 0,
    incomeCount: 0,
    expenseCount: 0,
    hasTransactions: false,
  },
  pace: { spentShare: 0.7142, monthShare: 0.8, elapsedDays: 24, daysInMonth: 30, status: 'ok' },
  change: {
    incomeCents: 0,
    expenseCents: 0,
    balanceCents: 0,
    incomeRatio: null,
    expenseRatio: null,
  },
  ...o,
});

const budgets = (statuses: ('ok' | 'warning' | 'over')[]): BudgetVsActualDto => ({
  context: 'personal',
  householdId: null,
  month: '2026-11',
  period: { from: '2026-11-01', to: '2026-11-24' },
  isPartialMonth: true,
  monthStatus: 'current',
  totals: { budgetCents: 0, spentCents: 0 },
  items: statuses.map((status, i) => ({
    budgetId: `0193a000-0000-7000-8000-00000000000${String(i)}`,
    category: {
      id: `0193a000-0000-7000-8000-0000000000c${String(i)}`,
      name: ['Restaurantes', 'Mercado', 'Lazer'][i] ?? 'X',
      kind: 'expense',
      systemKey: null,
      colorIndex: 1,
      customColor: null,
    },
    budgetCents: 100,
    spentCents: 100,
    remainingCents: 0,
    ratio: 1,
    status,
  })),
});

const lead = (node: ReturnType<typeof heroLede>) => {
  render(<p>{node}</p>);
  return plain(screen.getByRole('paragraph').textContent);
};

describe('topo do painel: número principal e frase de apoio (Fase 2 premium)', () => {
  it('o saldo vai para o número; a frase diz o que entrou e saiu + orçamento', () => {
    expect(heroFigure(summary({}))).toEqual({
      label: 'Sobram até agora',
      cents: 356_653,
      negative: false,
    });
    expect(lead(heroLede(summary({}), budgets(['over', 'over'])))).toBe(
      'Entrou R$ 12.480,00 e saiu R$ 8.913,47 até agora em novembro. 2 categorias passaram do orçamento.',
    );
  });

  it('mês fechado: "Sobraram em outubro"', () => {
    const closed = summary({ month: '2026-10', isPartialMonth: false, monthStatus: 'past' });
    expect(heroFigure(closed).label).toBe('Sobraram em outubro');
    expect(lead(heroLede(closed, undefined))).toBe(
      'Entrou R$ 12.480,00 e saiu R$ 8.913,47 em outubro.',
    );
  });

  it('gastou mais do que recebeu: saldo negativo, sem "Sobram"', () => {
    const neg = summary({
      incomeCents: 100,
      expenseCents: 300,
      balanceCents: -200,
      savingsRate: -2,
    });
    expect(heroFigure(neg)).toEqual({ label: 'Saldo até agora', cents: -200, negative: true });
    expect(lead(heroLede(neg, undefined))).toBe(
      'Entrou R$ 1,00 e saiu R$ 3,00 até agora em novembro.',
    );
  });

  it('sem receita no mês em andamento', () => {
    expect(
      lead(
        heroLede(
          summary({ incomeCents: 0, expenseCents: 4590, balanceCents: -4590, savingsRate: null }),
          undefined,
        ),
      ),
    ).toBe('Saiu R$ 45,90 até agora em novembro, sem receita lançada.');
  });

  it('mês vazio', () => {
    expect(
      heroLede(
        summary({ incomeCents: 0, expenseCents: 0, balanceCents: 0, savingsRate: null }),
        undefined,
      ),
    ).toBe('Seu mês em números vai aparecer aqui.');
  });

  it('mês futuro: o número é o já lançado', () => {
    const future = summary({
      month: '2027-03',
      monthStatus: 'future',
      isPartialMonth: false,
      incomeCents: 0,
      expenseCents: 60_281,
      balanceCents: -60_281,
    });
    expect(heroFigure(future)).toEqual({
      label: 'Já lançado em março',
      cents: 60_281,
      negative: false,
    });
  });

  it('consolidado: número e frase acompanham os KPIs', () => {
    const c = {
      month: '2026-11',
      period: { from: '2026-11-01', to: '2026-11-24' },
      isPartialMonth: true,
      monthStatus: 'current' as const,
      incomeCents: 1_248_000,
      personalExpenseCents: 891_347,
      householdShareCents: 77_475,
      totalExpenseCents: 968_822,
      balanceCents: 279_178,
      households: [],
      items: [],
      pace: {
        spentShare: 968_822 / 1_248_000,
        monthShare: 0.8,
        elapsedDays: 24,
        daysInMonth: 30,
        status: 'ok' as const,
      },
    };
    expect(consolidatedHeroFigure(c)).toEqual({
      label: 'Sobram com a sua parte do casal',
      cents: 279_178,
      negative: false,
    });
    expect(lead(consolidatedHeroLede(c, budgets(['over', 'over'])))).toBe(
      'Entrou R$ 12.480,00 e saiu R$ 9.688,22 até agora em novembro: R$ 8.913,47 pessoais e R$ 774,75 da sua parte do casal. 2 categorias passaram do orçamento.',
    );
  });

  it('frases de orçamento (estourado > perto do limite)', () => {
    expect(budgetSentence(budgets(['over', 'over']))).toBe('2 categorias passaram do orçamento.');
    expect(budgetSentence(budgets(['warning']))).toBe('Restaurantes está perto do limite.');
    expect(budgetSentence(budgets(['warning', 'warning']))).toBe(
      '2 categorias estão perto do limite.',
    );
    expect(budgetSentence(budgets(['ok']))).toBe('');
  });
});

describe('Visão geral pessoal (dados reais)', () => {
  it('KPIs, manchete, categorias, maiores gastos e orçamento vêm da API', async () => {
    showHighlights(HOUSEHOLD_ID);
    session.user = meSolo;
    const h = renderApp('/');
    const kpis = await h.screen.findByLabelText('Resumo do mês');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('R$ 11.000,00');
    });
    expect(plain(kpis.textContent)).toContain(`vs ${formatMonthAxis(addMonths(thisMonth(), -1))}`);
    const hero = h.screen.getByRole('region', { name: /, Sandro$/ });
    // Saldo no número principal (o leitor de tela ouve o valor inteiro) e a frase de apoio.
    const figure = await within(hero).findByTestId('hero-figure');
    expect(plain(within(figure).getByText(/^R\$ [\d.,]+$/).textContent)).toMatch(/^R\$ [\d.,]+$/);
    expect(plain(hero.textContent)).toContain('Sobram até agora');
    await waitFor(() => {
      expect(plain(hero.textContent)).toMatch(
        /Entrou R\$ [\d.,]+ e saiu R\$ [\d.,]+ até agora em \S+\. Restaurantes passou do orçamento\./,
      );
    });
    // A categoria acima do orçamento é um link para os lançamentos dela no mês.
    expect(within(hero).getByRole('link', { name: 'Restaurantes' })).toHaveAttribute(
      'href',
      expect.stringContaining('/lancamentos?'),
    );
    const categories = h.screen.getByRole('figure', { name: 'Para onde foi o dinheiro' });
    expect(await within(categories).findByText('Moradia')).toBeVisible();
    const highlights = h.screen.getByRole('region', { name: 'Destaques' });
    expect(await within(highlights).findByText('Maior gasto')).toBeVisible();
    expect(plain(highlights.textContent)).toContain('Aluguel');
    const budget = h.screen.getByRole('region', { name: 'Orçamento x realizado' });
    expect(
      await within(budget).findByRole('progressbar', { name: 'Restaurantes' }),
    ).toHaveAttribute('aria-valuetext', expect.stringContaining('passou do orçamento'));
  });

  it('gráficos têm "ver tabela" com os números', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    const evolution = await h.screen.findByRole('figure', { name: 'Evolução mensal' });
    await h.user.click(await within(evolution).findByRole('button', { name: 'ver tabela' }));
    // Só os meses desde o primeiro lançamento (anterior + corrente): meses vazios não viram zero.
    expect(within(evolution).getAllByRole('row')).toHaveLength(3);
  });

  it('seletor de mês vai para a URL (?mes=)', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    await h.user.click(await h.screen.findByRole('combobox', { name: 'Mês' }));
    const prev = addMonths(thisMonth(), -1);
    await h.user.click(
      await h.screen.findByRole('option', {
        name: new RegExp(
          `${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(prev.slice(5)) - 1] ?? ''} de ${prev.slice(0, 4)}`,
        ),
      }),
    );
    await waitFor(() => {
      expect(currentHref(h.history)).toBe(`/?mes=${prev}`);
    });
  });

  it('consolidado (pessoal + 50% do casal) só aparece para quem tem casal', async () => {
    session.user = meSolo;
    const solo = renderApp('/');
    await solo.screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    expect(solo.screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('liga o consolidado: KPIs da API de consolidado e URL ?consolidado=true', async () => {
    session.user = meCouple;
    const h = renderApp('/');
    await h.user.click(await h.screen.findByRole('switch', { name: 'Com a minha parte do casal' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/?consolidado=true');
    });
    const strip = await h.screen.findByLabelText('Resumo do mês com a sua parte do casal');
    await waitFor(() => {
      expect(plain(strip.textContent)).toContain('Sua parte do casal');
    });
    expect(plain(strip.textContent)).toContain('Pessoais');
    // O número principal passa a ser o saldo com a parte do casal (da API de consolidado).
    expect(plain(h.screen.getByRole('region', { name: /, Sandro$/ }).textContent)).toContain(
      'Sobram com a sua parte do casal',
    );
  });

  it('erro num bloco mostra "Tentar de novo" e recupera', async () => {
    session.user = meSolo;
    fake.failures.set('/api/dashboard/daily', 500);
    const h = renderApp('/');
    const block = await h.screen.findByRole('figure', { name: 'Ritmo do mês' });
    const retry = await within(block).findByRole(
      'button',
      { name: 'Tentar de novo' },
      { timeout: 10_000 },
    );
    fake.failures.clear();
    await h.user.click(retry);
    expect(await within(block).findByTestId('month-pace-chart')).toBeInTheDocument();
  }, 30_000);
});

describe('Para onde foi o dinheiro: cores das categorias (Fase 5, opção 3)', () => {
  /** Um gasto deste mês em cada categoria de despesa pessoal (10 categorias). */
  const spendInEveryCategory = (biggest: readonly string[] = []) => {
    const base = fake.transactions.find((t) => t.context === 'personal' && t.type === 'expense');
    if (!base) throw new Error('seed');
    const expenseCats = fake.categories.filter(
      (c) => c.context === 'personal' && c.kind === 'expense',
    );
    expenseCats.forEach((c, i) => {
      fake.transactions.push({
        ...base,
        id: `0193a000-0000-7000-8000-9100000000${String(i).padStart(2, '0')}`,
        occurredOn: `${thisMonth()}-01`,
        description: `Gasto ${c.name}`,
        // As de `biggest` ficam entre as 6 maiores (o resto vira "Mais N categorias").
        amountCents: 10_000 + i * 100 + (biggest.includes(c.name) ? 100_000 : 0),
        category: {
          id: c.id,
          name: c.name,
          kind: c.kind,
          systemKey: c.systemKey,
          colorIndex: c.colorIndex,
          customColor: c.customColor,
        },
      });
    });
  };

  const markOfRow = (figure: HTMLElement, name: string) =>
    within(figure).getByText(name).closest('li')?.querySelector('[data-mark]');

  it('categoria sem cor (null) aparece neutra; cores 9–16 e cor livre nos gráficos', async () => {
    session.user = meSolo;
    // Cor livre ("Personalizada") numa categoria: vem como `customColor` da API.
    const viagem = fake.categories.find((c) => c.id === CAT.travel);
    if (!viagem) throw new Error('seed');
    Object.assign(viagem, { colorIndex: null, customColor: '#7a5af8' });
    spendInEveryCategory(['Outros', 'Contas da casa', 'Moradia', 'Pets', 'Presentes', 'Viagem']);
    const h = renderApp('/');
    const figure = await h.screen.findByRole('figure', { name: 'Para onde foi o dinheiro' });
    await within(figure).findByText('Contas da casa');
    // Mesma regra em qualquer largura (aqui, o celular): 6 maiores + "Mais N categorias".
    expect(within(figure).getByText(/^Mais \d+ categorias$/)).toBeInTheDocument();
    expect(markOfRow(figure, 'Outros')).toHaveAttribute('data-mark', 'other');
    expect(markOfRow(figure, 'Contas da casa')).toHaveAttribute('data-mark', 'chart-8');
    expect(markOfRow(figure, 'Moradia')).toHaveAttribute('data-mark', 'chart-1');
    expect(markOfRow(figure, 'Pets')).toHaveAttribute('data-mark', 'chart-10');
    expect(markOfRow(figure, 'Presentes')).toHaveAttribute('data-mark', 'chart-16');
    expect(markOfRow(figure, 'Presentes')).toHaveClass('bg-chart-16');
    // Cor livre: classe que lê `--category-color`, com o valor dos dois temas (light-dark).
    const custom = markOfRow(figure, 'Viagem');
    expect(custom).toHaveAttribute('data-mark', 'custom');
    expect(custom).toHaveClass('bg-(--category-color)');
    expect((custom as HTMLElement).style.getPropertyValue('--category-color')).toMatch(
      /^light-dark\(oklch\(.+\), oklch\(.+\)\)$/,
    );
  });

  it('no tamanho Pequeno, o resto vira "Mais N categorias" (não "Outras")', async () => {
    // A largura Pequena só aparece no computador (no celular o bloco ocupa a linha toda).
    setMedia('(min-width: 64rem)', true);
    setMedia('(min-width: 40rem)', true);
    session.user = meSolo;
    spendInEveryCategory();
    // Painel padrão: no computador o bloco fica Pequeno, ao lado da Evolução.
    const h = renderApp('/');
    const figure = await h.screen.findByRole('figure', { name: 'Para onde foi o dinheiro' });
    const group = await within(figure).findByText(/^Mais \d+ categorias$/);
    const shown = fake.categories.filter((c) => c.context === 'personal' && c.kind === 'expense');
    // 6 maiores + o resto agrupado.
    expect(group).toHaveTextContent(`Mais ${String(shown.length - 6)} categorias`);
    expect(within(figure).queryByText('Outras')).not.toBeInTheDocument();
    expect(group.closest('li')?.querySelector('[data-mark]')).toHaveAttribute('data-mark', 'other');
  });
});
