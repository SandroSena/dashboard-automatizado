# 0012 — Categorias com `system_key`

**Status:** Aceito · 2026-11-24

## Contexto

Cada usuário e cada casal têm suas próprias categorias editáveis. O consolidado pessoal mistura
gastos pessoais com a minha parte do casal e precisa agrupar "Mercado" pessoal com "Mercado" do
casal.

## Decisão

Categorias do seed recebem `system_key` estável (`groceries`, `restaurants`, `transport`, …).
Renomear não altera a chave. O consolidado agrupa por `system_key`; categorias criadas pelo
usuário (sem chave) aparecem separadas, com o nome do contexto de origem.

## Consequências

- Usuário pode renomear livremente sem quebrar agregações.
- O MCP resolve categoria por nome, apelido ou `system_key`.
