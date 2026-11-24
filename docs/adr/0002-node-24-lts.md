# 0002 — Node 24 LTS (ajuste sobre o pedido de Node 22)

**Status:** Aceito · 2026-11-24

## Contexto

O pedido original citava Node 22 LTS. Em nov/2026 o Node 22 está em _maintenance_ e o Node 24 é
o _Active LTS_, já instalado na máquina de desenvolvimento e suportado pela Vercel.

## Decisão

Node 24 LTS (`engines.node >= 24`).

## Consequências

- Mais tempo de suporte; acesso a APIs mais novas (ex.: `fetch`, `node:test`, type stripping).
- Ao surgir o próximo LTS, reavaliar.
