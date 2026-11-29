// Cores dos bancos (pedido do usuário em 28/11/2026): tons reconhecíveis das marcas, ajustados por
// tema para ≥ 3:1 contra bg/surface/raised/overlay e longe das cores que já têm significado.
// Uso: node cores-bancos.mjs  → imprime o melhor conjunto (OKLCH + hex) e as medidas.
import { hex, contrast, deltaE, oklchToLinear } from './color.mjs';

const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function hexToOklch(h) {
  const [r, g, b] = [0, 2, 4].map((i) => toLin(parseInt(h.slice(1 + i, 3 + i), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const H = (Math.atan2(B, A) * 180) / Math.PI;
  return [L, Math.hypot(A, B), H < 0 ? H + 360 : H];
}
const inGamut = (lch) => oklchToLinear(lch).every((v) => v >= -1e-4 && v <= 1 + 1e-4);

export const BRAND = { bradesco: '#cc092f', itau: '#ec7000', nubank: '#820ad1' };
// Tokens do tema (packages/tokens/src/tokens/primitives.ts).
const T = {
  light: {
    surfaces: [[0.972, 0.009, 85], [0.988, 0.006, 85], [0.995, 0.004, 85]],
    negative: [0.5, 0.17, 27], warning: [0.6, 0.13, 70], memberB: [0.58, 0.15, 48],
    lazer: [0.379, 0.142, 307], vinho: [0.452, 0.135, 7], framboesa: [0.509, 0.183, 349], amora: [0.373, 0.155, 343], lavanda: [0.599, 0.13, 305], ocre: [0.516, 0.17, 73],
    neutral: [0.47, 0.02, 262],
  },
  dark: {
    surfaces: [[0.17, 0.02, 262], [0.205, 0.022, 262], [0.245, 0.024, 262], [0.29, 0.026, 262]],
    negative: [0.73, 0.14, 25], warning: [0.8, 0.13, 80], memberB: [0.76, 0.13, 55],
    lazer: [0.586, 0.192, 309], vinho: [0.648, 0.207, 2], framboesa: [0.766, 0.146, 349], amora: [0.671, 0.13, 343], lavanda: [0.863, 0.097, 305], ocre: [0.729, 0.175, 57],
    neutral: [0.74, 0.015, 85],
  },
};
// Conflitos medidos na p. 2 do PDF + vizinhos de matiz na paleta de categorias.
const CONFLICTS = {
  bradesco: ['negative', 'vinho', 'framboesa'],
  itau: ['warning', 'memberB', 'negative', 'ocre'],
  nubank: ['lazer', 'amora', 'lavanda', 'framboesa'],
};
const VIS = ['normal', 'protan', 'deutan'];
// Mesmo limite do aviso "cores muito parecidas" do app (§17): 0,06 típica, 0,04 com daltonismo.
const MIN_CONFLICT = { normal: 0.06, protan: 0.04, deutan: 0.04 };
// A cor da Laura (membro B) só aparece no espaço do casal e o banco só existe no pessoal: nunca
// estão na mesma tela. Basta não serem idênticas.
const MIN_CONFLICT_BY = {
  memberB: { normal: 0.05, protan: 0.03, deutan: 0.03 },
  // Vermelho de despesa: o conflito mais sério (cor com significado no painel inteiro). Folga extra.
  negative: { normal: 0.08, protan: 0.045, deutan: 0.045 },
};
const MIN_PAIR = { normal: 0.12, protan: 0.06, deutan: 0.06 };
const MIN_CONTRAST = 3.05;
// Janela de matiz em torno da marca: o Itaú não pode virar coral (abaixo de ~47°).
const HUE = { bradesco: [-12, 12], itau: [-3, 12], nubank: [-12, 12] };

export function candidates(bank, theme) {
  const t = T[theme];
  const brand = hexToOklch(BRAND[bank]);
  const bHex = BRAND[bank];
  const surf = t.surfaces.map(hex);
  const conf = CONFLICTS[bank].map((k) => [hex(t[k]), MIN_CONFLICT_BY[k] ?? MIN_CONFLICT]).concat([[hex(t.neutral), MIN_CONFLICT]]);
  const out = [];
  for (let L = 0.3; L <= 0.9; L += 0.005)
    for (let C = 0.06; C <= 0.3; C += 0.005)
      for (let dH = HUE[bank][0]; dH <= HUE[bank][1]; dH += 1) {
        const lch = [+L.toFixed(3), +C.toFixed(3), Math.round(brand[2] + dH + 360) % 360];
        if (!inGamut(lch)) continue;
        const h = hex(lch);
        if (surf.some((s) => contrast(h, s) < MIN_CONTRAST)) continue;
        if (conf.some(([c, min]) => VIS.some((v) => deltaE(h, c, v) < min[v]))) continue;
        out.push({ lch, h, d: deltaE(h, bHex) + 0.002 * Math.abs(dH) });
      }
  return out.sort((a, b) => a.d - b.d).slice(0, 400);
}

export function solve(theme) {
  const [B, I, N] = ['bradesco', 'itau', 'nubank'].map((b) => candidates(b, theme));
  let best = null;
  const ok = (x, y) => VIS.every((v) => deltaE(x.h, y.h, v) >= MIN_PAIR[v]);
  for (const b of B.slice(0, 150))
    for (const i of I.slice(0, 150)) {
      if (!ok(b, i)) continue;
      for (const n of N.slice(0, 150)) {
        const s = b.d + i.d + n.d;
        if (best && s >= best.s) break;
        if (ok(b, n) && ok(i, n)) { best = { s, bradesco: b, itau: i, nubank: n }; break; }
      }
    }
  return best;
}

if (process.argv[1] && process.argv[1].endsWith('cores-bancos.mjs')) {
  for (const theme of ['light', 'dark']) {
    const r = solve(theme);
    console.log(theme, r ? '' : 'SEM SOLUÇÃO');
    if (!r) continue;
    const t = T[theme];
    for (const k of ['bradesco', 'itau', 'nubank']) {
      const c = r[k];
      const minC = Math.min(...t.surfaces.map((s) => contrast(c.h, hex(s))));
      const conf = CONFLICTS[k].map((n) => `${n} ${VIS.map((v) => deltaE(c.h, hex(t[n]), v).toFixed(3)).join('/')}`).join(' | ');
      console.log(`  ${k}: oklch(${(c.lch[0] * 100).toFixed(1)}% ${c.lch[1].toFixed(3)} ${c.lch[2]}) ${c.h} · marca ΔE ${deltaE(c.h, BRAND[k]).toFixed(3)} · contraste mín ${minC.toFixed(2)} · ${conf}`);
    }
    const ks = ['bradesco', 'itau', 'nubank'];
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++)
      console.log(`  ${ks[a]}×${ks[b]} ${VIS.map((v) => deltaE(r[ks[a]].h, r[ks[b]].h, v).toFixed(3)).join('/')}`);
  }
  console.log('marca (OKLCH):', Object.fromEntries(Object.entries(BRAND).map(([k, h]) => [k, hexToOklch(h).map((x) => +x.toFixed(3))])));
}
