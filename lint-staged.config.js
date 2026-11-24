import path from 'node:path';

// Caminhos relativos: no Windows a linha de comando tem limite de tamanho, e commits grandes
// com caminhos absolutos estouram esse limite ("Linha de comando muito longa").
const rel = (files) => files.map((f) => JSON.stringify(path.relative(process.cwd(), f))).join(' ');

export default {
  '*.{ts,tsx,js,jsx}': (files) => [
    `eslint --fix --max-warnings=0 --no-warn-ignored ${rel(files)}`,
    `prettier --write ${rel(files)}`,
  ],
  '*.{json,md,yml,yaml,css}': (files) => `prettier --write ${rel(files)}`,
};
