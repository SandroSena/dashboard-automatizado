/* eslint-disable -- script de design fora do build (como docs/design/opcoes/tools) */
// Gera docs/manual/capturas/recortes/*.png a partir de tools/recortes.json: recorta a captura e
// pinta as tarjas (retângulo sólido na cor da tinta, com "oculto") na própria imagem. Assim o PDF
// nunca embute o original com token. Usa o Edge via Playwright (canvas), sem dependência nova.
// Uso (na raiz): node docs/manual/tools/recortes.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(path.join(root, 'apps/web/package.json'));
const { chromium } = require('@playwright/test');
const caps = path.join(here, '..', 'capturas');
const outDir = path.join(caps, 'recortes');
fs.mkdirSync(outDir, { recursive: true });
const spec = JSON.parse(fs.readFileSync(path.join(here, 'recortes.json'), 'utf8'));

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
for (const it of spec.itens) {
  const src =
    'data:image/png;base64,' + fs.readFileSync(path.join(caps, it.origem)).toString('base64');
  const dataUrl = await page.evaluate(
    async ({ src, recorte, tarjas }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const [x0, y0, x1, y1] = recorte;
      const c = document.createElement('canvas');
      c.width = x1 - x0;
      c.height = y1 - y0;
      const g = c.getContext('2d');
      g.drawImage(img, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      for (const [a, b, d, e] of tarjas) {
        g.fillStyle = '#191f2b'; // --color-text (tinta)
        g.fillRect(a - x0, b - y0, d - a, e - b);
        g.fillStyle = '#fdfbf7'; // --color-surface
        g.font = `600 ${Math.round((e - b) * 0.5)}px sans-serif`;
        g.textBaseline = 'middle';
        g.fillText('oculto', a - x0 + 16, (b + e) / 2 - y0);
      }
      return c.toDataURL('image/png');
    },
    { src, recorte: it.recorte, tarjas: it.tarjas ?? [] },
  );
  fs.writeFileSync(path.join(outDir, it.saida), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(
    `${it.saida}  ${it.recorte[2] - it.recorte[0]}x${it.recorte[3] - it.recorte[1]}${it.tarjas ? '  (tarjado)' : ''}`,
  );
}
await browser.close();
