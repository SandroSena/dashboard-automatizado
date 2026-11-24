import type { PrimitiveName } from './primitives.js';

export type Theme = 'light' | 'dark';

/**
 * Tokens semânticos de cor (nomenclatura inspirada em Atlassian: propriedade + papel).
 * Cada um aponta para um primitivo por tema. Componentes usam SÓ estes.
 *
 * Elevação (Carbon no escuro): bg (0) → surface (1) → surface-raised (2) → surface-overlay (3).
 * `surface-sunken` agrupa conteúdo no claro; no escuro, evitar áreas mais escuras que o fundo.
 */
export const semanticColors = {
  bg: { light: 'paper-972', dark: 'ink-170' },
  surface: { light: 'paper-988', dark: 'ink-205' },
  'surface-raised': { light: 'paper-995', dark: 'ink-245' },
  'surface-overlay': { light: 'paper-995', dark: 'ink-290' },
  'surface-sunken': { light: 'paper-945', dark: 'ink-145' },
  text: { light: 'ink-240', dark: 'paper-940' },
  'text-subtle': { light: 'ink-470', dark: 'paper-740' },
  border: { light: 'paper-860', dark: 'ink-360' },
  /** Contorno de campos de formulário e controles (WCAG 1.4.11: ≥ 3:1 contra o entorno). */
  'border-input': { light: 'paper-580', dark: 'ink-580' },
  rule: { light: 'ink-240', dark: 'paper-740' },
  accent: { light: 'blue-440', dark: 'blue-760' },
  'accent-contrast': { light: 'paper-990', dark: 'ink-180' },
  positive: { light: 'green-470', dark: 'green-760' },
  negative: { light: 'red-500', dark: 'red-730' },
  warning: { light: 'amber-600', dark: 'amber-800' },
  focus: { light: 'blue-440', dark: 'blue-820' },
  'member-a': { light: 'teal-500', dark: 'teal-740' },
  'member-b': { light: 'orange-580', dark: 'orange-760' },
  /** Texto sobre a cor do membro (iniciais do avatar, rótulo dentro de barra). */
  /** Categoria sem cor própria (9ª em diante ou repetida no mesmo gráfico): desenhada VAZADA. */
  'chart-other': { light: 'ink-470', dark: 'paper-740' },
  'on-member': { light: 'paper-1000', dark: 'ink-180' },
  /** Texto/ícone sobre `negative` (botão danger, selo de erro). */
  'on-negative': { light: 'paper-1000', dark: 'ink-180' },
} as const satisfies Record<string, Record<Theme, PrimitiveName>>;

export type SemanticColorName = keyof typeof semanticColors;

/**
 * Cores derivadas por `color-mix` (alpha, à la Atlassian) — acompanham o tema e o destaque
 * automaticamente, sem valores próprios.
 */
export const mixedColors = {
  'accent-hover': {
    light: 'color-mix(in oklch, var(--color-accent) 88%, black)',
    dark: 'color-mix(in oklch, var(--color-accent) 88%, white)',
  },
  'negative-hover': {
    light: 'color-mix(in oklch, var(--color-negative) 88%, black)',
    dark: 'color-mix(in oklch, var(--color-negative) 88%, white)',
  },
  'accent-subtle': {
    light: 'color-mix(in oklch, var(--color-accent) 14%, var(--color-surface))',
    // mistura com o overlay (nível 3): fica visível também dentro de menus e da busca
    dark: 'color-mix(in oklch, var(--color-accent) 30%, var(--color-surface-overlay))',
  },
  'interaction-hover': {
    light: 'color-mix(in oklch, var(--color-text) 6%, transparent)',
    dark: 'color-mix(in oklch, var(--color-text) 8%, transparent)',
  },
  'interaction-pressed': {
    light: 'color-mix(in oklch, var(--color-text) 12%, transparent)',
    dark: 'color-mix(in oklch, var(--color-text) 14%, transparent)',
  },
  scrim: {
    light: 'color-mix(in oklch, var(--color-text) 45%, transparent)',
    dark: 'color-mix(in oklch, var(--color-bg) 70%, transparent)',
  },
} as const satisfies Record<string, Record<Theme, string>>;
