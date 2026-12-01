# Finanças — dashboard financeiro pessoal e do casal

Dashboard financeiro com lançamento por linguagem natural via Claude (MCP). Usuário escreve
"gastei 45 no iFood ontem" no Claude (desktop, web ou celular) → tool MCP → API → dashboard.

## Comandos (raiz)

| Comando                 | O que faz                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm install`          | Instala tudo (pnpm via corepack, versão fixada em `packageManager`)                        |
| `pnpm dev`              | Sobe web (Vite, :5173) e API (Fastify, :3000) em paralelo                                  |
| `pnpm db:up`            | Sobe Postgres dev (:5432) e teste (:5433) via Docker Compose (aguarda healthy)             |
| `pnpm db:migrate`       | Aplica migrações pendentes (DATABASE_URL_MIGRATOR) e garante o papel da API                |
| `pnpm db:rollback [n]`  | Reverte as n últimas migrações (padrão 1) usando `migrations/down/`                        |
| `pnpm db:seed`          | Dados de dev: Sandro e Laura (senha `senha-dev-financas`), casal e nov/2026                |
| `pnpm db:cleanup`       | Rotina diária no banco do `.env`: limpeza de vencidos (ADR 0023) + recorrentes (ADR 0027)  |
| `pnpm db:backup`        | `pg_dump -Fc` 18 (container `postgres:18.7-alpine`) do dev em `backups/` (`restore.sh`)    |
| `pnpm db:backup:prod`   | Backup do Neon de produção (lê **só** `DATABASE_URL_MIGRATOR` de `.env.production.local`)  |
| `pnpm lint`             | ESLint em todo o monorepo (zero warnings)                                                  |
| `pnpm format`           | Prettier                                                                                   |
| `pnpm typecheck`        | `tsc` em cada pacote                                                                       |
| `pnpm test`             | Vitest em cada pacote — **unitários, sem Docker**                                          |
| `pnpm test:integration` | Integração da API contra o Postgres de teste — **requer `pnpm db:up`**                     |
| `pnpm check`            | lint + format:check + typecheck + test — **rodar ao fim de cada fase**                     |
| `pnpm db:migrate:prod`  | Migra o Neon de produção (lê **só** `.env.production.local`) e cria o papel da API por SQL |
| `pnpm db:verify:prod`   | Conecta como a API e prova: sem SUPERUSER/BYPASSRLS, RLS forçado, nada visível sem escopo  |
| `pnpm vercel-build`     | Bundles das funções (`apps/api/dist/vercel/{handler,cleanup}.mjs`); a Vercel roda no build |

Deploy (ADR 0020, passo a passo e variáveis em `docs/deploy.md`): projeto Vercel único —
`vercel.json` (SPA em `apps/web/dist`, função `api/index.mjs` em `gru1`, rewrites de `/api/*`,
`/mcp`, `/.well-known/*`), Neon em `aws-sa-east-1`. Limpeza diária (ADR 0023): função privada
`api/cleanup.mjs` com gatilho `schedule/v1beta` e `schedules.cleanup-expired` (06:00 São Paulo,
Vercel Schedules — beta, sem rota pública nem `CRON_SECRET`); a mesma execução gera os gastos
recorrentes vencidos (ADR 0027 — etapas independentes, idempotentes). Migrações **manuais antes do deploy**
(`db:migrate:prod`/`db:migrate:preview`), nunca no build; `db:seed` só em banco local. Nunca
definir `NODE_ENV` nem `DATABASE_URL_MIGRATOR` na Vercel. Mudou o script anti-flash →
atualizar o hash do CSP no `vercel.json` (`node scripts/check-csp.mjs --print`).

Filtrar um pacote: `pnpm --filter @repo/api test`. `db:status` e `db:generate` (drizzle-kit) só
no filtro da API. Ícone do app (favicon, atalho, manifest em `apps/web/public`) é gerado:
`pnpm --filter @repo/web icons` a partir de `docs/design/opcoes/src/icone/opcao-b-*.svg` (§20).

`pnpm check` não depende de Docker (roda só os unitários). Ao fim de cada fase que mexa na API,
rode também `pnpm db:up && pnpm test:integration` (migrações, auth, RLS e isolamento — ADR 0014).

Variáveis (ver `.env.example`): `DATABASE_URL` é o papel da API **sem BYPASSRLS** (membro de
`financas_app`); `DATABASE_URL_MIGRATOR` é o dono do schema (migrações/seed). Primeiro uso:
`cp .env.example .env` → preencher `BETTER_AUTH_SECRET`/`SIGNUP_ALLOWLIST` → `pnpm db:up` →
`pnpm db:migrate` → `pnpm db:seed`.

## Rodar front + API juntos (dev)

1. `cp .env.example .env` e preencher **`BETTER_AUTH_SECRET`** (≥ 32 caracteres:
   `openssl rand -base64 32`) e **`SIGNUP_ALLOWLIST`** (e-mails que podem se cadastrar, ex.:
   `sandro@exemplo.com,laura@exemplo.com`). O resto do `.env.example` já serve para o Docker;
   `BETTER_AUTH_URL` fica `http://localhost:5173` (a origem do Vite — ADR 0016).
2. `pnpm db:up` → `pnpm db:migrate` → `pnpm db:seed`.
3. `pnpm dev` e abrir `http://localhost:5173` (o Vite repassa `/api` para a API em :3000;
   o cookie de sessão é da mesma origem).
4. Logins do seed: `sandro@exemplo.com` ou `laura@exemplo.com`, senha `senha-dev-financas`.
   Login tem rate limit (5 tentativas / 15 min por IP + e-mail): em dev, se travar, limpe a
   tabela `rate_limits`.

Web: rotas em `apps/web/src/app/router.tsx` (TanStack Router, código; `/entrar`,
`/criar-conta?convite=`, `/` e `/preferencias` atrás da guarda de sessão; `?escopo=casal` na URL).
Testes de componente usam MSW (`src/test/api-mocks.ts`). E2E: `pnpm --filter @repo/web test:e2e`
(Playwright com o Edge instalado, `channel: 'msedge'`; requer `pnpm db:up` + `db:migrate` + `db:seed`;
sobe API :3000 e web :5173 se não estiverem no ar e os derruba ao fim). Projetos: `setup` (entra
uma vez com Sandro e Laura — o login tem rate limit — e salva as sessões em `e2e/.auth/`),
`desktop` (1500×1000) e `mobile-360` (ignora `*.desktop-only.spec.ts`); `workers: 1` (os
fluxos mexem no mesmo banco de dev). Specs em `apps/web/e2e/`: lançar, casal/acerto, autorizar
(OAuth), breakpoint 1440. Capturas do manual (gravam em `docs/manual/capturas/`, versionadas):
`pnpm --filter @repo/web capture:manual`. Capturas de revisão de design (`CAPTURE=1`; specs
`screenshots`, `status-financeiro-capturas`, `previsto-detalhes-capturas`,
`recorrentes-capturas`) gravam em `apps/web/e2e/.capturas/`, **fora do git**. E2E fica fora do CI.

## API (rotas em `/api`, contrato em `packages/shared`, OpenAPI em `GET /api/openapi.json` fora de produção)

- Auth: cookie de sessão (mutações exigem `Origin` da própria origem) **ou**
  `Authorization: Bearer fin_pat_…` (escopo `read` = só GET; cookie ignorado quando há bearer).
  Rotas de conta/tokens/sair do casal/aceitar convite são só com sessão (`config.sessionOnly`).
- Grupos: `me` (GET/PATCH/DELETE), `tokens`, `transactions` (+ `search`), `categories`,
  `budgets`, `dashboard/*` (summary, spending-by-category, evolution, cash-flow, top-expenses,
  budget-vs-actual, consolidated, upcoming-installments, month-range, daily, layout, spending-by-bank, recurring-forecast, balance-status), `households/*`
  (members, invites, balance, spending-by-member, settlements, leave), `invites/preview|accept`.
- Contexto nas queries: `context=personal|household&householdId=…` (casal fora do scope → 404).
- "Hoje" vem do `Clock` (São Paulo); mês em andamento é contado até hoje; mês futuro conta o já
  lançado (`monthStatus`); seletor até `month-range.maxSelectableMonth` (≤ 24 meses à frente).
- Recorrentes (ADR 0027): `GET/POST /api/recurring`, `GET/PATCH /api/recurring/:id`,
  `POST /api/recurring/:id/cancel` (`context`/`householdId`/`status`); DTO traz `nextOccurrences`
  e `generatedCount`; lançamento gerado tem `recurringId`.
  "Previsto do mês": `GET /api/dashboard/recurring-forecast` (`context`/`householdId`/`month`/`consolidated`)
  = cobranças ainda não geradas no mês + `spentSoFarCents` (corrente 1º..hoje; futuro = tudo já
  lançado no mês) + "Ainda vai cair" `forecastCents` = `recurringCents` + `scheduledCents`
  (despesas já lançadas com data depois de hoje no mês em andamento; receitas nunca; revisão
  2026-11-29) → `projectedTotalCents` (casal: `yourShare` com os mesmos campos); o previsto não
  entra em nenhum outro total. Conta completa do painel: `GET …/recurring-forecast/details`
  (mesma query e totais + listas `spent`/`scheduled`/`recurring` com `count`/`totalCents` exatos,
  até 500 linhas cada, `truncated`; linha = `TransactionDto` + `yourShareCents`).
- Status financeiro (ADR 0028, migração 0014): `GET /api/dashboard/balance-status` (sem
  parâmetros; **só pessoal** do scope — nunca o casal nem a metade) = saldo transportado mês a mês
  (`carryIn` + receitas − despesas = `closing`) do 1º lançamento pessoal ou do ponto de partida
  até o **próximo mês** (só um à frente — revisão 2026-11-29; lançamentos depois do fim do
  próximo mês não entram), com o mês corrente real + previsto (lançados com data futura no mês +
  recorrentes não gerados), saldo de hoje, ponto mais baixo/volta ao positivo e série dia a dia
  (esses **só do corrente**), e `next` = próximo mês todo previsto (veio = fim do corrente +
  receitas/despesas lançadas nele − recorrentes daquele mês pela agenda do `forecastCharges`, com
  listas); `monthResultCents` (receitas − despesas, sem o saldo anterior) nos dois; tabela com
  `status` `past|current|next`. Tudo começando no próximo mês não é "vazio". Ponto de partida
  (Preferências, no máx. 1, vale para o fim do dia): `GET/PUT/DELETE /api/me/starting-balance`
  (PUT/DELETE só sessão; data futura → 422) e pelo Claude (`get/set/clear_starting_balance`, write
  como as outras escritas). Excluir conta apaga o ponto de partida.
- Foto de perfil (ADR 0030, migração 0015 `user_avatars`): `PUT /api/me/avatar` (JSON
  `{ image: <base64> }`, ≤ 100 KB, tipo pelos magic bytes — só JPEG/PNG/WebP; só sessão),
  `DELETE /api/me/avatar` (só sessão) e `GET /api/users/:id/avatar?v=` (o próprio ou membro
  **ativo** do mesmo casal; o resto → 404). `avatarUrl` no `/me` e nos membros (ex-membro `null`).
  O front corta no centro e reduz para 512×512 antes de enviar; sem tool MCP.
- Parcelas: `GET /api/transactions/installments/:groupId` (compra inteira) e
  `GET /api/transactions?installments=only` — ADR 0024.
- Editar parcelado: `PATCH /api/transactions/:id` com `scope` no corpo (`this`|`following`|`all`;
  decidido em 2026-11-28) → `updatedCount`. Em lote só categoria, descrição (cada parcela mantém o
  seu "(n/t)"), forma de pagamento, banco e quem pagou; valor/data/tipo só parcela a parcela (422).
- Convite: link `<origem>/convite#<token>` (token só no fragmento/corpo, nunca em URL da API).
- OAuth/consentimento/conexões: `/api/oauth/*` (contrato do front em `docs/mcp-oauth-contract.md`).

## MCP + OAuth do Claude (Fase 4, ADR 0021 — skill `mcp-integration`)

- `/mcp` (fora de `/api`): Streamable HTTP stateless (SDK `@modelcontextprotocol/server@2.4.0`),
  23 tools em `packages/mcp` (inclui `get_installment_purchase`, só leitura — ADR 0024,
  `add/list/update/cancel_recurring` — ADR 0027, `get_balance_status` e
  `get/set/clear_starting_balance` — ADR 0028) que
  chamam os **mesmos casos de uso** via `apps/api/src/interfaces/mcp/finance-backend.ts` com o
  scope do token. Auth:
  `Bearer fin_pat_…` (token pessoal) ou `Bearer fin_oat_…` (OAuth); sem token → 401 com
  `WWW-Authenticate … resource_metadata=` (`/.well-known/oauth-protected-resource/mcp`).
- OAuth 2.1: `@better-auth/oauth-provider@1.7.28` em `/api/auth/oauth2/{authorize,token,register,revoke}`
  (só esses expostos), PKCE S256, registro dinâmico restrito ao callback do Claude/loopback,
  tokens opacos (15 min / refresh rotativo 30 dias, só hash). Login/consentimento no front em
  `/autorizar?pedido=` (via `/api/oauth/pending`). Recurso = `<BETTER_AUTH_URL>/mcp`.
- Conector no claude.ai: Personalizar → Conectores → adicionar personalizado com
  `https://financas-familia-sena.vercel.app/mcp` (cliente OAuth: o padrão "identidade publicada do
  Claude" usa CIMD; "Registrar automaticamente" usa DCR — os dois funcionam).
- Endpoints OAuth máquina a máquina (`/api/auth/oauth2/{token,register,revoke}`) não exigem
  `Origin` (o cookie é descartado na ponte); rotas de sessão continuam exigindo.
  Claude Code: `claude mcp add --transport http financas <origem>/mcp --header "Authorization: Bearer fin_pat_…"`.
- Categorias pelo Claude (`create_category`/`rename_category`/`delete_category`): **só as pessoais**
  de quem fala (cor escolhida no servidor; casal → "pela tela Categorias"); excluir segue o
  `DeleteCategory` (só criada pelo usuário e sem lançamentos; orçamentos vão junto).
- Corpus de frases pt-BR → args das tools: `packages/mcp/test/fixtures/frases.json` (testado).

## Arquitetura

```
apps/web          React 19 + Vite + TS — UI (organizada por feature)
apps/api          Node 24 + Fastify — hexagonal: domain / application / infra / interfaces
packages/shared   Schemas Zod + tipos — contrato único front/back/MCP
packages/mcp      Tools MCP (SDK v2; montadas na API em /mcp — ADR 0021)
packages/tokens   Design tokens (TS tipado → CSS vars + tema Tailwind v4 + TS)    [Fase 1]
packages/config   tsconfig base compartilhados
docs/adr          Decisões de arquitetura (leia antes de mudar stack)
docs/design       Design System (princípios, tokens, decisões)
```

Hospedagem: Vercel (web + API na **mesma origem**, API em `/api/*`) e Postgres no Neon.
Produção: **https://financas-familia-sena.vercel.app** (projeto Vercel `financas`, branch de
produção `main`; o domínio antigo `financas-lake-two.vercel.app` redireciona 308). Previews
usam o branch `preview` do Neon (`db:migrate:preview`, `.env.preview.local`); login no preview
só pela URL única do deploy (origem = `VERCEL_URL`), não pelo apelido `…-git-<branch>-…`. Migrações de produção:
`pnpm db:migrate:prod` com `.env.production.local` (ver docs/deploy.md).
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
- **Saldo conta só despesas com data até hoje** (São Paulo; decidido em 2026-11-25, ADR 0024):
  parcela ou despesa avulsa do casal com data futura só entra no saldo quando a data chegar.
  Acerto com data futura idem (revisão 2026-11-30 no ADR 0024).
- Acerto (`settlement`) é transferência entre membros: abate o saldo, **não** é gasto e não
  entra em totais/gráficos.
- Consolidado pessoal (visível só ao dono) = gastos pessoais + 50% dos gastos do casal.
- Lançamento via Claude: menciona "casal" → casal; sem menção → pessoal; na dúvida, perguntar.
- **Textos personalizados pelo usuário logado**: saudação ("Bom dia/Boa tarde/Boa noite,
  <nome>", fuso America/Sao_Paulo), menu da conta e telas do casal usam o `display_name` de quem
  está na sessão (definido no cadastro, editável em Preferências) — nunca nome fixo. No casal, o
  texto é escrito do ponto de vista de quem vê ("Laura deve R$ X para você" / "Você deve R$ X
  para Sandro"; "Você" no lugar do próprio nome). Cor de cada membro é fixa (ordem de entrada no
  casal), igual para os dois.

## Escopo v1 (decidido)

- Parcelamento "10x" gera N transações mensais vinculadas; sem gestão de fatura.
- **Banco** (decidido em 2026-11-28, migração 0012): lançamento **pessoal** tem banco obrigatório
  (`bradesco|itau|nubank|other` — Bradesco, Itaú, Nubank, Outros); antigos ficam `null` ("Sem banco") e
  editar exige escolher. Casal **nunca** tem banco (CHECK `household_id is null or bank is null`).
  Filtro `bank` (`none` = só pessoais sem banco); `dashboard/spending-by-bank` só pessoal (sem
  metade do casal). Cores de marca ajustadas em `--color-bank-*` (design system §22).
- Só fluxos (receitas/despesas); sem saldo de contas. Forma de pagamento é atributo.
- Cadastro fechado por allowlist (`SIGNUP_ALLOWLIST`) + convite do casal.
- Convite por link copiável; sem provedor de e-mail no v1.
- **Gastos recorrentes** (decidido em 2026-11-29, ADR 0027): só **despesa de valor fixo** (nunca
  receita nem conta variável como luz/água); lança sozinho no dia (mês curto → último dia), sem
  retroativo e sem duplicar (apagar um gerado não o recria); mudança vale do próximo não gerado;
  cancelar é definitivo e mantém os gerados. Casal: `paid_by` = quem criou; qualquer membro
  edita/cancela; sair do casal cancela os do casal.
- **Sair do casal** (decidido em 2026-11-24): sair **arquiva** a participação, nunca apaga.
  - Só é permitido com saldo do acerto **zerado**; antes, a UI mostra o pendente ("Você deve
    R$ X para Laura") e oferece registrar o acerto.
  - Também exige **não haver despesas do casal com data futura** (ex.: parcelas; decidido em
    2026-11-25, ADR 0024) → 409 `household_has_future_expenses` com as compras pendentes.
  - Quem sai perde todo acesso ao casal (RLS considera só membros ativos). O histórico
    (despesas e acertos) continua para quem ficou, com a pessoa exibida como **"ex-membro"**
    (nome original entre parênteses é aceitável) e a cor dela preservada nos gráficos antigos.
  - Ex-membro não pode ser `paid_by` de despesa nova nem parte de acerto novo. Quem ficou pode
    convidar outra pessoa.
  - **Voltar ao mesmo casal** (decidido em 2026-11-24): permitido só com **convite novo**; a
    pessoa reentra como membro ativo, o saldo recomeça do zero (só despesas/acertos após a
    reentrada) e o histórico antigo é preservado; a cor original da pessoa é mantida.
- **Um casal ativo por pessoa** (decidido em 2026-11-24): cada usuário pode ser membro ativo
  de no máximo **um** casal. Aceitar convite/criar casal estando em outro ativo → 409.
- **Excluir conta** (mesma decisão): apaga **todos os dados pessoais** (transações, categorias,
  orçamentos, layouts, tokens, sessões). Exige antes sair de todos os casais (mesma regra de
  saldo zerado). O usuário vira um registro anonimizado (sem e-mail/senha, nome "Ex-membro")
  apenas para manter a integridade do histórico do casal. Confirmação forte na UI (digitar o
  e-mail).
- **Busca de lançamentos** (cabeçalho, atalho `/` ou Ctrl+K) só **procura** lançamentos já
  existentes visíveis ao usuário (pessoais dele + do casal). Nunca cria, interpreta frases nem
  sugere lançar — criar é só pelo botão "Lançar" ou pelo Claude (MCP).

## Entrega final (pedida pelo usuário em 2026-11-24)

Quando a implementação estiver concluída, testada e funcionando, gerar **três PDFs** (decidido em 2026-11-25: instalação, usuário, técnica) em
`docs/manual/` (fonte HTML/CSS no estilo Tinta & Papel em `docs/manual/src/`, gerados com o Edge
headless por `docs/manual/tools/build.ps1`). **Os PDFs ficam fora do git** (`.gitignore`) e são
publicados como anexos da GitHub Release (v1.0.0; ao regerar, anexe numa release nova). Conteúdo:

Pedido reforçado pelo usuário: linguagem **fácil de entender**, muitas **figuras** (capturas
reais, diagramas simples, setas/destaques nos passos) e um **guia de instalação** completo.

0. **Guia de instalação** (pode ser parte do manual ou PDF próprio) — do zero até usar: pré-
   requisitos (Node, pnpm, Docker, Git), clonar, `.env`, banco local, rodar; publicar na Vercel +
   Neon (contas, variáveis, migrações, domínio); conectar o Claude (claude.ai/celular e Claude
   Code); criar a primeira conta e convidar a pessoa do casal. Cada passo com figura.
1. **Manual do usuário** — passo a passo com capturas de tela reais: criar conta, login, tema e
   cor de destaque, lançar pelo formulário, lançar pelo Claude (configurar conector no claude.ai/
   celular e no Claude Code, frases de exemplo), dashboard e filtros, busca, categorias e
   orçamentos, espaço do casal (convite, gastos por pessoa, acerto, sair do casal), personalizar
   widgets, tokens, excluir conta.
2. **Documentação técnica** — estrutura do monorepo, arquitetura (camadas, fluxo de uma
   requisição, MCP), tecnologias e o porquê de cada escolha (resumo dos ADRs), modelo de dados e
   isolamento (RLS), segurança, design system, testes, deploy (Vercel + Neon), como rodar e
   evoluir, e como o projeto foi desenvolvido (fases, agentes, skills, decisões com o usuário).

Manter ao longo das fases o que for necessário para isso (capturas do manual em
`docs/manual/capturas/`, pareceres em `docs/design/review/<fase>/parecer.md` — PNGs de revisão
ficam fora do git —, ADRs atualizados).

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

## Repositório público (desde 2026-11-29, ADR 0029)

`SandroSena/dashboard-automatizado` é **público** (portfólio, licença MIT). O histórico anterior
está no privado `dashboard-automatizado-privado`: PRs e hashes citados antes dessa data são de lá.

- **Tudo o que vai para commit, PR, issue, release ou mensagem de commit é público.** Antes de
  enviar, revisar o diff: nada de `.env*`, URL de banco com senha, `npg_`, tokens `fin_pat_`/
  `fin_oat_` reais, chaves (`sk-ant-`, `ghp_`, `AKIA`, `PRIVATE KEY`), e-mail pessoal, valores ou
  lançamentos reais, nem capturas da produção (capturas só com o seed fictício; tokens tarjados).
  Na dúvida, perguntar ao usuário.
- Commits com o e-mail noreply `6891210+SandroSena@users.noreply.github.com`.
- `main` protegida: só por PR, com os jobs do CI (`.github/workflows/ci.yml`: check e integração
  com Postgres) verdes; sem force push. Secret scanning com push protection ligado.
- Dependabot semanal (`.github/dependabot.yml`; ignora o que está fixado nas Notas de versão).
- Fora do git (`.gitignore`): PDFs do manual (anexar numa **Release** nova ao regerar; o README
  aponta para `releases/latest`), PDFs de opções de design e PNGs de revisão
  (`docs/design/review/**/*.png`, `apps/web/e2e/.capturas/`). Capturas do manual
  (`docs/manual/capturas/`) seguem versionadas, otimizadas com pngquant.
- Segurança: `SECURITY.md` (relato privado pelo GitHub). Skills de terceiros: `.claude/skills/THIRD_PARTY.md`.

## Notas de versão

- TypeScript fixado em 6.0 (typescript-eslint ainda não suporta 7) — ADR 0017.
- ESLint 10 com `eslint-plugin-jsx-a11y` (peer ainda declara ≤9; verificado funcionando) — ADR 0017.
- TS 6: `types` não é mais automático; cada tsconfig declara os seus.
- `better-auth@1.7.28` e `@better-auth/oauth-provider@1.7.28` estão em `minimumReleaseAgeExclude`
  (pnpm 12 bloqueia releases recentes). Ao atualizar Better Auth ou o SDK MCP, rode
  `test:integration` (o fluxo OAuth depende de detalhes do plugin).
- MCP: SDK **v2** (`@modelcontextprotocol/server`/`client` 2.4.0), não o `@modelcontextprotocol/sdk` 1.x.
  A API também declara `@modelcontextprotocol/server` (o bundle da Vercel o importa direto).
- Migrações: `drizzle-kit generate` só gera o _up_; aplicar/reverter é com o runner próprio
  (`apps/api/src/infra/db/migrator.ts`), que exige `migrations/down/<tag>.sql` e recusa
  migração aplicada editada (checksum) — ADR 0018.
- Sair do casal / excluir conta / tokens: ADR 0019 (RLS só para membros ativos, `left_at`,
  usuário anonimizado, `app.leave_household()`, RLS em `personal_access_tokens`).
- Limpeza de vencidos: ADR 0023 (`app.cleanup_expired()` SECURITY DEFINER, migração 0011;
  `@vercel/schedules@0.0.3` fixado — beta; o deploy falha se Schedules não estiver habilitado).
- Status financeiro: ADR 0028 (migração 0014 `starting_balances`, RLS forçado, só `owner_id`;
  agregação no banco, previsto dos recorrentes pela mesma agenda do `forecastCharges`); revisão
  2026-11-29 no próprio ADR: corrente + **próximo mês** (`next`, `monthResultCents`, sem migração).
- Foto de perfil: ADR 0030 (migração 0015, RLS forçado, leitura pelo próprio ou por membro ativo
  do casal via `app.active_co_member_ids()`; excluir conta apaga a foto).
- Dados de exemplo do seed ficam em `infra/db/seed/dev-data.ts` (usados também nos testes de
  integração para conferir os números dos mocks).
