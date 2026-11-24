# 0020 — Deploy: Vercel Function única + SPA estática, Neon em São Paulo, migrações manuais

**Status:** Proposto · 2026-11-24 (detalha 0015 e 0016; ajusta 0018 no ponto "papel da API no
console")

## Contexto

Um único projeto Vercel deve servir, na **mesma origem** (ADR 0016), o build estático do Vite
(`apps/web`) e a API Fastify (`apps/api`) em `/api/*` — com `/mcp` e `/.well-known/*` reservados
para a Fase 4 — e falar com o Postgres do Neon pelo pooler, sem perder o RLS (ADR 0006).

Opções consultadas (documentação de 2026-11):

- **Fastify "zero-config"** ([frameworks/backend/fastify](https://vercel.com/docs/frameworks/backend/fastify)):
  detecta `src/index.ts`/`server.ts` com `listen()` e faz do app inteiro **uma** função — mas é
  o preset do projeto, que aqui é a SPA do Vite.
- **Services** ([docs/services](https://vercel.com/docs/services)): frontend + backend no mesmo
  projeto — ainda **Beta**.
- **Função em `api/`** ([functions/runtimes/node-js](https://vercel.com/docs/functions/runtimes/node-js)):
  GA; a doc recomenda **uma** função compartilhada com rewrites para que o Fluid compute
  reaproveite instâncias. Handler Node `(req, res)` suportado.
- Fonte do runtime (`@vercel/node@32.0.0`, `@vercel/fs-detectors@7.12.4`): os builders de `api/`
  rodam **antes** do build do frontend; o `@vercel/node` compila cada `.ts` rastreado e o renomeia
  para `.js`, o que quebra `@repo/shared` (exporta `./src/index.ts`); antes de rastrear, ele roda o
  script `vercel-build` do `package.json` mais próximo
  ([advanced-node-configuration → Custom build step](https://vercel.com/docs/functions/runtimes/node-js/advanced-node-configuration)).

## Decisão

### Forma da função

1. `api/index.mjs` (JS, versionado) reexporta `apps/api/dist/vercel/handler.mjs`.
2. O script `vercel-build` da raiz (`pnpm --filter @repo/api build:vercel`) gera esse arquivo
   com **esbuild**: código do monorepo (`src/**`, `@repo/*` em TS) dentro do bundle; pacotes de
   `node_modules` **externos**. O rastreador (nft) da Vercel segue os imports do bundle e copia só
   o necessário — inclusive o binário de `@node-rs/argon2`.
3. `apps/api/src/vercel.ts`: um Fastify + um `pg.Pool` **por instância** (criados na 1ª
   requisição, `await server.ready()`, reaproveitados), `server.server.emit('request', req, res)`
   e `attachDatabasePool(pool)` do `@vercel/functions`
   ([attachDatabasePool](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#attachdatabasepool))
   para liberar conexões ociosas antes da suspensão. Falha de configuração → 500
   problem+json genérico, nova tentativa na requisição seguinte.
4. Padrões da função (sem sobrescrever o que for definido): `NODE_ENV=production` (cookies
   `__Secure-financas.*`, `secure`, sem OpenAPI), `TRUST_PROXY=true`, `DB_POOL_MAX=5`; em Preview,
   `BETTER_AUTH_URL` = `https://$VERCEL_URL`. Em Production `BETTER_AUTH_URL` é obrigatória.
   `trustProxy` é seguro porque a Vercel **sobrescreve** `X-Forwarded-For` com o IP do cliente
   ([headers/request-headers](https://vercel.com/docs/headers/request-headers#x-forwarded-for)).

### `vercel.json`

- `framework: null`, `installCommand: pnpm install --frozen-lockfile`,
  `buildCommand: pnpm --filter @repo/web build && node scripts/check-csp.mjs`,
  `outputDirectory: apps/web/dist`, `functions["api/index.mjs"].maxDuration = 30`
  ([vercel-json](https://vercel.com/docs/project-configuration/vercel-json)).
- **Rewrites** ([routing/rewrites](https://vercel.com/docs/routing/rewrites)), avaliados depois
  do sistema de arquivos: `/api/(.*)`, `/mcp`, `/.well-known/(.*)` → `/api` (o Fastify recebe o
  `req.url` original); todo o resto, exceto `assets/`, → `/index.html` (SPA). Asset inexistente
  dá 404 em vez de HTML.
- **Headers**: HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, COOP e
  `Permissions-Policy` em tudo; **CSP** só nas rotas da SPA (a API já manda a do helmet), com o
  script anti-flash liberado por hash. `scripts/check-csp.mjs` recalcula o hash do
  `dist/index.html` no build e **falha o deploy** se o `vercel.json` estiver desatualizado.
  `style-src 'unsafe-inline'` é necessário (o script anti-flash e o Radix injetam `<style>`).
  `/assets/*` imutável por 1 ano; `/api/*` `no-store`.
- **Região** `gru1` (São Paulo) — Hobby escolhe uma região
  ([configuring-functions/region](https://vercel.com/docs/functions/configuring-functions/region),
  [regions](https://vercel.com/docs/regions)); o banco no Neon em `aws-sa-east-1`
  ([neon regions](https://neon.com/docs/introduction/regions)). Estáticos ficam na CDN global.
- **Node 24**: `engines.node` passou de `>=24` para `24.x` — com `>=24` a Vercel usaria o 26
  ([node-js-versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)).
- **pnpm 12**: suportado ([package-managers](https://vercel.com/docs/package-managers)); a
  versão exata vem de `packageManager` com `ENABLE_EXPERIMENTAL_COREPACK=1`
  ([configure-a-build#corepack](https://vercel.com/docs/builds/configure-a-build#corepack)).
  O build roda em Amazon Linux 2023 x64/glibc
  ([build-image](https://vercel.com/docs/builds/build-image)), então o pnpm instala
  `@node-rs/argon2-linux-x64-gnu` sozinho (está no lockfile); **não** é preciso
  `supportedArchitectures`.
- `.vercelignore`: a CLI envia tudo que não estiver na lista padrão — que **não** inclui `.env`
  ([build-features#ignored-files-and-folders](https://vercel.com/docs/deployments/build-features#ignored-files-and-folders)).

### Banco (Neon)

- API → URL **com pooler** (PgBouncer, modo transação) do papel `financas_api`. Compatível:
  `set_config(..., true)` é local à transação (ADR 0006) e o `pg` usa prepared statements
  **de protocolo** sem nome, suportados pelo pooler; o que não funciona no pooler é `SET`/
  `PREPARE` em SQL, `LISTEN` e advisory locks de sessão — nada disso é usado
  ([connection-pooling](https://neon.com/docs/connect/connection-pooling)).
- Papel da API **criado por SQL** (`db:migrate:prod` → `ensureAppRole`), nunca pelo console:
  papéis do console/API entram em `neon_superuser`, que tem `BYPASSRLS`
  ([manage/roles](https://neon.com/docs/manage/roles)). `ensureAppRole` e `db:verify` recusam
  papel membro de qualquer papel com SUPERUSER/BYPASSRLS. (Ajusta a nota do ADR 0018.)
- **Migrações manuais**, antes do deploy, com `pnpm db:migrate:prod` (URL **direta** do dono em
  `.env.production.local`, nunca na Vercel). Motivos: (1) o build não precisa de credencial de
  dono; (2) Preview não migra banco a cada push; (3) Instant Rollback não desfaz schema — então
  migração e código evoluem em etapas compatíveis (expandir → deploy → contrair); (4) falha de
  migração não deixa deploy pela metade. `db:*:prod` leem **só** o arquivo indicado e recusam
  banco local, falta de TLS, migrador com `-pooler` e senha da API < 24 caracteres.
- Preview usa um **branch `preview` do Neon** (criado vazio, migrado à parte, senha própria do
  papel da API) — nunca dados de produção. Preview Branching automático da integração fica
  desligado (injetaria a URL do **dono**).
- Integração do Marketplace conectada **só ao ambiente Development**, com prefixo `NEON_`: a
  função em produção não recebe credencial de dono; a CLI usa essas variáveis para montar os
  arquivos locais de migração.
- **Sem seed em produção**: `db:seed` agora recusa host não local. O Sandro se cadastra pela
  tela com o e-mail em `SIGNUP_ALLOWLIST`; a Laura entra por convite do casal.

### Fluxo

`vercel link` → banco + migração + `db:verify` → `vercel env add` → `vercel deploy` (Preview) →
smoke com `vercel curl` ([cli/curl](https://vercel.com/docs/cli/curl)) → `vercel promote`
(rebuild com as variáveis de Production —
[promoting-a-deployment](https://vercel.com/docs/deployments/promoting-a-deployment)). Passo a
passo e variáveis em `docs/deploy.md`.

## Consequências

- Teste unitário sem rede (`apps/api/test/unit/vercel-function.test.ts`) gera o bundle real,
  chama `api/index.mjs` como a Vercel faria e simula o roteamento do `vercel.json` com a
  biblioteca oficial `@vercel/routing-utils`.
- Mudou o script anti-flash → atualizar o hash do CSP (`node scripts/check-csp.mjs --print`).
- `/mcp` e `/.well-known/*` já chegam à API (404 problem+json até a Fase 4).
- Corrigido `apps/web/src/app/App.tsx` → `app.tsx` (o import era minúsculo; quebraria o build
  no Linux, que diferencia maiúsculas).
- O `pg_dump` do container (Postgres 17) não lê servidor 18: backup do Neon com cliente 18
  (`PG_LOCAL=1`) ou pela restauração a um ponto no tempo do Neon.
