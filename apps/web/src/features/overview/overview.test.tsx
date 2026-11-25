import type { BudgetVsActualDto, MonthlySummaryDto } from '@repo/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meCouple, meSolo, session } from '@/test/api-mocks';
import { CAT, fake, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { addMonths, formatMonthAxis } from '@/lib/format';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';
import { budgetSentence, consolidatedLead, headlineLead } from './lib/headline';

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

const lead = (node: ReturnType<typeof headlineLead>) => {
  render(<p>{node}</p>);
  return plain(screen.getByRole('paragraph').textContent);
};

describe('frase-resposta da manchete', () => {
  it('sobram até agora + entrou e saiu + orçamento estourado', () => {
    expect(lead(headlineLead(summary({}), budgets(['over', 'ok'])))).toBe(
      'Sobram R$ 3.566,53 até agora: entrou R$ 12.480,00 e saiu R$ 8.913,47 em novembro. Restaurantes passou do orçamento.',
    );
  });

  it('mês fechado: "Sobraram … em outubro"', () => {
    expect(
      lead(
        headlineLead(
          summary({ month: '2026-10', isPartialMonth: false, monthStatus: 'past' }),
          undefined,
        ),
      ),
    ).toBe('Sobraram R$ 3.566,53 em outubro: entrou R$ 12.480,00 e saiu R$ 8.913,47.');
  });

  it('gastou mais do que recebeu', () => {
    expect(
      lead(
        headlineLead(
          summary({ incomeCents: 100, expenseCents: 300, balanceCents: -200, savingsRate: -2 }),
          undefined,
        ),
      ),
    ).toBe('Saiu R$ 2,00 a mais do que entrou até agora: entrou R$ 1,00 e saiu R$ 3,00.');
  });

  it('sem receita no mês em andamento', () => {
    expect(
      lead(
        headlineLead(
          summary({ incomeCents: 0, expenseCents: 4590, balanceCents: -4590, savingsRate: null }),
          undefined,
        ),
      ),
    ).toBe('Saiu R$ 45,90 até agora em novembro, sem receita lançada.');
  });

  it('mês vazio', () => {
    expect(
      headlineLead(
        summary({ incomeCents: 0, expenseCents: 0, balanceCents: 0, savingsRate: null }),
        undefined,
      ),
    ).toBe('Seu mês em números vai aparecer aqui.');
  });

  it('consolidado: a frase acompanha os KPIs (percentual sobre o recebido)', () => {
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
    expect(lead(consolidatedLead(c, budgets(['over'])))).toBe(
      'Com a sua parte do casal, sobraram R$ 2.791,78 — 22,4% do que você recebeu. Restaurantes passou do orçamento.',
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
    session.user = meSolo;
    const h = renderApp('/');
    const kpis = await h.screen.findByLabelText('Resumo do mês');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('R$ 11.000,00');
    });
    expect(plain(kpis.textContent)).toContain(`vs ${formatMonthAxis(addMonths(thisMonth(), -1))}`);
    const headline = h.screen.getByRole('heading', { level: 1, name: /, Sandro$/ }).parentElement;
    await waitFor(() => {
      expect(plain(headline?.textContent ?? '')).toMatch(
        /Sobram R\$ [\d.,]+ até agora: entrou R\$ [\d.,]+ e saiu R\$ [\d.,]+ em \S+\. Restaurantes passou do orçamento\./,
      );
    });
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
    expect(plain(strip.textContent)).toMatch(/pessoais \+ R\$ [\d.,]+ do casal/);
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
  const spendInEveryCategory = () => {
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
        amountCents: 10_000 + i * 100,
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
    spendInEveryCategory();
    const h = renderApp('/');
    const figure = await h.screen.findByRole('figure', { name: 'Para onde foi o dinheiro' });
    await within(figure).findByText('Contas da casa');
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
