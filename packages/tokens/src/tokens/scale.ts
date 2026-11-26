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
  /**
   * Tamanho fluido (redesenho premium, Fase 2): `clamp()` com unidades de contêiner (`cqi`) no
   * lugar do tamanho fixo; `mobile`/`desktop` acima ficam como referência (mínimo de cada faixa).
   * A altura de linha é uma proporção (sem unidade), igual nas duas faixas.
   */
  fluid?: { mobile: string; desktop: string; lineHeight: string };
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
  /**
   * Número principal do topo do painel (saldo do mês — redesenho premium, Fase 2): grande e
   * responsivo, relativo à largura do contêiner `hero` (`cqi`); "R$" e centavos vão menores
   * (0,3em/0,4em) em `text-subtle`. Sempre tabular.
   */
  hero: {
    mobile: [56, 48],
    desktop: [64, 56],
    weight: 620,
    tracking: '-0.05em',
    family: 'sans',
    fluid: {
      mobile: 'clamp(3rem, 19cqi, 4.5rem)',
      desktop: 'clamp(4rem, 8.6cqi, 8.25rem)',
      lineHeight: '0.86',
    },
  },
  /**
   * Marca "Finanças" enorme nas telas de entrada (Entrar, Criar conta, Autorizar, Convite —
   * redesenho premium, Fase 3, protótipo `.masthead-big`): Fraunces itálica, relativa à largura
   * da coluna da marca (`@container`).
   */
  masthead: {
    mobile: [72, 62],
    desktop: [128, 110],
    weight: 600,
    tracking: '-0.045em',
    family: 'display',
    fluid: {
      mobile: 'clamp(4rem, 26cqi, 6.5rem)',
      desktop: 'clamp(5.25rem, 13cqi, 12.25rem)',
      lineHeight: '0.86',
    },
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
  /** Valor da faixa de KPIs abaixo do topo (Gasto, Recebido, Taxa, Média por dia — Fase 2). */
  stat: {
    mobile: [22, 28],
    desktop: [30, 34],
    weight: 600,
    tracking: '-0.035em',
    family: 'sans',
  },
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
  'alert-bar': 3, // fio do aviso de erro (FormAlert tom error): mais pesado que a régua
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

/**
 * Motion (ADR 0026, critério Emil Kowalski): rápido onde o sistema responde, um pouco mais
 * lento só onde explica algo. Entrar/sair e resposta ao toque usam `out`; movimento na tela
 * (thumb do switch, reordenar bloco) usa `in-out`; folha e painel usam `drawer`; cor/fundo e
 * toast usam `gentle` (`ease`). **Nenhum ease-in na UI.** A saída é sempre mais curta que a
 * entrada (quem fecha já decidiu).
 */
export const motion = {
  duration: {
    press: 160, // :active scale (utilitário `press`)
    hover: 150, // cor, fundo, borda, opacidade
    popover: 180, // menu, select, popover, tooltip (entrar)
    'popover-exit': 130, // menu, select, popover, tooltip (sair)
    move: 200, // movimento na tela: thumb do switch, reordenar bloco
    indicator: 240, // indicador deslizante (aba ativa, Pessoal/Casal, pílula do segmentado)
    swap: 220, // troca/crossfade de conteúdo (troca de mês: o novo entra)
    'swap-exit': 120, // troca de mês: o mês que sai
    entrance: 480, // entrada do painel no 1º carregamento da sessão (cada contêiner)
    'entrance-figure': 640, // entrada do número principal (desfoque 6px → 0)
    'entrance-fill': 700, // barra do medidor do mês crescendo (scaleX)
    reveal: 900, // marca "Finanças" revelada por clip-path (telas de entrada, vistas raramente)
    dialog: 260, // diálogo central e véu (entrar)
    'dialog-exit': 130, // diálogo central e véu (sair)
    sheet: 420, // folha mobile e painel lateral (entrar)
    'sheet-exit': 260, // folha mobile e painel lateral (sair)
    toast: 400, // toast (entrar, à la Sonner)
    'toast-exit': 200, // toast (sair)
    pulse: 1200, // ciclo do pulso do Skeleton
    highlight: 1400, // linha nova acendendo em "Lançamentos recentes" (só cor)
  },
  easing: {
    out: 'cubic-bezier(0.23, 1, 0.32, 1)',
    'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
    drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
    gentle: 'ease',
  },
  /** Escala de partida/pressão (nunca de 0: nada surge do nada). */
  scale: {
    press: 0.97, // botões, abas, segmentados
    'press-strong': 0.95, // alvos pequenos (células do calendário)
    popover: 0.97, // menu, select, popover, tooltip
    dialog: 0.96, // diálogo central
  },
  /**
   * `prefers-reduced-motion: reduce` = menos movimento, não zero: os overlays só aparecem em
   * fade (sem translate/scale — globals.css), nenhuma duração passa de `fadeMax` e o pulso do
   * Skeleton para (`--animate-skeleton: none` na variante `reduced-motion` do globals.css).
   */
  reduced: { fadeMax: 200 },
} as const;

export type MotionDuration = keyof typeof motion.duration;

/**
 * Durações que encurtam com "menos movimento" (nome → ms): as que passam do fade, menos o pulso
 * e o realce de linha nova (só mudam cor, não deslocam nada).
 */
export function reducedMotionDurations(): [name: MotionDuration, ms: number][] {
  return (Object.entries(motion.duration) as [MotionDuration, number][])
    .filter(([name, ms]) => name !== 'pulse' && name !== 'highlight' && ms > motion.reduced.fadeMax)
    .map(([name]) => [name, motion.reduced.fadeMax]);
}

export const layout = {
  'max-width': 1440,
  'gutter-mobile': 16,
  'gutter-desktop': 48,
  'masthead-height': 64,
} as const;
