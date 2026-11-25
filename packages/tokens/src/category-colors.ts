import {
  contrastRatio,
  deltaE,
  formatOklch,
  hexToOklch,
  resolveOklch,
  toHex,
  type Oklch,
  type VisionType,
} from './color.js';
import { categorical, primitives } from './tokens/primitives.js';
import type { Theme } from './tokens/semantic.js';

/**
 * Cores das categorias (Fase 5, opção C — design-system-v0 §16): 16 cores prontas + a opção
 * "Personalizada" (cor livre do seletor), ajustada por tema para continuar visível.
 */

/** Quantas cores prontas a paleta de categorias tem (`colorIndex` 1..16). */
export const CATEGORY_PALETTE_SIZE = 16;

/** Índice de uma cor pronta (1..16). */
export type CategoryPaletteIndex =
  1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;

/** Nome de cada cor pronta, na ordem (rótulo visível e do leitor de tela — nunca só a cor). */
export const categoryColorNames = [
  'Azul',
  'Ocre',
  'Verde',
  'Vinho',
  'Mostarda',
  'Roxo',
  'Cinza',
  'Marrom',
  'Framboesa',
  'Bronze',
  'Oliva',
  'Esmeralda',
  'Turquesa',
  'Anil',
  'Lavanda',
  'Amora',
] as const;

/** Rótulo da opção de cor livre (última do seletor). */
export const CUSTOM_CATEGORY_COLOR_LABEL = 'Personalizada';

/** Mínimo de contraste de uma cor de categoria contra qualquer superfície (WCAG 1.4.11). */
export const CATEGORY_MIN_CONTRAST = 3;

/**
 * Limiares do aviso "muito parecida" (ΔE OKLab). Ficam abaixo da pior dupla da própria paleta
 * (≈ 0,08 típica / ≈ 0,05 com daltonismo), então duas cores prontas nunca disparam o aviso.
 */
export const CATEGORY_SIMILAR_DELTA_E: Readonly<Record<VisionType, number>> = {
  normal: 0.06,
  deuteranopia: 0.04,
  protanopia: 0.04,
};

/** Croma abaixo do qual a cor parece cinza e se confunde com "Sem cor" (vazada). */
export const CATEGORY_GRAYISH_CHROMA = 0.035;

/** Quanto a luminosidade precisa mudar para avisarmos que o tom foi ajustado. */
const NOTICEABLE_LIGHTNESS_SHIFT = 0.04;

/** Superfícies onde uma cor de categoria aparece (página, cartão, elevado, janela/menu). */
const surfaces: Record<Theme, readonly Oklch[]> = {
  light: [primitives['paper-972'], primitives['paper-988'], primitives['paper-995']],
  dark: [
    primitives['ink-170'],
    primitives['ink-205'],
    primitives['ink-245'],
    primitives['ink-290'],
  ],
};

/** Menor contraste de uma cor contra as superfícies do tema. */
export function categoryMinContrast(color: Oklch, theme: Theme): number {
  return Math.min(...surfaces[theme].map((s) => contrastRatio(color, s)));
}

export interface DerivedCategoryColor {
  theme: Theme;
  /** Valor resolvido (dentro do sRGB) — use nos testes e na documentação. */
  color: Oklch;
  hex: string;
  /** `oklch(...)` pronto para CSS. */
  css: string;
  /** A luminosidade mudou de forma perceptível para garantir o contraste neste tema. */
  adjusted: boolean;
}

/**
 * Cor livre → cor de categoria de um tema. Função pura, mesma ideia do `deriveAccent`: mantém a
 * matiz (e o croma que couber no sRGB) e só mexe na luminosidade — escurece no claro, clareia no
 * escuro — até ficar ≥ 3:1 contra todas as superfícies do tema.
 */
export function deriveCategoryColor(input: string | Oklch, theme: Theme): DerivedCategoryColor {
  const start = resolveOklch(typeof input === 'string' ? hexToOklch(input) : input);
  const step = theme === 'light' ? -0.005 : 0.005;
  let candidate = start;
  for (let i = 0; i < 200 && categoryMinContrast(candidate, theme) < CATEGORY_MIN_CONTRAST; i++) {
    candidate = resolveOklch([candidate[0] + step, start[1], start[2]]);
  }
  if (categoryMinContrast(candidate, theme) < CATEGORY_MIN_CONTRAST) {
    throw new Error(`Não foi possível garantir contraste para a cor ${JSON.stringify(input)}`);
  }
  return {
    theme,
    color: candidate,
    hex: toHex(candidate),
    css: formatOklch(candidate),
    adjusted: Math.abs(candidate[0] - start[0]) > NOTICEABLE_LIGHTNESS_SHIFT,
  };
}

/** Referência à cor de uma categoria: uma cor pronta (1..16) ou uma cor livre (hex). */
export type CategoryColorRef = { index: CategoryPaletteIndex } | { custom: string };

/** Valor OKLCH de uma cor de categoria num tema (cor pronta ou livre já ajustada). */
export function resolveCategoryColor(ref: CategoryColorRef, theme: Theme): Oklch {
  if ('index' in ref) {
    const c = categorical[theme][ref.index - 1];
    if (!c) throw new Error(`Cor de categoria fora da paleta: ${String(ref.index)}`);
    return resolveOklch(c);
  }
  return deriveCategoryColor(ref.custom, theme).color;
}

/**
 * Valor CSS de uma cor livre que acompanha o tema sozinho: `light-dark(<claro>, <escuro>)`.
 * Funciona porque tokens.css declara `color-scheme` em cada tema (inclusive no automático).
 * Uso: `style={{ '--category-color': customCategoryColorCss(hex) }}` + `bg-(--category-color)`.
 */
export function customCategoryColorCss(hex: string): string {
  return `light-dark(${deriveCategoryColor(hex, 'light').css}, ${deriveCategoryColor(hex, 'dark').css})`;
}

export type CategoryColorWarning =
  /** O tom foi ajustado para continuar visível neste tema. */
  | { kind: 'adjusted'; theme: Theme }
  /** Quase cinza: se confunde com "Sem cor". */
  | { kind: 'grayish' }
  /** Muito parecida com a cor de outra categoria (a mais próxima). */
  | { kind: 'similar'; name: string; vision: VisionType };

const visions: readonly VisionType[] = ['normal', 'deuteranopia', 'protanopia'];

/**
 * Avisos para a cor livre escolhida (não bloqueiam salvar). `others` = as outras categorias do
 * mesmo tipo (despesa/receita) e contexto, com a cor que têm hoje.
 */
export function categoryColorWarnings(
  hex: string,
  others: readonly { name: string; ref: CategoryColorRef }[],
): CategoryColorWarning[] {
  const warnings: CategoryColorWarning[] = [];
  const derived = {
    light: deriveCategoryColor(hex, 'light'),
    dark: deriveCategoryColor(hex, 'dark'),
  };
  for (const theme of ['light', 'dark'] as const) {
    if (derived[theme].adjusted) warnings.push({ kind: 'adjusted', theme });
  }
  if (derived.light.color[1] < CATEGORY_GRAYISH_CHROMA) warnings.push({ kind: 'grayish' });

  let closest: { name: string; vision: VisionType; ratio: number } | null = null;
  for (const other of others) {
    for (const theme of ['light', 'dark'] as const) {
      const color = resolveCategoryColor(other.ref, theme);
      for (const vision of visions) {
        // razão < 1 = abaixo do limiar daquela visão; guarda o pior caso
        const ratio =
          deltaE(derived[theme].color, color, vision) / CATEGORY_SIMILAR_DELTA_E[vision];
        if (ratio < 1 && (!closest || ratio < closest.ratio)) {
          closest = { name: other.name, vision, ratio };
        }
      }
    }
  }
  if (closest) warnings.push({ kind: 'similar', name: closest.name, vision: closest.vision });
  return warnings;
}

/**
 * Sugestão de copy (pt-BR) para cada aviso — o front pode usar como está.
 * Ex.: "Muito parecida com Moradia: nos gráficos as duas podem se confundir."
 */
export function categoryColorWarningText(w: CategoryColorWarning): string {
  switch (w.kind) {
    case 'adjusted':
      return w.theme === 'light'
        ? 'Escurecemos um pouco o tom para ele aparecer bem no tema claro.'
        : 'Clareamos um pouco o tom para ele aparecer bem no tema escuro.';
    case 'grayish':
      return 'Essa cor é quase cinza e pode ser confundida com “Sem cor”.';
    case 'similar':
      return w.vision === 'normal'
        ? `Muito parecida com ${w.name}: nos gráficos as duas podem se confundir.`
        : `Para quem tem daltonismo, fica muito parecida com ${w.name}.`;
  }
}
