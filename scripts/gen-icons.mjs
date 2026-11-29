// Gera os ícones do app (favicon + atalho no celular) em apps/web/public a partir dos SVGs da
// opção B aprovada ("F" papel sobre Azul-tinta, cor FIXA — não acompanha a cor de destaque).
// Decisão e contexto: docs/design/design-system-v0.md (seção "Marca: ícone do app") e
// icone-do-app.pdf (PDF de opções fora do repositório).
//
// Uso: pnpm --filter @repo/web icons     (ou: node scripts/gen-icons.mjs)
// Requer o Edge instalado (mesmo Playwright do e2e, `channel: 'msedge'`). Os arquivos gerados
// são commitados; só rode de novo se os SVGs fonte ou as cores de fundo dos tokens mudarem.
//
// Fontes (desenhadas pelo designer, não editar à mão os PNG/ICO gerados):
//   docs/design/opcoes/src/icone/opcao-b-favicon.svg  → favicon.svg + favicon.ico (16 e 32)
//   docs/design/opcoes/src/icone/opcao-b-apple.svg    → apple-touch-icon.png (180, fundo cheio)
//   docs/design/opcoes/src/icone/opcao-b-grande.svg   → icon-192.png, icon-512.png ("any")
//   docs/design/opcoes/src/icone/opcao-b-maskable.svg → icon-maskable-512.png ("maskable")
// As cores do manifest saem de --color-bg (claro) em packages/tokens/dist/tokens.css.
/* global document, HTMLImageElement -- usados nos callbacks que rodam dentro do Edge */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = `${root}docs/design/opcoes/src/icone/`;
const OUT = `${root}apps/web/public/`;
mkdirSync(OUT, { recursive: true });

/** Valor de `--color-bg` no bloco claro (:root) e no escuro ([data-theme='dark']). */
function backgrounds() {
  const css = readFileSync(`${root}packages/tokens/dist/tokens.css`, 'utf8');
  const light = /--color-bg:\s*([^;]+);/.exec(css)?.[1];
  const darkBlock = css.slice(css.indexOf("[data-theme='dark']"));
  const dark = /--color-bg:\s*([^;]+);/.exec(darkBlock)?.[1];
  if (!light || !dark) throw new Error('--color-bg não encontrado em tokens.css');
  return { light, dark };
}

const req = createRequire(`${root}apps/web/package.json`);
const { chromium } = req('@playwright/test');
const browser = await chromium.launch({ channel: 'msedge' });

/** Rasteriza um SVG no tamanho real com o Edge (mesmo caminho do navegador). */
async function raster(svgFile, size) {
  const svg = readFileSync(`${SRC}${svgFile}`);
  const ctx = await browser.newContext({
    deviceScaleFactor: 1,
    viewport: { width: 600, height: 600 },
  });
  const page = await ctx.newPage();
  const data = `data:image/svg+xml;base64,${svg.toString('base64')}`;
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><img id="i" src="${data}" width="${size}" height="${size}" style="display:block"></body></html>`,
  );
  await page.waitForFunction(() => {
    const img = document.getElementById('i');
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
  });
  const png = await page.locator('#i').screenshot({ omitBackground: true });
  await ctx.close();
  return png;
}

/** Converte uma cor CSS (ex.: oklch(...)) para #rrggbb pelo canvas do próprio Edge. */
async function cssToHex(color) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const hex = await page.evaluate((c) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('canvas 2d indisponível');
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    const [r = 0, gr = 0, b = 0] = g.getImageData(0, 0, 1, 1).data;
    return `#${[r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }, color);
  await ctx.close();
  return hex;
}

/** Monta um .ico com PNGs embutidos (formato aceito desde o Windows Vista e por todos os navegadores). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // tipo 1 = ícone
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0); // largura (0 = 256)
    e.writeUInt8(size >= 256 ? 0 : size, 1); // altura
    e.writeUInt8(0, 2); // sem paleta
    e.writeUInt8(0, 3); // reservado
    e.writeUInt16LE(1, 4); // planos
    e.writeUInt16LE(32, 6); // bits por pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

try {
  copyFileSync(`${SRC}opcao-b-favicon.svg`, `${OUT}favicon.svg`);
  const ico16 = await raster('opcao-b-favicon.svg', 16);
  const ico32 = await raster('opcao-b-favicon.svg', 32);
  writeFileSync(
    `${OUT}favicon.ico`,
    ico([
      { size: 16, png: ico16 },
      { size: 32, png: ico32 },
    ]),
  );
  writeFileSync(`${OUT}apple-touch-icon.png`, await raster('opcao-b-apple.svg', 180));
  writeFileSync(`${OUT}icon-192.png`, await raster('opcao-b-grande.svg', 192));
  writeFileSync(`${OUT}icon-512.png`, await raster('opcao-b-grande.svg', 512));
  writeFileSync(`${OUT}icon-maskable-512.png`, await raster('opcao-b-maskable.svg', 512));

  const bg = backgrounds();
  const paper = await cssToHex(bg.light);
  const manifest = {
    name: 'Finanças',
    short_name: 'Finanças',
    description: 'Finanças pessoais e do casal.',
    lang: 'pt-BR',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: paper,
    theme_color: paper,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  writeFileSync(`${OUT}manifest.webmanifest`, `${JSON.stringify(manifest, null, 2)}\n`);

  const night = await cssToHex(bg.dark);
  console.log(`Ícones gerados em apps/web/public/.`);
  console.log(`theme-color do index.html → claro ${paper} · escuro ${night}`);
} finally {
  await browser.close();
}
