# 0008 — Recharts como biblioteca de gráficos

**Status:** Aceito · 2026-11-24

## Contexto

Gráficos previstos: barras (categoria, por pessoa), linhas/áreas (evolução), fluxo de caixa,
orçamento x realizado, comparativos. Precisam respeitar tokens de tema (claro/escuro, destaque).

## Decisão

Recharts, encapsulado em `apps/web/src/components/charts/` (tooltip, eixos, estados vazio e
skeleton padronizados, cores via CSS variables). Fluxo de caixa usa barras divergentes ou o Sankey
do próprio Recharts. ECharts só entra com necessidade concreta (novo ADR).

## Consequências

- Componentes declarativos em React, fáceis de tematizar.
- Para volumes grandes de pontos a performance é menor que canvas — não é o nosso caso.
