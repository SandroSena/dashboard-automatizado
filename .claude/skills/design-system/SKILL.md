---
name: design-system
description: Tokens, temas, componentes e regras visuais do dashboard. Use ao criar/alterar qualquer estilo, componente de UI, tema claro/escuro, cor de destaque ou ao revisar uma tela.
---

# Design system

Fonte da verdade: `docs/design/design-system-v0.md` (decisões + referência de origem) e
`packages/tokens` (valores). Esta skill resume as **regras de uso**; os valores vivem nos tokens.

## Camadas de tokens (nomenclatura inspirada em Atlassian)

1. **Primitivos** (`--ref-*`): escalas brutas de cor (OKLCH), espaço, raio, fonte. Não usar em
   componentes.
2. **Semânticos** (`--color-*`, `--space-*`, `--radius-*`, `--elevation-*`, `--motion-*`):
   `--color-bg`, `--color-surface`, `--color-surface-raised`, `--color-text`,
   `--color-text-subtle`, `--color-border`, `--color-accent`, `--color-accent-contrast`,
   `--color-positive` (receita), `--color-negative` (despesa), `--color-warning`,
   `--color-focus`, `--color-member-a`, `--color-member-b`, `--chart-1..8`.
3. **Componente** só quando necessário (`--button-height`, …).

## Regras

- Componentes usam **somente tokens semânticos** (via classes Tailwind v4 mapeadas em `@theme`).
  Valor literal de cor/sombra/espaço em componente = erro de revisão.
- **Tema**: `data-theme="light|dark"` no `<html>`, padrão segue `prefers-color-scheme`.
  No escuro, elevação é expressa por **cor de superfície mais clara** (Carbon), não por sombra.
- **Cor de destaque**: o usuário escolhe uma matiz; os tokens `--color-accent*` são derivados em
  OKLCH garantindo contraste ≥ 4.5:1 para texto e ≥ 3:1 para elementos gráficos, nos dois temas.
- **Cores do casal**: `--color-member-a/b` fixas (não mudam com a cor de destaque), usadas em
  todos os gráficos do casal; nunca usar só cor para distinguir — sempre rótulo/legenda.
- Receita/despesa: além da cor, usar sinal (+/−) ou ícone.
- **Motion** (Lightning kinetics): durações e curvas só pelos tokens `--motion-*`; tudo respeita
  `prefers-reduced-motion`.
- **Tipografia**: números tabulares (`font-variant-numeric: tabular-nums`) em valores e tabelas.
- **Acessibilidade WCAG 2.2 AA**: foco visível (`--color-focus`, 2px), alvos ≥ 24×24px,
  sem informação só por cor, labels em todos os campos.
- Componentes base vêm do shadcn/ui (Radix) adaptados aos tokens; cada um tem story no Storybook
  com variações claro/escuro.
