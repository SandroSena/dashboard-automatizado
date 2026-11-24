import { usePrefersReducedMotion } from '@/hooks/use-media-query';

/**
 * Props de eixo/grade para Recharts: cores só por `var(--color-*)` e classes de token.
 * Grade só horizontal em `border`; eixos sem linha, rótulos em `--text-axis`.
 */
export const axisTick = { className: 'fill-text-subtle text-axis' } as const;

export const xAxisProps = {
  tick: axisTick,
  tickLine: false,
  axisLine: false,
  tickMargin: 8,
} as const;

export const yAxisProps = {
  tick: axisTick,
  tickLine: false,
  axisLine: false,
  width: 76,
} as const;

export const gridProps = {
  vertical: false,
  stroke: 'var(--color-border)',
} as const;

/** Cores semânticas para séries (receita/gasto/saldo e membros do casal). */
export const seriesColor = {
  income: 'var(--color-positive)',
  expense: 'var(--color-negative)',
  balance: 'var(--color-text)',
  memberA: 'var(--color-member-a)',
  memberB: 'var(--color-member-b)',
} as const;

/** Recharts anima em JS: desliga com `prefers-reduced-motion`. */
export function useChartAnimation(): boolean {
  return !usePrefersReducedMotion();
}
