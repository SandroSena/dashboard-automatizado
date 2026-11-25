/**
 * Matemática de cor sem dependências (portada de docs/design/opcoes/tools/color.mjs).
 * OKLCH → sRGB (Björn Ottosson), contraste WCAG 2.x, simulação de daltonismo
 * (Machado et al. 2009, severidade 1.0, em RGB linear) e ΔE euclidiano em OKLab.
 *
 * Sem `culori`: precisamos de ~150 linhas determinísticas que rodam no build, nos testes e no
 * navegador (deriveAccent), sem peso extra no bundle.
 */

/** Cor em OKLCH: L em 0–1, C ≥ 0, H em graus. */
export type Oklch = readonly [l: number, c: number, h: number];
type Rgb = readonly [number, number, number];

const toGamma = (v: number): number =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function oklchToLinearUnclamped([l, c, h]: Oklch): Rgb {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lc = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mc = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sc = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
  ];
}

const inGamut = (rgb: Rgb): boolean => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/**
 * Normaliza uma cor para o que vai ao CSS: reduz o croma até caber em sRGB (mantém L e H) e
 * arredonda (L em 0,1%, C para baixo em 0,001, H inteiro). Tudo que é testado usa esta forma.
 */
export function resolveOklch([l, c, h]: Oklch): Oklch {
  let chroma = c;
  if (!inGamut(oklchToLinearUnclamped([l, c, h]))) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinearUnclamped([l, mid, h]))) lo = mid;
      else hi = mid;
    }
    chroma = lo;
  }
  const hue = ((Math.round(h) % 360) + 360) % 360;
  return [Math.round(l * 1000) / 1000, Math.floor(chroma * 1000) / 1000, hue];
}

/** RGB linear (0–1) de uma cor já resolvida. */
export function toLinearRgb(color: Oklch): Rgb {
  const [r, g, b] = oklchToLinearUnclamped(resolveOklch(color));
  return [clamp01(r), clamp01(g), clamp01(b)];
}

/** `oklch(44% 0.13 258)` — formato emitido no CSS. */
export function formatOklch(color: Oklch): string {
  const [l, c, h] = resolveOklch(color);
  return `oklch(${String(Math.round(l * 1000) / 10)}% ${String(c)} ${String(h)})`;
}

const hexByte = (v: number): string =>
  Math.round(clamp01(toGamma(v)) * 255)
    .toString(16)
    .padStart(2, '0');

/** Hex sRGB (#rrggbb) — para documentação e bibliotecas que não aceitam OKLCH. */
export function toHex(color: Oklch): string {
  const [r, g, b] = toLinearRgb(color);
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

const luminance = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Razão de contraste WCAG 2.x entre duas cores (1–21). */
export function contrastRatio(a: Oklch, b: Oklch): number {
  const la = luminance(toLinearRgb(a));
  const lb = luminance(toLinearRgb(b));
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type VisionType = 'normal' | 'deuteranopia' | 'protanopia';

type Matrix = readonly [Rgb, Rgb, Rgb];
const CVD: Record<Exclude<VisionType, 'normal'>, Matrix> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

function simulate(rgb: Rgb, vision: VisionType): Rgb {
  if (vision === 'normal') return rgb;
  const [m0, m1, m2] = CVD[vision];
  const row = (m: Rgb): number => clamp01(m[0] * rgb[0] + m[1] * rgb[1] + m[2] * rgb[2]);
  return [row(m0), row(m1), row(m2)];
}

function linearToOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/**
 * `#rrggbb` (ou `#rgb`) → OKLCH. Para a cor livre ("Personalizada") que vem do seletor nativo.
 * Lança erro se o texto não for um hex sRGB válido.
 */
export function hexToOklch(hex: string): Oklch {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) throw new Error(`Cor hex inválida: ${hex}`);
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const rgb: Rgb = [0, 2, 4].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255)) as [
    number,
    number,
    number,
  ];
  const [l, a, b] = linearToOklab(rgb);
  const c = Math.hypot(a, b);
  const hue = c < 1e-4 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return [l, c, hue];
}

/** Diferença perceptual (ΔE em OKLab) entre duas cores, opcionalmente sob daltonismo simulado. */
export function deltaE(a: Oklch, b: Oklch, vision: VisionType = 'normal'): number {
  const [l1, a1, b1] = linearToOklab(simulate(toLinearRgb(a), vision));
  const [l2, a2, b2] = linearToOklab(simulate(toLinearRgb(b), vision));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** Menor ΔE entre todos os pares de uma paleta. */
export function minPairDeltaE(colors: readonly Oklch[], vision: VisionType = 'normal'): number {
  let min = Infinity;
  colors.forEach((a, i) => {
    colors.slice(i + 1).forEach((b) => {
      min = Math.min(min, deltaE(a, b, vision));
    });
  });
  return min;
}
