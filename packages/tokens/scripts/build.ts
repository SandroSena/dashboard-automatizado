/**
 * Gera dist/tokens.css (CSS puro) e dist/tailwind-theme.css (Tailwind v4) a partir de src/tokens.
 * Rodar: pnpm --filter @repo/tokens build. O dist é versionado (ver docs/design/tokens.md) e o
 * teste de snapshot falha se ficar desatualizado.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateTailwindThemeCss, generateTokensCss } from '../src/css.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
mkdirSync(dist, { recursive: true });

const files = {
  'tokens.css': generateTokensCss(),
  'tailwind-theme.css': generateTailwindThemeCss(),
};
for (const [name, css] of Object.entries(files)) {
  writeFileSync(`${dist}${name}`, css);
  console.log(`dist/${name} (${String(css.length)} bytes)`);
}
