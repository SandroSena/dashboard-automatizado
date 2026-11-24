# 0017 — Versões: TypeScript 6.0 e ESLint 10

**Status:** Aceito · 2026-11-24

## Contexto

- TypeScript 7 (compilador nativo) é o `latest`, mas `typescript-eslint@8.74` exige
  `typescript < 6.1`.
- O pedido citava ESLint 9, mas a linha 9 está marcada como **sem suporte** no npm.
  `eslint-plugin-jsx-a11y@6.10.2` ainda declara peer `eslint ≤ 9`.

## Decisão

- **TypeScript 6.0.x** em todo o monorepo até o typescript-eslint suportar o 7.
- **ESLint 10** (flat config). Verificado em 2026-11-24 que as regras do jsx-a11y disparam
  corretamente; o aviso de peer é silenciado em `pnpm-workspace.yaml` (`peerDependencyRules`).

## Consequências

- Reavaliar quando typescript-eslint publicar suporte ao TS 7 e jsx-a11y ao ESLint 10.
- No TS 6, `types` não inclui `@types/*` automaticamente: cada tsconfig declara os seus.
