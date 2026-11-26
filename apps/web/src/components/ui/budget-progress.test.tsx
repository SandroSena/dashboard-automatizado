import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { plain } from '@/test/text';
import { BudgetProgress, budgetStatus } from './budget-progress';

const fill = (bar: HTMLElement) => bar.querySelector('[data-slot="budget-fill"]');

describe('budgetStatus', () => {
  it.each([
    [0, 'ok'],
    [0.799, 'ok'],
    [0.8, 'warning'],
    [1, 'warning'],
    [1.0001, 'over'],
    [1.303, 'over'],
  ] as const)('%s → %s', (ratio, expected) => {
    expect(budgetStatus(ratio)).toBe(expected);
  });
});

describe('BudgetProgress', () => {
  it('expõe progressbar com nome e aria-valuetext completo', () => {
    render(
      <BudgetProgress
        label="Restaurantes"
        spentCents={91_235}
        budgetCents={70_000}
        ratio={1.303}
        remainingCents={-21_235}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Restaurantes' });
    const text = plain(bar.getAttribute('aria-valuetext') ?? '');
    expect(text).toBe(
      'R$ 912,35 de R$ 700,00 (130,3%), R$ 212,35 acima do orçamento; passou do orçamento',
    );
    expect(bar).toHaveAttribute('aria-valuenow', '100');
    expect(fill(bar)).toHaveAttribute('data-tone', 'over');
    expect(fill(bar)).toHaveClass('bg-negative');
    expect(screen.getByText('130,3%', { exact: false })).toHaveTextContent('▲ 130,3%');
  });

  it('usa warning entre 80% e 100%', () => {
    render(
      <BudgetProgress
        label="Assinaturas"
        spentCents={28_960}
        budgetCents={30_000}
        ratio={0.965}
        remainingCents={1_040}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Assinaturas' });
    expect(fill(bar)).toHaveClass('bg-warning');
    expect(plain(bar.getAttribute('aria-valuetext') ?? '')).toContain(
      'restam R$ 10,40; perto do limite',
    );
    expect(bar).toHaveAttribute('aria-valuenow', '96.5');
  });

  it('usa o destaque abaixo de 80%', () => {
    render(
      <BudgetProgress
        label="Transporte"
        spentCents={78_490}
        budgetCents={110_000}
        ratio={0.714}
        remainingCents={31_510}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Transporte' });
    expect(fill(bar)).toHaveClass('bg-accent');
    expect(bar.getAttribute('aria-valuetext')).toContain('dentro do orçamento');
  });

  it('passou de 100%: a barra enche e a marca do limite fica em 1 ÷ razão (Fase 2 premium)', () => {
    render(
      <BudgetProgress
        label="Restaurantes"
        spentCents={91_235}
        budgetCents={70_000}
        ratio={1.25}
        remainingCents={-21_235}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Restaurantes' });
    expect(fill(bar)).toHaveStyle({ width: '100%' });
    expect(bar.querySelector('[data-slot="budget-limit"]')).toHaveStyle({ left: '80%' });
  });

  it('dentro do orçamento: sem marca de limite', () => {
    render(
      <BudgetProgress
        label="Mercado"
        spentCents={50_000}
        budgetCents={100_000}
        ratio={0.5}
        remainingCents={50_000}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Mercado' });
    expect(bar.querySelector('[data-slot="budget-limit"]')).toBeNull();
  });
});
