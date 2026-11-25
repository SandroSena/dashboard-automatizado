/**
 * Empacota as Vercel Functions (ADR 0020/0023), um bundle por função em `dist/vercel/`:
 * - `src/vercel.ts` → `handler.mjs` (API: `api/index.mjs`);
 * - `src/vercel-cleanup.ts` → `cleanup.mjs` (limpeza agendada, privada: `api/cleanup.mjs`).
 *
 * - Código do monorepo (`src/**` e pacotes `@repo/*`, que exportam TypeScript) entra no bundle.
 * - Dependências de `node_modules` ficam **externas**: o rastreador de arquivos da Vercel (nft)
 *   segue os imports do bundle e copia só o necessário — inclusive o binário nativo do
 *   `@node-rs/argon2` instalado no build (linux-x64-gnu, Amazon Linux 2023).
 *
 * Uso: `pnpm --filter @repo/api build:vercel` (o `vercel-build` da raiz chama isto).
 */
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';

const apiDir = fileURLToPath(new URL('..', import.meta.url));
const outDir = fileURLToPath(new URL('../dist/vercel', import.meta.url));
export const outFile = fileURLToPath(new URL('../dist/vercel/handler.mjs', import.meta.url));
export const cleanupOutFile = fileURLToPath(new URL('../dist/vercel/cleanup.mjs', import.meta.url));

/** Import "nu" (pacote) que não é do monorepo → externo. */
const externalizeNodeModules: Plugin = {
  name: 'externalize-node-modules',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === 'entry-point') return undefined;
      if (/^[A-Za-z]:[\\/]/.test(args.path)) return undefined; // caminho absoluto no Windows
      if (args.path.startsWith('@repo/')) return undefined;
      return { path: args.path, external: true };
    });
  },
};

export async function bundleVercel(): Promise<string> {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  await build({
    absWorkingDir: apiDir,
    // Sem code splitting: cada função é autocontida (a Vercel rastreia cada uma separadamente).
    entryPoints: { handler: 'src/vercel.ts', cleanup: 'src/vercel-cleanup.ts' },
    outdir: outDir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    plugins: [externalizeNodeModules],
    legalComments: 'none',
    logLevel: 'warning',
  });
  return outFile;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (invokedDirectly) {
  bundleVercel().then(
    (file) => {
      console.log(`bundles das funções: ${file} e ${cleanupOutFile}`);
    },
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
