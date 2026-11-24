# 0003 — Drizzle ORM (em vez de Prisma)

**Status:** Aceito · 2026-11-24

## Contexto

Precisamos de CHECK constraints (`owner_id` XOR `household_id`), índices parciais, políticas RLS e
migrações revisáveis e reversíveis, rodando em ambiente serverless (Vercel).

## Decisão

Drizzle ORM + drizzle-kit. Migrações geradas em **SQL versionado**, revisadas antes de aplicar;
cada migração acompanha um script de _down_. Recursos que o drizzle-kit não gera (políticas RLS,
funções) entram como migração SQL manual.

## Consequências

- SQL próximo do Postgres, sem engine binária; bom para cold start serverless.
- Tipos inferidos do schema; repositórios na camada `infra` mapeiam linhas ↔ entidades.
- Menos "mágica" que Prisma: relações e agregações escritas explicitamente.
