/* eslint-disable -- script de design fora do build (como docs/design/opcoes/tools) */
// Confere o layout de impressão dos HTML do manual (sem gerar PDF):
//  - .sheet.one-page cabe numa página (área útil da A4: 297 − 18 − 20 mm);
//  - nenhum bloco que não pode quebrar (figura, comando, caixa, passo .keep, linha de tabela)
//    é mais alto que uma página — senão o Edge corta ou deixa a página quase vazia;
//  - nada transborda na largura (pre, tabela, figura, caixa);
//  - contraste WCAG dos pares de texto e dos ícones das caixas (tema claro);
//  - conta as capturas pendentes por origem (app x usuário).
// Uso (na raiz): node docs/manual/tools/check.mjs [doc ...]   (padrão: os três documentos)
// Usa o Playwright já instalado em apps/web com o Edge do sistema (channel msedge).
// Saída resumida; com --verbose lista também os pares de contraste aprovados.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(path.join(root, 'apps/web/package.json'));
const { chromium } = require('@playwright/test');

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const docs = args.filter((a) => !a.startsWith('--'));
const names = docs.length
  ? docs
  : ['guia-de-instalacao', 'manual-do-usuario', 'documentacao-tecnica'];
const MM = 96 / 25.4;
const usable = (297 - 18 - 20) * MM;

const browser = await chromium.launch({ channel: 'msedge' });
let fail = 0;
for (const name of names) {
  const file = pathToFileURL(path.join(here, '..', 'src', `${name}.html`)).href;
  const page = await browser.newPage({ viewport: { width: Math.round(174 * MM), height: 1200 } });
  await page.emulateMedia({ media: 'print' });
  await page.goto(file);
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(() => document.documentElement.dataset.caps === 'done', null, {
      timeout: 15000,
    })
    .catch(() => {});

  const report = await page.evaluate(
    ({ usable }) => {
      const out = [];
      const lum = (rgb) => {
        const [r, g, b] = rgb.map((v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      // Converte qualquer cor CSS (inclusive oklch/color-mix) para sRGB pintando num canvas.
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgbOf = (css) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const ratio = (a, b) => {
        const [x, y] = [lum(rgbOf(a)), lum(rgbOf(b))].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const bgOf = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const c = getComputedStyle(e).backgroundColor;
          if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
        }
        return 'rgb(255, 255, 255)'; // papel branco (na impressão o body não tem fundo)
      };
      const where = (el) => {
        const sec = el.closest('.sheet');
        const cap = el.querySelector?.('figcaption')?.textContent?.trim().slice(0, 50);
        return (sec?.id ?? '?') + (cap ? ` "${cap}"` : '');
      };

      document.querySelectorAll('.sheet.one-page').forEach((s) => {
        const h = s.getBoundingClientRect().height;
        out.push({
          folha: s.id,
          alturaPx: Math.round(h),
          limitePx: Math.round(usable),
          ok: h <= usable,
        });
      });
      document
        .querySelectorAll(
          '.sheet:not(.cover) :is(figure.fig, .cmd, .box, .keep, .step.keep, table.simple tr)',
        )
        .forEach((el) => {
          const h = el.getBoundingClientRect().height;
          if (h > usable) out.push({ altoDemais: where(el), alturaPx: Math.round(h), ok: false });
        });
      document
        .querySelectorAll('.sheet:not(.cover) :is(pre, table, figure, .box, .cmd, .step-body)')
        .forEach((el) => {
          if (el.scrollWidth > el.clientWidth + 1)
            out.push({
              transbordaLargura: where(el) + ' ' + (el.className || el.tagName),
              ok: false,
            });
        });

      const pend = {
        app: [],
        usuario: [],
        ilustradas: document.querySelectorAll('.shot.illustrated').length,
      };
      document.querySelectorAll('.shot.pending').forEach((s) => {
        pend[s.dataset.src === 'usuario' ? 'usuario' : 'app'].push(s.dataset.cap);
      });
      out.push({ pendentes: pend });

      const pairs = new Map();
      document.querySelectorAll('body *').forEach((el) => {
        if (el.closest('svg') && el.tagName !== 'text') return;
        if (el.closest('.cover-shot, .shot img')) return;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const fg = el.tagName === 'text' ? cs.fill : cs.color;
        let bg = bgOf(el);
        if (el.tagName === 'text') {
          // Texto SVG: fundo = forma anterior (rect/circle) que contém o texto, senão o da figura.
          const tb = el.getBBox();
          for (let sh = el.previousElementSibling; sh; sh = sh.previousElementSibling) {
            if (!['rect', 'circle'].includes(sh.tagName)) continue;
            const b = sh.getBBox();
            const inside =
              tb.x >= b.x - 1 &&
              tb.y >= b.y - 1 &&
              tb.x + tb.width <= b.x + b.width + 1 &&
              tb.y + tb.height <= b.y + b.height + 1;
            const fill = getComputedStyle(sh).fill;
            if (inside && fill !== 'none') {
              bg = fill;
              break;
            }
          }
        }
        const key = fg + ' / ' + bg;
        const size = parseFloat(cs.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
        const prev = pairs.get(key);
        if (!prev || (!large && prev.large))
          pairs.set(key, {
            ratio: ratio(fg, bg),
            large,
            sample: el.textContent.trim().slice(0, 40),
          });
      });
      document.querySelectorAll('.box > svg').forEach((el) => {
        const r = ratio(getComputedStyle(el).stroke, bgOf(el.parentElement));
        if (r < 3)
          out.push({
            grafico: 'ícone ' + el.parentElement.className,
            razao: r.toFixed(2),
            ok: false,
          });
      });
      for (const [k, v] of pairs)
        out.push({
          contraste: k,
          razao: v.ratio.toFixed(2),
          ok: v.ratio >= (v.large ? 3 : 4.5),
          exemplo: v.sample,
        });
      return out;
    },
    { usable },
  );
  await page.close();

  console.log(`\n== ${name}`);
  let docFail = 0;
  for (const r of report) {
    if (r.pendentes) {
      console.log(
        `   capturas pendentes: app ${r.pendentes.app.length}, usuário ${r.pendentes.usuario.length}; ilustrações no lugar de captura: ${r.pendentes.ilustradas}` +
          (verbose
            ? `\n     app: ${r.pendentes.app.join(', ')}\n     usuário: ${r.pendentes.usuario.join(', ')}`
            : ''),
      );
      continue;
    }
    if (r.ok === false) docFail++;
    if (r.ok === false || verbose || r.folha)
      console.log((r.ok === false ? 'FALHA ' : 'ok    ') + JSON.stringify(r));
  }
  const pairsN = report.filter((r) => r.contraste).length;
  console.log(
    `   ${pairsN} pares de contraste conferidos; ${docFail ? docFail + ' problema(s)' : 'tudo certo'}`,
  );
  fail += docFail;
}
await browser.close();
console.log(fail ? `\n${fail} problema(s) no total` : '\nTudo certo.');
process.exitCode = fail ? 1 : 0;
