import { contrastRatio, formatOklch, resolveOklch, toHex, type Oklch } from './color.js';
import { primitives } from './tokens/primitives.js';
import type { Theme } from './tokens/semantic.js';

export interface AccentPreset {
  id: AccentPresetId;
  /** Nome exibido em Preferências (pt-BR). */
  label: string;
  /** Ponto de partida por tema; `deriveAccent` ajusta L se faltar contraste. */
  light: Oklch;
  dark: Oklch;
}

export type AccentPresetId = 'azul-tinta' | 'petroleo' | 'musgo' | 'ameixa' | 'vinho' | 'grafite';

const preset = (id: AccentPresetId, label: string, h: number, c: number): AccentPreset => ({
  id,
  label,
  light: [0.44, c, h],
  dark: [0.76, c * 0.8, h],
});

/** Presets do menu da conta (v2). O primeiro é o padrão. */
export const accentPresets: readonly AccentPreset[] = [
  {
    id: 'azul-tinta',
    label: 'Azul-tinta',
    light: primitives['blue-440'],
    dark: primitives['blue-760'],
  },
  {
    // "Petróleo profundo" (Fase 5, escolha 3-2): mesmo nome e matiz, mas separado do membro A
    // (teal 225) pela luminosidade — mais escuro no claro e mais claro no escuro — para que
    // botões e links não pareçam "a cor do Sandro" no casal. ΔE OKLab vs member-a ≥ 0,12
    // (também com daltonismo simulado), testado em accent.test.ts. No claro o sRGB limita o
    // croma a ~0,061 nessa luminosidade.
    id: 'petroleo',
    label: 'Petróleo',
    light: [0.36, 0.075, 205],
    dark: [0.86, 0.08, 205],
  },
  preset('musgo', 'Musgo', 140, 0.1),
  preset('ameixa', 'Ameixa', 315, 0.12),
  preset('vinho', 'Vinho', 355, 0.13),
  preset('grafite', 'Grafite', 262, 0.02),
];

export const defaultAccent: AccentPresetId = 'azul-tinta';

/** Superfícies e texto-sobre-destaque contra os quais o destaque é validado. */
const surfaces: Record<Theme, readonly Oklch[]> = {
  light: [primitives['paper-972'], primitives['paper-988'], primitives['paper-995']],
  dark: [
    primitives['ink-170'],
    primitives['ink-205'],
    primitives['ink-245'],
    primitives['ink-290'],
  ],
};
const onAccent: Record<Theme, Oklch> = {
  light: primitives['paper-990'],
  dark: primitives['ink-180'],
};

/** Mínimos garantidos (WCAG 2.2 AA). O destaque também serve como cor de link/texto. */
export const ACCENT_MIN_TEXT_CONTRAST = 4.5;
export const ACCENT_MIN_SURFACE_CONTRAST = 4.5;

export interface DerivedAccent {
  theme: Theme;
  /** Valores resolvidos (dentro do sRGB) — use estes nos testes e na documentação. */
  accent: Oklch;
  accentContrast: Oklch;
  /** Mapa pronto de variáveis CSS (`--color-accent`, `--color-accent-contrast`). */
  cssVars: Record<'--color-accent' | '--color-accent-contrast', string>;
  hex: { accent: string; accentContrast: string };
}

function passes(theme: Theme, accent: Oklch): boolean {
  if (contrastRatio(onAccent[theme], accent) < ACCENT_MIN_TEXT_CONTRAST) return false;
  return surfaces[theme].every((s) => contrastRatio(accent, s) >= ACCENT_MIN_SURFACE_CONTRAST);
}

/**
 * Deriva os tokens de destaque para um tema, a partir de um preset ou de uma matiz (0–360).
 * Função pura: ajusta só a luminosidade (escurece no claro, clareia no escuro) até garantir
 * texto-sobre-destaque ≥ 4.5:1 e destaque contra fundo/superfícies ≥ 4.5:1.
 */
export function deriveAccent(
  input: AccentPresetId | number | { hue: number; chroma?: number },
  theme: Theme,
): DerivedAccent {
  let start: Oklch;
  if (typeof input === 'string') {
    const found = accentPresets.find((p) => p.id === input);
    if (!found) throw new Error(`Preset de destaque desconhecido: ${input}`);
    start = found[theme];
  } else {
    const hue = typeof input === 'number' ? input : input.hue;
    const chroma = typeof input === 'number' ? 0.12 : (input.chroma ?? 0.12);
    start = theme === 'light' ? [0.44, chroma, hue] : [0.76, chroma * 0.8, hue];
  }

  const step = theme === 'light' ? -0.01 : 0.01;
  let candidate = resolveOklch(start);
  for (let i = 0; i < 60 && !passes(theme, candidate); i++) {
    candidate = resolveOklch([candidate[0] + step, start[1], start[2]]);
  }
  if (!passes(theme, candidate)) {
    throw new Error(`Não foi possível garantir contraste para o destaque ${JSON.stringify(input)}`);
  }

  const accentContrast = resolveOklch(onAccent[theme]);
  return {
    theme,
    accent: candidate,
    accentContrast,
    cssVars: {
      '--color-accent': formatOklch(candidate),
      '--color-accent-contrast': formatOklch(accentContrast),
    },
    hex: { accent: toHex(candidate), accentContrast: toHex(accentContrast) },
  };
}

/**
 * Folha de estilo para aplicar um destaque escolhido nos dois temas (inclui o modo automático).
 * Injete num `<style id="accent">` depois de tokens.css.
 */
export function accentStyleSheet(input: Parameters<typeof deriveAccent>[0]): string {
  const block = (theme: Theme): string =>
    Object.entries(deriveAccent(input, theme).cssVars)
      .map(([k, v]) => `${k}: ${v};`)
      .join(' ');
  return [
    `:root { ${block('light')} }`,
    `[data-theme='dark'] { ${block('dark')} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { ${block('dark')} } }`,
  ].join('\n');
}
