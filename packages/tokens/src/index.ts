import type { CategoryPaletteIndex } from './category-colors.js';
import { formatOklch, toHex, type Oklch } from './color.js';
import { categorical, primitives } from './tokens/primitives.js';
import { semanticColors, type SemanticColorName, type Theme } from './tokens/semantic.js';

export * from './color.js';
export * from './accent.js';
export * from './category-colors.js';
export { generateTailwindThemeCss, generateTokensCss } from './css.js';
export { categorical, primitives, type PrimitiveName } from './tokens/primitives.js';
export {
  breakpoints,
  elevation,
  fontFamilies,
  layout,
  motion,
  radius,
  reducedMotionDurations,
  type MotionDuration,
  sizes,
  space,
  typeScale,
} from './tokens/scale.js';
export {
  mixedColors,
  semanticColors,
  sequentialMix,
  type SemanticColorName,
  type Theme,
} from './tokens/semantic.js';

export const themes: readonly Theme[] = ['light', 'dark'];

/** Valor OKLCH (resolvido no build) de um token semântico num tema. */
export function semanticColor(name: SemanticColorName, theme: Theme): Oklch {
  return primitives[semanticColors[name][theme]];
}

/** Referência CSS de um token semântico — use em estilos inline e em bibliotecas de gráfico. */
export const cssVar = (name: SemanticColorName | `chart-${CategoricalIndex}`): string =>
  `var(--color-${name})`;

/** Índice de uma cor categórica (`--color-chart-1..16`). */
export type CategoricalIndex = CategoryPaletteIndex;

/** `var(--color-chart-N)` para as 16 cores categóricas, na ordem. */
export const chartColorVars: readonly string[] = categorical.light.map(
  (_, i) => `var(--color-chart-${String(i + 1)})`,
);

/** Cores fixas dos membros do casal (ordem de entrada no casal: 1º = A, 2º = B). */
export const memberColorVar = (joinOrder: 1 | 2): string =>
  joinOrder === 1 ? 'var(--color-member-a)' : 'var(--color-member-b)';

/** Tabela plana (útil para Storybook/documentação): nome → { oklch, hex } por tema. */
export function colorTable(theme: Theme): Record<string, { oklch: string; hex: string }> {
  const out: Record<string, { oklch: string; hex: string }> = {};
  for (const name of Object.keys(semanticColors) as SemanticColorName[]) {
    const c = semanticColor(name, theme);
    out[`--color-${name}`] = { oklch: formatOklch(c), hex: toHex(c) };
  }
  categorical[theme].forEach((c, i) => {
    out[`--color-chart-${String(i + 1)}`] = { oklch: formatOklch(c), hex: toHex(c) };
  });
  return out;
}
