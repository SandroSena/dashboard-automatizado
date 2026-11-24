# 0014 — Testes de integração com Postgres real

**Status:** Aceito · 2026-11-24

## Decisão

- Domínio e casos de uso: Vitest com repositórios em memória (rápidos).
- Rotas, repositórios, RLS e isolamento: Vitest contra o serviço `postgres-test` do Docker
  Compose (porta 5433, dados em tmpfs). Migrações aplicadas no setup; cada teste isolado
  (truncate ou transação revertida).
- Suíte de **isolamento** obrigatória para toda rota/tool nova que leia ou agregue dados.
- E2E dos fluxos principais com Playwright.

## Consequências

- `pnpm db:up` é pré-requisito para testes de integração; testes unitários rodam sem Docker.
