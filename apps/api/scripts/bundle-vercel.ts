/**
 * Empacota a API para a Vercel Function (ADR 0020): `src/vercel.ts` → `dist/vercel/handler.mjs`.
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
export const outFile = fileURLToPath(new URL('../dist/vercel/handler.mjs', import.meta.url));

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
  rmSync(fileURLToPath(new URL('../dist/vercel', import.meta.url)), {
    recursive: true,
    force: true,
  });
  mkdirSync(fileURLToPath(new URL('../dist/vercel', import.meta.url)), { recursive: true });
  await build({
    absWorkingDir: apiDir,
    entryPoints: ['src/vercel.ts'],
    outfile: outFile,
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
      console.log(`bundle da função: ${file}`);
    },
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
