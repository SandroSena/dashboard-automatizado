// Confere, depois do build do web, se cada <script> inline de apps/web/dist/index.html está
// liberado por hash no Content-Security-Policy do vercel.json (ADR 0020). Roda no buildCommand
// da Vercel: se o script anti-flash (apps/web/src/app/theme-boot.ts) mudar e o hash não for
// atualizado, o deploy falha aqui em vez de quebrar o tema em produção.
//
// Uso: node scripts/check-csp.mjs            (falha com código 1 se faltar hash)
//      node scripts/check-csp.mjs --print    (só imprime os hashes esperados)
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(`${root}apps/web/dist/index.html`, 'utf8');
const vercel = JSON.parse(readFileSync(`${root}vercel.json`, 'utf8'));

const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
  (m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`,
);

if (process.argv.includes('--print')) {
  console.log(hashes.join('\n') || '(nenhum script inline)');
  process.exit(0);
}

const csp = vercel.headers
  .flatMap((h) => h.headers)
  .find((h) => h.key.toLowerCase() === 'content-security-policy')?.value;
if (!csp) {
  console.error('vercel.json sem Content-Security-Policy');
  process.exit(1);
}
const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
const missing = hashes.filter((h) => !scriptSrc.includes(h));
if (missing.length > 0) {
  console.error(
    `CSP desatualizada: adicione em script-src do vercel.json ${missing.join(' ')} ` +
      '(e remova hashes antigos).',
  );
  process.exit(1);
}
console.log(`CSP ok (${hashes.length} script(s) inline com hash)`);
