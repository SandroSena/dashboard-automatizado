# Finanças — dashboard financeiro pessoal e do casal

Dashboard financeiro com lançamento por linguagem natural via Claude (MCP). Usuário escreve
"gastei 45 no iFood ontem" no Claude (desktop, web ou celular) → tool MCP → API → dashboard.

## Comandos (raiz)

| Comando          | O que faz                                                              |
| ---------------- | ---------------------------------------------------------------------- |
| `pnpm install`   | Instala tudo (pnpm via corepack, versão fixada em `packageManager`)    |
| `pnpm dev`       | Sobe web (Vite, :5173) e API (Fastify, :3000) em paralelo              |
| `pnpm db:up`     | Sobe Postgres dev (:5432) e teste (:5433) via Docker Compose           |
| `pnpm lint`      | ESLint em todo o monorepo (zero warnings)                              |
| `pnpm format`    | Prettier                                                               |
| `pnpm typecheck` | `tsc` em cada pacote                                                   |
| `pnpm test`      | Vitest em cada pacote                                                  |
| `pnpm check`     | lint + format:check + typecheck + test — **rodar ao fim de cada fase** |

Filtrar um pacote: `pnpm --filter @repo/api test`.

## Arquitetura

```
apps/web          React 19 + Vite + TS — UI (organizada por feature)
apps/api          Node 24 + Fastify — hexagonal: domain / application / infra / interfaces
packages/shared   Schemas Zod + tipos — contrato único front/back/MCP
packages/mcp      Tools MCP (montadas na API em /mcp; entrada stdio opcional)   [Fase 4]
packages/tokens   Design tokens (TS tipado → CSS vars + tema Tailwind v4 + TS)    [Fase 1]
packages/config   tsconfig base compartilhados
docs/adr          Decisões de arquitetura (leia antes de mudar stack)
docs/design       Design System (princípios, tokens, decisões)
```

Hospedagem: Vercel (web + API na **mesma origem**, API em `/api/*`) e Postgres no Neon.
Dev local: Postgres no Docker. Ver ADRs 0015 e 0016.

## Regras inegociáveis

1. **Privacidade**: transação pessoal só é visível ao dono — em nenhuma tela, total, gráfico,
   agregação ou resposta MCP de outro usuário. Única coisa compartilhada: transações do casal.
2. **Escopo vem da sessão**: o `AccessScope` é derivado do usuário autenticado; nunca confiar em
   `owner_id`/`household_id` vindos do cliente. RLS no Postgres como segunda camada (ADR 0006).
3. Toda tabela financeira tem **exatamente um** de `owner_id` / `household_id` (CHECK no banco).
4. **Dinheiro em centavos inteiros** (`bigint` no banco, `Money` no domínio). Nunca float.
5. **Datas** ISO 8601; datas de transação são dia civil (`date`) no fuso `America/Sao_Paulo`.
6. Locale `pt-BR`, moeda BRL. Código/identificadores em inglês; UI, copy e seed em pt-BR.
7. Nada de regra de negócio no front. DTOs (shared) separados de entidades (domain).
8. Nunca editar migração já aplicada — criar uma nova.

## Domínio do casal (regras de produto)

- O espaço do casal contém **apenas despesas**, divididas **sempre 50/50**.
- Cada despesa do casal registra **quem pagou** (`paid_by`), que pode ser qualquer membro.
- Saldo = (o que cada um pagou − metade do total) − acertos registrados, **acumulado** desde o
  início (não fecha por mês). Centavo ímpar fica com quem pagou.
- Acerto (`settlement`) é transferência entre membros: abate o saldo, **não** é gasto e não
  entra em totais/gráficos.
- Consolidado pessoal (visível só ao dono) = gastos pessoais + 50% dos gastos do casal.
- Lançamento via Claude: menciona "casal" → casal; sem menção → pessoal; na dúvida, perguntar.
- **Textos personalizados pelo usuário logado**: saudação ("Bom dia/Boa tarde/Boa noite,
  <nome>", fuso America/Sao_Paulo), menu da conta e telas do casal usam o `display_name` de quem
  está na sessão (definido no cadastro, editável em Preferências) — nunca nome fixo. No casal, o
  texto é escrito do ponto de vista de quem vê ("Marina deve R$ X para você" / "Você deve R$ X
  para Sandro"; "Você" no lugar do próprio nome). Cor de cada membro é fixa (ordem de entrada no
  casal), igual para os dois.

## Escopo v1 (decidido)

- Parcelamento "10x" gera N transações mensais vinculadas; sem gestão de fatura.
- Só fluxos (receitas/despesas); sem saldo de contas. Forma de pagamento é atributo.
- Cadastro fechado por allowlist (`SIGNUP_ALLOWLIST`) + convite do casal.
- Convite por link copiável; sem provedor de e-mail no v1.
- **Busca de lançamentos** (cabeçalho, atalho `/` ou Ctrl+K) só **procura** lançamentos já
  existentes visíveis ao usuário (pessoais dele + do casal). Nunca cria, interpreta frases nem
  sugere lançar — criar é só pelo botão "Lançar" ou pelo Claude (MCP).

## Agentes e skills

Delegue pela função (`.claude/agents/`):

- `designer-ux-ui` — direção visual, tokens, revisão de telas (**aprova antes de uma tela ficar pronta**)
- `frontend-engineer` — UI, estados, formulários, integração com API
- `backend-engineer` — domínio, casos de uso, API, auth, **banco** e MCP

Conhecimento em `.claude/skills/`: `design-system`, `dataviz-financeiro`, `react-patterns`,
`node-clean-architecture`, `database`, `auth-security`, `dominio-financeiro`, `mcp-integration`.

## Fluxo de trabalho

- Fases pequenas; ao fim de cada uma: `pnpm check` verde + resumo.
- Commits em Conventional Commits (commitlint no hook), **só quando o usuário pedir**.
- Dúvida de produto → perguntar antes. Instalar skill/plugin externo → perguntar antes.

## Notas de versão

- TypeScript fixado em 6.0 (typescript-eslint ainda não suporta 7) — ADR 0017.
- ESLint 10 com `eslint-plugin-jsx-a11y` (peer ainda declara ≤9; verificado funcionando) — ADR 0017.
- TS 6: `types` não é mais automático; cada tsconfig declara os seus.
