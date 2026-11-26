/**
 * Props de eixo/grade para Recharts: cores só por `var(--color-*)` e classes de token.
 * Grade só horizontal em `border`; eixos sem linha, rótulos em `--text-axis`.
 *
 * `fill` explícito: o Recharts 3 grava `fill="#666"` (atributo/estilo) no tick, por cima da
 * classe — no escuro isso dava 3,34:1 (reprovado no AA). Com a variável, o rótulo segue o tema.
 */
export const AXIS_TEXT_FILL = 'var(--color-text-subtle)';
export const axisTick = { className: 'fill-text-subtle text-axis', fill: AXIS_TEXT_FILL } as const;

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
