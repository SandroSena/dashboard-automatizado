# Finanças — dashboard financeiro pessoal e do casal

Dashboard financeiro com lançamento por linguagem natural via Claude (MCP). Usuário escreve
"gastei 45 no iFood ontem" no Claude (desktop, web ou celular) → tool MCP → API → dashboard.

Referências (ler só quando o assunto pedir): rotas/campos da API e MCP em **`docs/api.md`**;
rodar em dev, E2E, capturas e manuais em **`docs/desenvolvimento.md`**; deploy em
`docs/deploy.md`; decisões em `docs/adr/`; design em `docs/design/`.

## Comandos (raiz)

| Comando                 | O que faz                                                                   |
| ----------------------- | --------------------------------------------------------------------------- |
| `pnpm install`          | Instala tudo (pnpm via corepack, versão fixada em `packageManager`)         |
| `pnpm dev`              | Sobe web (Vite, :5173) e API (Fastify, :3000) em paralelo                   |
| `pnpm db:up`            | Sobe Postgres dev (:5432) e teste (:5433) via Docker Compose                |
| `pnpm db:migrate`       | Aplica migrações pendentes (DATABASE_URL_MIGRATOR) e garante o papel da API |
| `pnpm db:seed`          | Dados de dev: Sandro e Laura (senha `senha-dev-financas`), casal e nov/2026 |
| `pnpm check`            | lint + format:check + typecheck + test (unitários, sem Docker)              |
| `pnpm test:integration` | Integração da API contra o Postgres de teste — **requer `pnpm db:up`**      |
| `pnpm db:migrate:prod`  | Migra o Neon de produção (lê **só** `.env.production.local`)                |

Outros (`db:rollback`, `db:cleanup`, `db:backup*`, `db:verify:prod`, `vercel-build`, ícones) em
`docs/desenvolvimento.md`. Filtrar um pacote: `pnpm --filter @repo/api test`.
Ao fim de fase que mexa na API: `pnpm db:up && pnpm test:integration` (RLS e isolamento — ADR 0014).

Variáveis (ver `.env.example`): `DATABASE_URL` é o papel da API **sem BYPASSRLS** (membro de
`financas_app`); `DATABASE_URL_MIGRATOR` é o dono do schema (migrações/seed).

Deploy (ADR 0020): projeto Vercel único (`vercel.json`: SPA + função `api/index.mjs` em `gru1`),
Neon em `aws-sa-east-1`, limpeza diária por Vercel Schedules (ADR 0023/0027). Migrações **manuais
antes do deploy**, nunca no build; `db:seed` só em banco local. Nunca definir `NODE_ENV` nem
`DATABASE_URL_MIGRATOR` na Vercel. Mudou o script anti-flash → atualizar o hash do CSP no
`vercel.json` (`node scripts/check-csp.mjs --print`).

## Arquitetura

```
apps/web          React 19 + Vite + TS — UI (organizada por feature)
apps/api          Node 24 + Fastify — hexagonal: domain / application / infra / interfaces
packages/shared   Schemas Zod + tipos — contrato único front/back/MCP
packages/mcp      Tools MCP (SDK v2; montadas na API em /mcp — ADR 0021)
packages/tokens   Design tokens (TS tipado → CSS vars + tema Tailwind v4 + TS)
packages/config   tsconfig base compartilhados
docs/adr          Decisões de arquitetura (leia antes de mudar stack)
docs/design       Design System (princípios, tokens, decisões)
```

Hospedagem: Vercel (web + API na **mesma origem**, API em `/api/*`, MCP em `/mcp`) e Postgres no
Neon. Produção: **https://financas-familia-sena.vercel.app** (branch `main`). Previews usam o
branch `preview` do Neon (`db:migrate:preview`); login no preview só pela URL única do deploy.
Dev local: Postgres no Docker (ADRs 0015 e 0016).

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
- **Saldo conta só despesas e acertos com data até hoje** (São Paulo; ADR 0024 e revisão
  2026-11-30): o que tem data futura só entra quando a data chegar.
- Acerto (`settlement`) é transferência entre membros: abate o saldo, **não** é gasto e não
  entra em totais/gráficos.
- Consolidado pessoal (visível só ao dono) = gastos pessoais + 50% dos gastos do casal.
- Lançamento via Claude: menciona "casal" → casal; sem menção → pessoal; na dúvida, perguntar.
- **Textos personalizados pelo usuário logado**: saudação ("Bom dia/Boa tarde/Boa noite,
  <nome>", fuso America/Sao_Paulo), menu da conta e telas do casal usam o `display_name` de quem
  está na sessão — nunca nome fixo. No casal, o texto é do ponto de vista de quem vê ("Laura deve
  R$ X para você" / "Você deve R$ X para Sandro"). Cor de cada membro é fixa (ordem de entrada).

## Escopo v1 (decidido)

- Parcelamento "10x" gera N transações mensais vinculadas; sem gestão de fatura. Editar parcelado
  tem `scope` (`this`|`following`|`all`); em lote só categoria, descrição, forma de pagamento,
  banco e quem pagou (ADR 0024).
- **Banco** (migração 0012): lançamento **pessoal** tem banco obrigatório (Bradesco, Itaú,
  Nubank, Outros); antigos ficam `null` ("Sem banco") e editar exige escolher. Casal **nunca** tem
  banco (CHECK).
- Só fluxos (receitas/despesas); sem saldo de contas. Forma de pagamento é atributo.
- Cadastro fechado por allowlist (`SIGNUP_ALLOWLIST`) + convite do casal por link copiável; sem
  provedor de e-mail no v1.
- **Recorrentes** (ADR 0027): só **valor fixo** — despesa (pessoal ou do casal) ou **receita só
  pessoal** (ex.: salário fixo; revisão 2026-12-01); nunca valor variável; tipo imutável. Lança
  sozinho no dia (mês curto → último dia), sem retroativo e sem duplicar (apagar um gerado não o
  recria); mudança vale do próximo não gerado; cancelar é definitivo e mantém os
  gerados. Casal: `paid_by` = quem criou; qualquer membro edita/cancela; sair do casal cancela os
  do casal. "Previsto do mês" é só de despesas e não entra em nenhum outro total; receita
  recorrente entra como receita prevista no Status financeiro.
- **Status financeiro** (ADR 0028): saldo transportado mês a mês **só pessoal** (nunca o casal
  nem a metade), até o **próximo mês**; ponto de partida opcional (no máx. 1).
- **Foto de perfil** (ADR 0030): vista só pelo próprio e por membro **ativo** do mesmo casal.
- **Sair do casal**: **arquiva** a participação, nunca apaga.
  - Só com saldo do acerto **zerado** (a UI mostra o pendente e oferece registrar o acerto) e
    **sem despesas do casal com data futura** (409 `household_has_future_expenses`).
  - Quem sai perde todo acesso (RLS só membros ativos). O histórico continua para quem ficou,
    com a pessoa como **"ex-membro"** e a cor preservada. Ex-membro não pode ser `paid_by` nem
    parte de acerto novo. Quem ficou pode convidar outra pessoa.
  - **Voltar ao mesmo casal** só com **convite novo**: saldo recomeça do zero, histórico antigo
    preservado, cor original mantida.
- **Um casal ativo por pessoa**: aceitar convite/criar casal estando em outro ativo → 409.
- **Excluir conta**: apaga **todos os dados pessoais** (transações, categorias, orçamentos,
  layouts, tokens, sessões, ponto de partida, foto). Exige antes sair dos casais. O usuário vira
  registro anonimizado ("Ex-membro") só para o histórico do casal. Confirmação forte (digitar o
  e-mail).
- **Busca de lançamentos** (cabeçalho, `/` ou Ctrl+K) só **procura** lançamentos visíveis ao
  usuário. Nunca cria nem interpreta frases — criar é só pelo botão "Lançar" ou pelo Claude.
- Categorias pelo Claude: **só as pessoais** de quem fala (casal → pela tela Categorias).

## Modo de trabalho

### Modo rápido (padrão para mudanças pequenas)

Vale quando o usuário disser "modo rápido" **ou** quando a mudança for claramente pequena: texto/
copy, ajuste de estilo numa tela existente, bug pontual, refactor local, dependência, config.

- Fazer **direto**, sem agentes, sem parecer do designer, sem PDF de opções.
- Seguir os padrões que já existem no código (sem carregar as skills de design do Emil).
- Validar com `pnpm check` (e `test:integration` só se mexer em API/banco).
- **Não** atualizar ADR, manuais, capturas nem este arquivo — a menos que a mudança altere uma
  regra de produto ou algo que esses documentos afirmam.
- Na dúvida se é pequena, perguntar em uma linha ("faço no modo rápido?").

### Modo completo (features novas, tela nova, regra de negócio, schema)

- Mostrar o plano e esperar aprovação. Dúvida de produto → perguntar antes.
- **Opções em PDF só para decisões visuais** (tela nova, layout, gráfico, cor, ícone);
  o resto pergunta-se no chat.
- Delegar pela função (`.claude/agents/`): `designer-ux-ui` (direção visual, tokens, **aprova
  telas novas** — com as skills do Emil em `.claude/skills/emil-design-eng/`),
  `frontend-engineer` (UI, estados, integração) e `backend-engineer` (domínio, API, auth,
  **banco** e MCP).
- Ao fim: `pnpm check` verde (+ `test:integration` se mexeu na API) + resumo; atualizar ADR,
  `docs/api.md` e manuais/capturas quando a feature mudar o que eles dizem.

### Sempre

- Skills do projeto em `.claude/skills/`: `design-system`, `dataviz-financeiro`, `react-patterns`,
  `node-clean-architecture`, `database`, `auth-security`, `dominio-financeiro`, `mcp-integration`.
- Commits em Conventional Commits (commitlint no hook), **só quando o usuário pedir**.
- Instalar skill/plugin externo → perguntar antes.

## Repositório público (desde 2026-11-29, ADR 0029)

`SandroSena/dashboard-automatizado` é **público** (portfólio, licença MIT). O histórico anterior
está no privado `dashboard-automatizado-privado`: PRs e hashes citados antes dessa data são de lá.

- **Tudo o que vai para commit, PR, issue, release ou mensagem de commit é público.** Antes de
  enviar, revisar o diff: nada de `.env*`, URL de banco com senha, `npg_`, tokens `fin_pat_`/
  `fin_oat_` reais, chaves (`sk-ant-`, `ghp_`, `AKIA`, `PRIVATE KEY`), e-mail pessoal, valores ou
  lançamentos reais, nem capturas da produção (capturas só com o seed fictício; tokens tarjados).
  Na dúvida, perguntar ao usuário.
- Commits com o e-mail noreply `6891210+SandroSena@users.noreply.github.com`.
- `main` protegida: só por PR, com os jobs do CI (`.github/workflows/ci.yml`) verdes; sem force
  push. Secret scanning com push protection ligado. Dependabot semanal.
- Fora do git: PDFs do manual (anexar numa **Release** nova ao regerar), PDFs de opções de design
  e PNGs de revisão (`docs/design/review/**/*.png`, `apps/web/e2e/.capturas/`). Capturas do
  manual (`docs/manual/capturas/`) seguem versionadas, otimizadas com pngquant.
- Segurança: `SECURITY.md`. Skills de terceiros: `.claude/skills/THIRD_PARTY.md`.

## Notas de versão

- TypeScript fixado em 6.0 (typescript-eslint ainda não suporta 7); ESLint 10 com
  `eslint-plugin-jsx-a11y` (peer declara ≤9, funciona) — ADR 0017. TS 6: cada tsconfig declara
  seus `types`.
- `better-auth@1.7.28` e `@better-auth/oauth-provider@1.7.28` em `minimumReleaseAgeExclude`. Ao
  atualizar Better Auth ou o SDK MCP, rode `test:integration` (o fluxo OAuth depende do plugin).
- MCP: SDK **v2** (`@modelcontextprotocol/server`/`client` 2.4.0), não o `@modelcontextprotocol/sdk` 1.x.
  A API também declara `@modelcontextprotocol/server` (o bundle da Vercel o importa direto).
- Migrações: `drizzle-kit generate` só gera o _up_; aplicar/reverter é com o runner próprio
  (`apps/api/src/infra/db/migrator.ts`), que exige `migrations/down/<tag>.sql` e recusa
  migração aplicada editada (checksum) — ADR 0018.
- `@vercel/schedules@0.0.3` fixado (beta; o deploy falha se Schedules não estiver habilitado).
- Dados de exemplo do seed em `infra/db/seed/dev-data.ts` (usados também nos testes de
  integração para conferir os números dos mocks).
