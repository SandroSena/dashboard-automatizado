import type { Theme } from './semantic.js';

/** Famílias (instalar no app: @fontsource-variable/fraunces e @fontsource-variable/inter). */
export const fontFamilies = {
  display: "'Fraunces Variable', Fraunces, Georgia, 'Times New Roman', serif",
  sans: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  mono: "ui-monospace, 'Cascadia Code', 'SF Mono', Consolas, monospace",
} as const;

export interface TypeStyle {
  /** tamanho/altura de linha em px no mobile (base) e a partir de `breakpoints.desktop` */
  mobile: readonly [size: number, lineHeight: number];
  desktop: readonly [size: number, lineHeight: number];
  weight: number;
  tracking?: string;
  family: keyof typeof fontFamilies;
}

/**
 * Escala tipográfica (Spectrum: passos maiores para títulos; corpo +~15% no mobile).
 * Gera `--text-<nome>`, `--text-<nome>--line-height`, `--text-<nome>--font-weight` e
 * `--text-<nome>--letter-spacing` (formato do Tailwind v4).
 */
export const typeScale = {
  /** Manchete da página: "Boa tarde, Sandro" — Fraunces opsz 144 */
  display: {
    mobile: [32, 36],
    desktop: [46, 48],
    weight: 400,
    tracking: '-0.02em',
    family: 'display',
  },
  /** Título de página: "Espaço do casal" */
  title: {
    mobile: [28, 34],
    desktop: [34, 40],
    weight: 400,
    tracking: '-0.015em',
    family: 'display',
  },
  /** Título de bloco (SectionHeader): "Para onde foi o dinheiro" — Fraunces opsz 36 */
  section: {
    mobile: [18, 24],
    desktop: [21, 26],
    weight: 600,
    tracking: '-0.01em',
    family: 'display',
  },
  /** Frase-resposta abaixo da manchete */
  lead: { mobile: [16, 24], desktop: [18, 26], weight: 400, family: 'sans' },
  /** Valor de KPI — sempre tabular */
  kpi: { mobile: [32, 36], desktop: [42, 48], weight: 600, tracking: '-0.025em', family: 'sans' },
  /** KPI secundário (casal, mobile) */
  'kpi-sm': {
    mobile: [26, 32],
    desktop: [30, 36],
    weight: 600,
    tracking: '-0.02em',
    family: 'sans',
  },
  body: { mobile: [16, 24], desktop: [14, 20], weight: 400, family: 'sans' },
  'body-sm': { mobile: [14, 20], desktop: [13, 18], weight: 400, family: 'sans' },
  label: { mobile: [13, 18], desktop: [12, 16], weight: 500, family: 'sans' },
  /** Sobretítulo em caixa alta: "SALDO DO MÊS", "NOVEMBRO DE 2026 · PESSOAL" */
  overline: { mobile: [11, 16], desktop: [11, 16], weight: 600, tracking: '0.1em', family: 'sans' },
  /** Rótulos de eixo e notas de gráfico */
  axis: { mobile: [11, 14], desktop: [11, 14], weight: 400, family: 'sans' },
} as const satisfies Record<string, TypeStyle>;

export const breakpoints = { tablet: 640, desktop: 1024, wide: 1440 } as const;

/** Espaço — base 8 com meio-passo de 4 (nomes à la Atlassian: 100 = 8px). */
export const space = {
  '0': 0,
  '025': 2,
  '050': 4,
  '100': 8,
  '150': 12,
  '200': 16,
  '300': 24,
  '400': 32,
  '500': 40,
  '600': 48,
  '800': 64,
  '1000': 80,
} as const;

/** Raios: blocos retos (editorial), controles 4px, overlays 6px, folha mobile 12px. */
export const radius = {
  none: 0,
  sm: 2,
  control: 4,
  overlay: 6,
  sheet: 12,
  full: 9999,
} as const;

/** Tamanhos de alvo/controle (WCAG 2.5.8: mínimo 24×24; toque confortável 40). */
export const sizes = {
  'target-min': 24,
  'control-sm': 32,
  'control-md': 36,
  'control-lg': 40,
  'focus-ring-width': 2,
  'focus-ring-offset': 2,
  'rule-width': 2,
  'hairline-width': 1,
  'icon-sm': 16,
  'icon-md': 18,
  'icon-lg': 20,
  /** Larguras de overlay (desktop; no mobile limitar a 100vw − 32px). */
  'overlay-search': 420,
  'overlay-menu': 360,
  /** Painel lateral (ex.: "Compra parcelada", Fase 6); no mobile vira folha inferior. */
  'overlay-panel': 560,
} as const;

/**
 * Elevação. Claro: blocos sem sombra (fios); sombra sutil só no overlay (Atlassian).
 * Escuro: elevação por tom (Carbon) — sem sombras; overlay ganha só borda.
 */
export const elevation = {
  'shadow-raised': { light: 'none', dark: 'none' },
  'shadow-overlay': {
    light: '0 10px 28px rgb(30 34 50 / 0.14), 0 2px 6px rgb(30 34 50 / 0.08)',
    dark: 'none',
  },
} as const satisfies Record<string, Record<Theme, string>>;

/** Motion (Lightning kinetics): curto e com propósito; zerado em prefers-reduced-motion. */
export const motion = {
  duration: {
    fast: 150, // hover, foco, abrir menu/tooltip
    medium: 200, // troca de número (fade), tooltip de gráfico
    slow: 250, // folha mobile, diálogo, reordenar widget
    pulse: 1200, // ciclo do pulso do Skeleton
  },
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    enter: 'cubic-bezier(0, 0, 0.2, 1)',
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
  },
} as const;

export const layout = {
  'max-width': 1440,
  'gutter-mobile': 16,
  'gutter-desktop': 48,
  'masthead-height': 64,
} as const;
