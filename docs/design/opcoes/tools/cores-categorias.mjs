// Fase 5 — paleta ampliada de categorias (proposta, NÃO é token ainda).
// Mantém as 8 cores atuais (chart-1..8, para nenhuma categoria mudar de cor) e busca 8 novas
// (9..16) que maximizem a menor distância perceptual (ΔE OKLab) com visão típica, deuteranopia e
// protanopia (Machado 2009), com contraste ≥ 3:1 contra todas as superfícies dos dois temas.
// Mesma matiz nos dois temas; L e C próprios por tema.
// Uso: node cores-categorias.mjs  → grava cores-categorias.json e imprime o relatório.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hex, contrast, deltaE } from './color.mjs';

export const SURF = {
  light: { bg: [0.972, 0.009, 85], surface: [0.988, 0.006, 85], raised: [0.995, 0.004, 85] },
  dark: {
    bg: [0.17, 0.02, 262],
    surface: [0.205, 0.022, 262],
    raised: [0.245, 0.024, 262],
    overlay: [0.29, 0.026, 262],
  },
};
export const SEMANTIC = {
  light: [[0.5, 0.17, 27], [0.47, 0.11, 155]],
  dark: [[0.73, 0.14, 25], [0.76, 0.13, 155]],
};
export const OTHER = { light: [0.47, 0.02, 262], dark: [0.74, 0.015, 85] }; // chart-other (vazada)

export const BASE = {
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
};

/**
 * Ajuste fino das 8 atuais: algumas ficam abaixo de 3:1 no fundo da página (claro: 5 e 7) ou
 * na janela/menu (escuro: 4, 6 e 8). Move só a luminosidade, o mínimo para chegar a 3,05:1.
 */
export function fixContrast(c, theme) {
  let [L, C, H] = c;
  const dir = theme === 'light' ? -1 : 1;
  while (minContrast(hex([L, C, H]), theme) < 3.05) L = +(L + dir * 0.002).toFixed(3);
  return [L, C, H];
}
export const BASE_FIXED = {
  // Cinza (7): +0,01 de croma para não colar no verde (3) com protanopia ao escurecer.
  light: BASE.light.map((c, i) => fixContrast(i === 6 ? [c[0], 0.03, c[2]] : c, 'light')),
  dark: BASE.dark.map((c) => fixContrast(c, 'dark')),
};

const TYPES = ['normal', 'deutan', 'protan'];
const W = { normal: 1 / 1.6, deutan: 1, protan: 1 }; // visão típica precisa de mais folga
export function minContrast(h, theme) {
  return Math.min(...Object.values(SURF[theme]).map((s) => contrast(h, hex(s))));
}

/** Pontuação de uma paleta completa (16 cores por tema). */
function score(pal) {
  let min = Infinity;
  let pen = 0;
  for (const t of ['light', 'dark']) {
    const hx = pal[t].map(hex);
    for (let i = 0; i < hx.length; i++) {
      for (let j = Math.max(i + 1, 8); j < hx.length; j++) {
        if (i >= j) continue;
        for (const ty of TYPES) min = Math.min(min, deltaE(hx[i], hx[j], ty) * W[ty]);
      }
      const c = minContrast(hx[i], t);
      if (c < 3) pen += (3 - c) * 2;
    }
    // nova cor também precisa se afastar do cinza "sem cor" (vazado)
    const o = hex(OTHER[t]);
    for (let j = 8; j < hx.length; j++)
      for (const ty of TYPES) min = Math.min(min, deltaE(hx[j], o, ty) * W[ty] * 1.4);
    // e não imitar o vermelho de "despesa/estourou" nem o verde de "receita"
    for (let j = 8; j < hx.length; j++)
      for (const sem of SEMANTIC[t]) {
        const d = deltaE(hx[j], hex(sem), 'normal');
        if (d < 0.08) pen += (0.08 - d) * 4;
      }
  }
  return min - pen;
}

function build(params) {
  const pal = { light: BASE_FIXED.light.map((c) => [...c]), dark: BASE_FIXED.dark.map((c) => [...c]) };
  for (const p of params) {
    pal.light.push([p.Ll, p.Cl, p.H]);
    pal.dark.push([p.Ld, p.Cd, p.H]);
  }
  return pal;
}

let seed = Number(process.env.SEED ?? 11);
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function optimize(n = 8, iters = 60000) {
  let best = Array.from({ length: n }, (_, k) => ({
    H: (k * 360) / n + 20,
    Ll: 0.5,
    Cl: 0.12,
    Ld: 0.75,
    Cd: 0.12,
  }));
  let bs = score(build(best));
  for (let restart = 0; restart < 6; restart++) {
    let cur = restart === 0 ? best : best.map((p) => ({ ...p, H: (p.H + rnd() * 60 - 30 + 360) % 360 }));
    let cs = score(build(cur));
    for (let it = 0; it < iters / 6; it++) {
      const cand = cur.map((p) => ({ ...p }));
      const k = Math.floor(rnd() * n);
      const s = it < iters / 12 ? 1 : 0.35;
      const p = cand[k];
      p.H = (p.H + (rnd() - 0.5) * 30 * s + 360) % 360;
      p.Ll = clamp(p.Ll + (rnd() - 0.5) * 0.08 * s, 0.3, 0.68);
      p.Cl = clamp(p.Cl + (rnd() - 0.5) * 0.05 * s, 0.03, 0.22);
      p.Ld = clamp(p.Ld + (rnd() - 0.5) * 0.08 * s, 0.58, 0.92);
      p.Cd = clamp(p.Cd + (rnd() - 0.5) * 0.05 * s, 0.03, 0.22);
      // mesma "cor com nome" nos dois temas: escuro um pouco mais claro, croma parecido
      p.Ld = clamp(p.Ld, p.Ll + 0.12, p.Ll + 0.36);
      p.Cd = clamp(p.Cd, p.Cl * 0.75, p.Cl * 1.35);
      const sc = score(build(cand));
      if (sc > cs) {
        cs = sc;
        cur = cand;
      }
    }
    if (cs > bs) {
      bs = cs;
      best = cur;
    }
  }
  return { params: best, score: bs };
}

/** Relatório: contraste mínimo e vizinha mais próxima de cada cor (3 visões). */
export function report(pal) {
  const out = {};
  for (const t of ['light', 'dark']) {
    const hx = pal[t].map(hex);
    out[t] = hx.map((h, i) => {
      const near = {};
      for (const ty of TYPES) {
        let m = Infinity;
        let who = -1;
        hx.forEach((o, j) => {
          if (j === i) return;
          const d = deltaE(h, o, ty);
          if (d < m) {
            m = d;
            who = j + 1;
          }
        });
        near[ty] = { d: +m.toFixed(3), who };
      }
      return { i: i + 1, hex: h, contrast: +minContrast(h, t).toFixed(2), near };
    });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { params, score: sc } = optimize();
  const r = (x, d = 3) => +x.toFixed(d);
  const ps = params.map((p) => ({ H: Math.round(p.H), Ll: r(p.Ll), Cl: r(p.Cl), Ld: r(p.Ld), Cd: r(p.Cd) }));
  const pal = build(ps);
  const rep = report(pal);
  console.log('score', sc.toFixed(4));
  for (const t of ['light', 'dark'])
    for (const c of rep[t])
      console.log(t, c.i, c.hex, c.contrast, JSON.stringify(c.near));
  writeFileSync(
    fileURLToPath(new URL(process.env.OUT ?? './cores-categorias.json', import.meta.url)),
    JSON.stringify({ params: ps, palette: pal, report: rep }, null, 1),
  );
}
