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
  // bancos (pedido do usuário em 28/11/2026): tons reconhecíveis das marcas, ajustados por tema
  // para ≥ 3:1 nas superfícies e longe das cores com significado
  // (docs/design/opcoes/tools/cores-bancos.mjs; decisão no design-system-v0 §22)
  'bradesco-570': [0.57, 0.21, 22],
  'bradesco-590': [0.59, 0.205, 22],
  'itau-655': [0.655, 0.14, 50],
  'itau-670': [0.67, 0.175, 50],
  'nubank-490': [0.49, 0.25, 304],
  'nubank-595': [0.595, 0.255, 304],
} as const satisfies Record<string, Oklch>;

export type PrimitiveName = keyof typeof primitives;

/**
 * Paleta categórica (chart-1..16). A categoria mantém a cor em todos os gráficos (atribuição por
 * id estável, não por posição).
 *
 * - **1–8 (núcleo)**: as 8 cores originais (docs/design/opcoes/tools/optimize.mjs), as mais
 *   distantes entre si (ΔE ≥ 0,12 típica, ≥ 0,08 com deuteranopia/protanopia). Fase 5, opção C:
 *   ajuste fino só de luminosidade (claro: 5 e 7; escuro: 6 e 8) para ≥ 3:1 também no fundo da
 *   página e na janela/menu — a cor continua a mesma aos olhos.
 * - **9–16 (ampliação, Fase 5 opção C)**: buscadas mantendo as 8 fixas
 *   (docs/design/opcoes/tools/cores-categorias.mjs): ≥ 3:1 contra bg/surface/raised/overlay,
 *   mesma matiz nos dois temas, longe do cinza "Sem cor" e do verde/vermelho de dinheiro.
 *   Com 16 cores a distância mínima cai (ΔE ≥ 0,08 típica, ≥ 0,05 com daltonismo): por isso a
 *   cor nunca anda sozinha — o nome da categoria está sempre ao lado.
 */
export const categorical = {
  light: [
    [0.49, 0.096, 254],
    [0.516, 0.17, 73],
    [0.554, 0.159, 166],
    [0.452, 0.135, 7],
    [0.642, 0.171, 92],
    [0.379, 0.142, 307],
    [0.64, 0.03, 222],
    [0.331, 0.058, 61],
    [0.509, 0.183, 349],
    [0.42, 0.089, 86],
    [0.572, 0.099, 114],
    [0.627, 0.22, 153],
    [0.557, 0.12, 214],
    [0.603, 0.163, 269],
    [0.599, 0.13, 305],
    [0.373, 0.155, 343],
  ],
  dark: [
    [0.705, 0.13, 250],
    [0.729, 0.175, 57],
    [0.782, 0.226, 163],
    [0.648, 0.207, 2],
    [0.9, 0.215, 98],
    [0.586, 0.192, 309],
    [0.9, 0.038, 228],
    [0.568, 0.104, 77],
    [0.766, 0.146, 349],
    [0.78, 0.097, 86],
    [0.692, 0.09, 114],
    [0.848, 0.22, 153],
    [0.751, 0.107, 214],
    [0.786, 0.122, 269],
    [0.863, 0.097, 305],
    [0.671, 0.13, 343],
  ],
} as const satisfies Record<'light' | 'dark', readonly Oklch[]>;
