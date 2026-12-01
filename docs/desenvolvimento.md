# Desenvolvimento — detalhes

Complementa os comandos do `CLAUDE.md`. Deploy e variáveis de produção: `docs/deploy.md`.

## Comandos menos usados

| Comando                | O que faz                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm db:rollback [n]` | Reverte as n últimas migrações (padrão 1) usando `migrations/down/`                        |
| `pnpm db:cleanup`      | Rotina diária no banco do `.env`: limpeza de vencidos (ADR 0023) + recorrentes (ADR 0027)  |
| `pnpm db:backup`       | `pg_dump -Fc` 18 (container `postgres:18.7-alpine`) do dev em `backups/` (`restore.sh`)    |
| `pnpm db:backup:prod`  | Backup do Neon de produção (lê **só** `DATABASE_URL_MIGRATOR` de `.env.production.local`)  |
| `pnpm db:verify:prod`  | Conecta como a API e prova: sem SUPERUSER/BYPASSRLS, RLS forçado, nada visível sem escopo  |
| `pnpm vercel-build`    | Bundles das funções (`apps/api/dist/vercel/{handler,cleanup}.mjs`); a Vercel roda no build |

`db:status` e `db:generate` (drizzle-kit) só no filtro da API. Ícone do app (favicon, atalho,
manifest em `apps/web/public`) é gerado: `pnpm --filter @repo/web icons` a partir de
`docs/design/opcoes/src/icone/opcao-b-*.svg` (§20).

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

## Web e E2E

Rotas em `apps/web/src/app/router.tsx` (TanStack Router, código; `/entrar`,
`/criar-conta?convite=`, `/` e `/preferencias` atrás da guarda de sessão; `?escopo=casal` na URL).
Testes de componente usam MSW (`src/test/api-mocks.ts`).

E2E: `pnpm --filter @repo/web test:e2e` (Playwright com o Edge instalado, `channel: 'msedge'`;
requer `pnpm db:up` + `db:migrate` + `db:seed`; sobe API :3000 e web :5173 se não estiverem no ar
e os derruba ao fim). Projetos: `setup` (entra uma vez com Sandro e Laura — o login tem rate
limit — e salva as sessões em `e2e/.auth/`), `desktop` (1500×1000) e `mobile-360` (ignora
`*.desktop-only.spec.ts`); `workers: 1` (os fluxos mexem no mesmo banco de dev). Specs em
`apps/web/e2e/`: lançar, casal/acerto, autorizar (OAuth), breakpoint 1440.

Capturas do manual (gravam em `docs/manual/capturas/`, versionadas):
`pnpm --filter @repo/web capture:manual`. Capturas de revisão de design (`CAPTURE=1`; specs
`screenshots`, `status-financeiro-capturas`, `previsto-detalhes-capturas`,
`recorrentes-capturas`) gravam em `apps/web/e2e/.capturas/`, **fora do git**. E2E fica fora do CI.

## Manuais (PDFs)

Três PDFs (instalação, usuário, técnica) em `docs/manual/`, fonte HTML/CSS no estilo Tinta &
Papel em `docs/manual/src/`, gerados com o Edge headless por `docs/manual/tools/build.ps1`
(`-Docs <nome>` para um só). Linguagem fácil, muitas figuras (capturas reais, diagramas, setas).
Os PDFs ficam **fora do git** e vão como anexos de uma **GitHub Release nova** a cada geração.
Capturas só com o seed fictício. Pareceres de design em `docs/design/review/<fase>/parecer.md`
(PNGs de revisão fora do git).

Conteúdo pedido pelo usuário (2026-11-24/25):

0. **Guia de instalação** — do zero até usar: pré-requisitos (Node, pnpm, Docker, Git), clonar,
   `.env`, banco local, rodar; publicar na Vercel + Neon (contas, variáveis, migrações, domínio);
   conectar o Claude (claude.ai/celular e Claude Code); criar a primeira conta e convidar a
   pessoa do casal. Cada passo com figura.
1. **Manual do usuário** — passo a passo com capturas reais: criar conta, login, tema e cor de
   destaque, lançar pelo formulário, lançar pelo Claude (conector e frases de exemplo), dashboard
   e filtros, busca, categorias e orçamentos, espaço do casal (convite, gastos por pessoa, acerto,
   sair do casal), personalizar widgets, tokens, excluir conta.
2. **Documentação técnica** — monorepo, arquitetura (camadas, fluxo de uma requisição, MCP),
   tecnologias e o porquê (resumo dos ADRs), modelo de dados e RLS, segurança, design system,
   testes, deploy, como rodar e evoluir, e como o projeto foi desenvolvido.
