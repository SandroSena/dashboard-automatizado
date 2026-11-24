import { options } from './options.mjs';
import { hex, contrast, deltaE } from './color.mjs';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function score(cols, surf) {
  const hx = cols.map(hex);
  let min = Infinity;
  for (const t of ['normal','deutan','protan']) for (let i=0;i<8;i++) for (let j=i+1;j<8;j++) {
    const w = t==='normal'?0.6:1; // normal precisa de mais folga
    min = Math.min(min, deltaE(hx[i],hx[j],t)*(t==='normal'?1/1.6:1));
  }
  let pen = 0;
  for (const x of hx) { const c = contrast(x, surf); if (c < 3) pen += (3 - c); }
  return min - pen;
}
const out = {};
for (const o of options) { out[o.slug] = {};
  for (const t of ['light','dark']) {
    const th = o.themes[t]; const surf = hex(th.surface);
    let best = th.chart.map(c=>[...c]); let bs = score(best, surf);
    const base = th.chart.map(c=>c[2]);
    for (let it=0; it<25000; it++) {
      const cand = best.map(c=>[...c]); const k = Math.floor(rnd()*8);
      const step = it<15000?1:0.4;
      cand[k][0] = Math.min(t==='light'?0.7:0.9, Math.max(t==='light'?0.28:0.55, cand[k][0] + (rnd()-0.5)*0.06*step));
      cand[k][1] = Math.min(0.24, Math.max(0.02, cand[k][1] + (rnd()-0.5)*0.04*step));
      cand[k][2] = Math.min(base[k]+18, Math.max(base[k]-18, cand[k][2] + (rnd()-0.5)*8*step));
      const s = score(cand, surf); if (s > bs) { bs = s; best = cand; }
    }
    best = best.map(([L,C,H])=>[+L.toFixed(3),+C.toFixed(3),Math.round(H)]);
    out[o.slug][t] = best;
    console.log(o.slug, t, bs.toFixed(4), JSON.stringify(best), best.map(c=>contrast(hex(c),surf).toFixed(1)).join(' '));
  }
}
import { writeFileSync } from 'node:fs'; writeFileSync('charts.json', JSON.stringify(out,null,1));
