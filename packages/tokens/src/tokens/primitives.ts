import type { Oklch } from '../color.js';

/**
 * Primitivos de cor (`--ref-*`) — valores brutos em OKLCH da direção "Tinta & Papel" v2.
 * NÃO usar em componentes: componentes usam só os semânticos (`semantic.ts`).
 *
 * Nome = família + L×1000 (ex.: `ink-245` = L 0,245). Duas famílias neutras dão o caráter:
 * `paper` (papel quente, matiz 85) e `ink` (tinta azul-noite, matiz 262).
 */
export const primitives = {
  // papel — neutros quentes
  'paper-1000': [1, 0, 85],
  'paper-995': [0.995, 0.004, 85],
  'paper-990': [0.99, 0.005, 85],
  'paper-988': [0.988, 0.006, 85],
  'paper-972': [0.972, 0.009, 85],
  'paper-945': [0.945, 0.012, 85],
  'paper-940': [0.94, 0.012, 85],
  'paper-860': [0.86, 0.012, 85],
  'paper-740': [0.74, 0.015, 85],
  'paper-580': [0.58, 0.015, 85],
  // tinta — neutros azul-noite
  'ink-145': [0.145, 0.018, 262],
  'ink-170': [0.17, 0.02, 262],
  'ink-180': [0.18, 0.02, 262],
  'ink-205': [0.205, 0.022, 262],
  'ink-240': [0.24, 0.025, 262],
  'ink-245': [0.245, 0.024, 262],
  'ink-290': [0.29, 0.026, 262],
  'ink-360': [0.36, 0.02, 262],
  'ink-470': [0.47, 0.02, 262],
  'ink-580': [0.58, 0.02, 262],
  // destaque padrão (azul-tinta) e foco
  'blue-440': [0.44, 0.13, 258],
  'blue-760': [0.76, 0.1, 255],
  'blue-820': [0.82, 0.11, 255],
  // semânticas de dinheiro e estado
  'green-470': [0.47, 0.11, 155],
  'green-760': [0.76, 0.13, 155],
  'red-500': [0.5, 0.17, 27],
  'red-730': [0.73, 0.14, 25],
  'amber-600': [0.6, 0.13, 70],
  'amber-800': [0.8, 0.13, 80],
  // membros do casal (fixos, não mudam com o destaque)
  'teal-500': [0.5, 0.1, 225],
  'teal-740': [0.74, 0.1, 225],
  'orange-580': [0.58, 0.15, 48],
  'orange-760': [0.76, 0.13, 55],
} as const satisfies Record<string, Oklch>;

export type PrimitiveName = keyof typeof primitives;

/**
 * Paleta categórica (chart-1..8), otimizada para ≥ 3:1 contra a superfície e máxima distância
 * perceptual também sob deuteranopia/protanopia (docs/design/opcoes/tools/optimize.mjs).
 * A categoria mantém a cor em todos os gráficos (atribuição por id estável, não por posição).
 */
export const categorical = {
  light: [
    [0.49, 0.096, 254],
    [0.516, 0.17, 73],
    [0.554, 0.159, 166],
    [0.452, 0.135, 7],
    [0.66, 0.171, 92],
    [0.379, 0.142, 307],
    [0.658, 0.02, 222],
    [0.331, 0.058, 61],
  ],
  dark: [
    [0.705, 0.13, 250],
    [0.729, 0.175, 57],
    [0.782, 0.226, 163],
    [0.648, 0.207, 2],
    [0.9, 0.215, 98],
    [0.55, 0.192, 309],
    [0.9, 0.038, 228],
    [0.55, 0.104, 77],
  ],
} as const satisfies Record<'light' | 'dark', readonly Oklch[]>;
