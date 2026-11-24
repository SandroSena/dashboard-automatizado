# 0009 — Fastify + Zod + OpenAPI gerado

**Status:** Aceito · 2026-11-24

## Contexto

O contrato deve ter uma única fonte de verdade, usada pelo front, pela API e pelo MCP.

## Decisão

- Fastify 5 com `fastify-type-provider-zod`; schemas de request/response vêm de `@repo/shared`.
- `@fastify/swagger` gera o OpenAPI a partir desses schemas (`/api/docs` em dev).
- Erros no formato **RFC 9457/7807** (`application/problem+json`) com `type`, `title`,
  `status`, `detail` e `errors` de validação; erros de domínio mapeados num único error handler.

## Consequências

- Mudar um schema quebra o typecheck de todos os consumidores — intencional.
