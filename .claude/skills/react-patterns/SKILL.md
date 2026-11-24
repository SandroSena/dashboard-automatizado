---
name: react-patterns
description: Padrões do front-end — estrutura por feature, TanStack Router/Query, Zustand, formulários com React Hook Form + Zod, estados de UI e testes. Use ao criar ou alterar qualquer código em apps/web.
---

# React patterns

## Estrutura

```
src/
  app/                 router, providers (QueryClient, Theme), layouts
  components/ui/       primitivos (shadcn adaptado) — sem regra de negócio
  components/charts/   wrappers Recharts tematizados
  features/<nome>/
    api/               queries/mutations (queryOptions + hooks)
    components/        componentes da feature
    routes/            rotas da feature
    <nome>.test.tsx
  lib/                 api-client, format (moeda/data/%), utils
  stores/              Zustand (só UI: tema, layout, preferências)
```

Uma feature não importa internals de outra; compartilhar via `components/` ou `lib/`.

## Estado

- **Servidor** → TanStack Query. Chaves hierárquicas com o contexto:
  `['transactions', { context, period, categoryId, q }]`. Use `queryOptions()` para reutilizar
  em loaders e hooks.
- **URL** → filtros (período, categoria, busca, contexto) via `validateSearch` com Zod.
- **UI** → Zustand (tema, accent, layout do grid, sidebar), persistido quando fizer sentido.
- Nunca copiar dados do servidor para Zustand.

## Mutações

- Atualização otimista: `onMutate` (cancelar queries, snapshot, aplicar), `onError` (rollback +
  toast), `onSettled` (invalidar `transactions`, `summary`, `household`).
- Erros da API chegam como problem+json → mapear `errors` para campos do formulário.

## Formulários

React Hook Form + `zodResolver` com o schema de `@repo/shared`. Valores monetários digitados em
pt-BR (`1.234,56`) são convertidos para centavos por um helper testado; nunca `parseFloat` direto.

## Componentes

Pequenos e compostos; props tipadas; sem `any`; acessíveis por padrão (label, foco, ARIA).
Cada componente de dados trata: `isPending` → skeleton, vazio, `isError` → erro com retry.

## Testes

- Vitest + Testing Library: consultar por _role_/label (como o usuário), não por classe.
- MSW para mockar a API em testes de componente.
- Playwright para fluxos: login, lançar transação, filtrar, alternar Pessoal/Casal, acertar contas.
