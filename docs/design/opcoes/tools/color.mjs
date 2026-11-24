// Matemática de cor sem dependências: OKLCH -> sRGB, contraste WCAG, simulação de daltonismo
// (Machado et al. 2009, severidade 1.0, em RGB linear) e ΔE em OKLab.

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function oklchToLinear([L, C, H]) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** Reduz o croma até caber no sRGB (mantém L e H). */
export function clampOklch([L, C, H]) {
  if (inGamut(oklchToLinear([L, C, H]))) return [L, C, H];
  let lo = 0;
  let hi = C;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear([L, mid, H]))) lo = mid;
    else hi = mid;
  }
  return [L, lo, H];
}

export function linearOf(lch) {
  return oklchToLinear(clampOklch(lch)).map((v) => Math.min(1, Math.max(0, v)));
}

export function hex(lch) {
  return (
    '#' +
    linearOf(lch)
      .map((v) =>
        Math.round(toGamma(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function hexToLinear(h) {
  const n = h.replace('#', '');
  return [0, 2, 4].map((i) => toLinear(parseInt(n.slice(i, i + 2), 16) / 255));
}

const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function contrast(hexA, hexB) {
  const a = lum(hexToLinear(hexA));
  const b = lum(hexToLinear(hexB));
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const CVD = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function simulate(hexColor, type) {
  const rgb = hexToLinear(hexColor);
  if (type === 'normal') return rgb;
  const M = CVD[type];
  return M.map((row) => Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])));
}

export function deltaE(hexA, hexB, type = 'normal') {
  const a = linearToOklab(simulate(hexA, type));
  const b = linearToOklab(simulate(hexB, type));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function minPairDelta(hexes, type) {
  let min = Infinity;
  let pair = '';
  for (let i = 0; i < hexes.length; i++)
    for (let j = i + 1; j < hexes.length; j++) {
      const d = deltaE(hexes[i], hexes[j], type);
      if (d < min) {
        min = d;
        pair = `${i + 1}-${j + 1}`;
      }
    }
  return { min, pair };
}

export const fmtLch = ([L, C, H]) => `oklch(${(L * 100).toFixed(0)}% ${C.toFixed(3)} ${H})`;

export function simHex(hexColor, type) {
  return (
    '#' +
    simulate(hexColor, type)
      .map((v) =>
        Math.round(toGamma(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
