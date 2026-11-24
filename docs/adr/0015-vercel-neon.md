# 0015 — Hospedagem: Vercel + Neon

**Status:** Aceito · 2026-11-24

## Contexto

Uso online (celular, esposa em outro aparelho). Preferência do usuário: Vercel.

## Decisão

- **Vercel**: front (build estático do Vite) e API Fastify como função Node.
- **Neon Postgres** via marketplace da Vercel: plano gratuito, backup com restauração a um ponto
  no tempo, _branching_ para previews. Conexão pela URL com pooler (modo transação).
- Dev local continua com Postgres no Docker (ADR 0014). `scripts/backup.sh` faz `pg_dump`
  local/remoto como cópia adicional.
- Primeiro deploy ao fim da Fase 2, para validar cookies, RLS e cold start cedo.

## Consequências

- Estado em memória não sobrevive entre invocações (rate limit no banco, MCP stateless).
- Plano Hobby da Vercel é para uso pessoal não comercial — adequado ao projeto.
