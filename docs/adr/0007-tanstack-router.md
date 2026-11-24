# 0007 — TanStack Router

**Status:** Aceito · 2026-11-24

## Contexto

Filtros (período, categoria, busca, contexto Pessoal/Casal) devem ficar na URL para serem
recarregáveis e compartilháveis, com tipos seguros.

## Decisão

TanStack Router com rotas tipadas e `validateSearch` usando schemas Zod de `packages/shared`.
Loaders fazem _prefetch_ via TanStack Query (`ensureQueryData`).

## Consequências

- Search params tipados de ponta a ponta; menos estado duplicado no Zustand (Zustand fica só
  com preferências de UI: tema, layout, densidade).
- Curva de aprendizado um pouco maior que React Router.
