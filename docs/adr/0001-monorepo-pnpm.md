# 0001 — Monorepo com pnpm workspaces

**Status:** Aceito · 2026-11-24

## Contexto

Front, API, MCP e contratos compartilham tipos e schemas. Precisamos de um único lugar para o
contrato e de scripts padronizados.

## Decisão

pnpm workspaces com `apps/*` e `packages/*`. Pacotes internos (`@repo/*`) são consumidos como
**fonte TypeScript** (sem build intermediário). Scripts na raiz orquestram via `pnpm -r`.
Sem Turborepo por enquanto.

## Consequências

- Simples, sem ferramenta extra. Se o build/CI ficar lento, avaliar Turborepo (novo ADR).
- Builds de pacotes com scripts de instalação precisam ser liberados em `allowBuilds`
  (`pnpm-workspace.yaml`) — o pnpm bloqueia por padrão.
