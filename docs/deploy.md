# Deploy — Vercel + Neon (ADR 0015, 0016, 0020)

Um projeto Vercel serve a SPA (`apps/web/dist`, CDN) e a API (função `api/index.mjs`, região
`gru1`) na **mesma origem**. Banco: Neon em `aws-sa-east-1`. Legenda: **[CLI]** = orquestrador no
terminal (raiz do repo, Git Bash) · **[Painel]** = cliques do usuário.

## Variáveis

### Na Vercel (Project → Settings → Environment Variables)

| Nome                           | Para quê                                                         | De onde vem                                                     | Secreta   | Production    | Preview                            |
| ------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------- | --------- | ------------- | ---------------------------------- |
| `DATABASE_URL`                 | Conexão da API: papel `financas_api` (sem BYPASSRLS), **pooler** | Montada no passo 4 (host `…-pooler…` do Neon + senha gerada)    | sim       | branch `main` | branch `preview`                   |
| `BETTER_AUTH_SECRET`           | Assinatura de sessão/cookies                                     | `openssl rand -base64 32` (um por ambiente)                     | sim       | ✔             | ✔ (outro valor)                    |
| `BETTER_AUTH_URL`              | Origem confiável (CSRF/Origin, links de convite)                 | Domínio de produção (`https://<projeto>.vercel.app` ou próprio) | não       | ✔             | **não definir** (usa `VERCEL_URL`) |
| `SIGNUP_ALLOWLIST`             | E-mails que podem criar conta                                    | E-mail do Sandro                                                | sim (PII) | ✔             | ✔                                  |
| `ENABLE_EXPERIMENTAL_COREPACK` | Build com o pnpm de `packageManager` (12.23.0)                   | `1`                                                             | não       | ✔             | ✔ (e Development)                  |
| `TRUST_PROXY` (opcional)       | IP real do cliente no rate limit                                 | padrão da função: `true`                                        | não       | —             | —                                  |
| `DB_POOL_MAX` (opcional)       | Conexões por instância da função                                 | padrão da função: `5`                                           | não       | —             | —                                  |
| `LOG_LEVEL` (opcional)         | Nível do pino                                                    | padrão `info`                                                   | não       | —             | —                                  |
| `NEON_*` (integração)          | Credenciais do **dono** criadas pela integração                  | Integração Neon, **só Development**, prefixo `NEON`             | sim       | **não**       | **não**                            |

**Nunca** definir na Vercel: `NODE_ENV` (o install pularia as devDependencies; a função já
assume `production`), `DATABASE_URL_MIGRATOR` (o runtime não precisa do dono), `PORT`.

### Locais (ignorados pelo git e pela Vercel; apague depois se quiser)

| Arquivo                 | Conteúdo                                                                                  | Usado por                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `.env.production.local` | `DATABASE_URL_MIGRATOR` (dono, URL **direta**, branch `main`) + `DATABASE_URL` (produção) | `pnpm db:migrate:prod`, `db:status:prod`, `db:verify:prod` |
| `.env.preview.local`    | o mesmo para o branch `preview` (senha da API **diferente**)                              | `pnpm db:migrate:preview`, `db:verify:preview`             |

Esses comandos leem **somente** o arquivo indicado (nem `.env` nem o ambiente do shell) e
recusam banco local, URL sem `sslmode`, migrador com `-pooler` e senha da API com menos de 24
caracteres.

## Passo a passo

### 0. Pré-requisitos [CLI]

```bash
npx vercel@latest --version        # ≥ 64.6 (flags --environment / --sensitive; `vercel curl`)
npx vercel@latest whoami           # login feito pelo usuário
git switch chore/deploy-vercel     # com as mudanças deste ADR commitadas
pnpm check                         # verde
```

> Se o projeto ficar ligado ao GitHub, **todo push** gera deploy (branch → Preview, `main` →
> Production). Configure as variáveis (passo 5) antes do primeiro push depois do link.

### 1. Criar e ligar o projeto [CLI]

```bash
npx vercel@latest link
#  Set up? Y · Scope: conta pessoal · Link to existing project? N · Nome: financas
#  Diretório: ./ · Modify settings? N  (o vercel.json define install/build/output/função)
#  Connect Git repository? Y (origin privado no GitHub)
```

**[Painel]** Se a Vercel pedir acesso ao repositório privado, instalar o app da Vercel no GitHub
com acesso ao repo. Em Project → Settings → **Build and Deployment**, conferir: Framework
"Other", Node.js **24.x** (o `engines` força), Root Directory vazio. **Functions**: Fluid compute
ligado (padrão em projetos novos) e região `gru1` (vem do `vercel.json`).

### 2. Banco no Neon [Painel]

1. Project → **Storage** → Create → **Neon** (Marketplace) → região **São Paulo
   (aws-sa-east-1)** → plano Free → nome `financas`.
2. **Connect Project**: ambientes **só Development**; **Create database branch for deployment:
   nenhum** (Preview Branching desligado); **Custom Prefix: `NEON`**.
3. Abrir no console do Neon → **Branches → New branch** `preview`, pai = branch de produção
   (`main`), **agora, com o banco vazio**. Em **Connect** do branch `preview`, papel
   `neondb_owner`, **Connection pooling desligado**: copiar a URL e colar **você mesmo** em
   `.env.preview.local` como `DATABASE_URL_MIGRATOR=<url>` (não colar no chat). Na mesma tela,
   ligar o pooling e anotar só o **host** com `-pooler` do branch `preview`.

### 3. Credenciais do dono (produção) [CLI]

```bash
npx vercel@latest env pull .env.neon.local --environment=development
grep -o '^NEON_[A-Z_]*' .env.neon.local      # confira os nomes (ex.: NEON_DATABASE_URL_UNPOOLED, NEON_PGHOST)
```

`NEON_DATABASE_URL_UNPOOLED` = dono, conexão direta, branch de produção. `NEON_PGHOST` = host
com pooler.

### 4. Migrar e criar o papel da API [CLI]

```bash
# Produção (branch main)
API_PW="$(openssl rand -hex 24)"                   # 48 caracteres, seguro para URL
set -a; . ./.env.neon.local; set +a
{
  printf 'DATABASE_URL_MIGRATOR=%s\n' "$NEON_DATABASE_URL_UNPOOLED"
  printf 'DATABASE_URL=postgresql://financas_api:%s@%s/neondb?sslmode=verify-full\n' "$API_PW" "$NEON_PGHOST"
} > .env.production.local
unset API_PW
pnpm db:migrate:prod      # 0000…0005 + "papel financas_api criado" (por SQL, NOBYPASSRLS)
pnpm db:status:prod       # tudo [x]
pnpm db:verify:prod       # "ok: papel financas_api sem SUPERUSER/BYPASSRLS, membro de financas_app, RLS ativo…"

# Preview (branch preview) — .env.preview.local já tem DATABASE_URL_MIGRATOR (passo 2.3)
printf 'DATABASE_URL=postgresql://financas_api:%s@%s/neondb?sslmode=verify-full\n' \
  "$(openssl rand -hex 24)" "<host-pooler-do-branch-preview>" >> .env.preview.local
pnpm db:migrate:preview && pnpm db:verify:preview
```

Confira que `NEON_DATABASE_URL_UNPOOLED` não tem `-pooler` no host (o comando recusa) e que o
nome do banco na URL é o mesmo (`neondb`); se a URL do Neon tiver `sslmode=require`, troque por
`verify-full` para silenciar o aviso do `pg`. **Não** rode `pnpm db:seed` (ele recusa host remoto).

### 5. Variáveis na Vercel [CLI]

Valores secretos entram por stdin (não ficam no histórico nem na lista de processos):

```bash
V="npx vercel@latest"
val() { grep "^$1=" "$2" | cut -d= -f2- | tr -d '\r\n'; }

printf '1' | $V env add ENABLE_EXPERIMENTAL_COREPACK --environment production,preview,development --no-sensitive --yes

# Production
val DATABASE_URL .env.production.local | $V env add DATABASE_URL --environment production --sensitive --yes
openssl rand -base64 32 | tr -d '\n' | $V env add BETTER_AUTH_SECRET --environment production --sensitive --yes
printf '%s' 'sandro@<dominio>' | $V env add SIGNUP_ALLOWLIST --environment production --sensitive --yes
# BETTER_AUTH_URL de produção: no passo 7, quando o domínio de produção for conhecido.

# Preview (sem BETTER_AUTH_URL)
val DATABASE_URL .env.preview.local | $V env add DATABASE_URL --environment preview --sensitive --yes
openssl rand -base64 32 | tr -d '\n' | $V env add BETTER_AUTH_SECRET --environment preview --sensitive --yes
printf '%s' 'sandro@<dominio>' | $V env add SIGNUP_ALLOWLIST --environment preview --sensitive --yes

$V env ls
```

### 6. Primeiro deploy (Preview) e smoke test [CLI]

```bash
URL="$(npx vercel@latest deploy)"        # sem --prod → Preview; imprime a URL do deployment
npx vercel@latest inspect "$URL" --logs   # build: pnpm 12.23.0, "bundle da função", "CSP ok"
C="npx vercel@latest curl --deployment $URL"   # passa pela Deployment Protection do Preview

$C /api/health                                    # {"status":"ok"}
$C /api/me -i            | head -1                # 401 (problem+json)
$C /api/openapi.json -o /dev/null -w '%{http_code}\n'   # 404 (produção não expõe OpenAPI)
$C /mcp -X POST -i | grep -i 'HTTP/\|www-authenticate'   # 401 + resource_metadata (Fase 4)
$C /.well-known/oauth-protected-resource/mcp          # {"resource":"<URL>/mcp",…}
$C /.well-known/oauth-authorization-server/api/auth  # issuer <URL>/api/auth + registration_endpoint
$C /entrar -I                                     # 200 text/html + content-security-policy
$C /assets/nao-existe.js -o /dev/null -w '%{http_code}\n'   # 404 (não cai na SPA)
$C /api/health -I | grep -i 'cache-control\|strict-transport\|x-content-type'
```

Rate limit com IP real (5 tentativas / 15 min por IP + e-mail → a 6ª é 429):

```bash
for i in 1 2 3 4 5 6; do
  $C /api/auth/sign-in/email -X POST -H 'content-type: application/json' -H "origin: $URL" \
    --data '{"email":"ninguem@exemplo.com","password":"senha-errada-123"}' -o /dev/null -w '%{http_code} '
done; echo                                        # esperado: 401 401 401 401 401 429
```

Depois, no branch `preview` (SQL Editor do Neon ou `docker compose exec -T postgres psql "<url
do dono>" -c "…"`): `select key from rate_limits where key like 'sign-in:%';` → a chave contém o
**seu IP público** (não `unknown`, `127.0.0.1` nem `10.x`).

**[Painel/navegador]** Abrir `$URL` (logado na Vercel): criar conta com o e-mail da allowlist →
dashboard; DevTools → Application → Cookies: `__Secure-financas.session_token` com **HttpOnly**,
**Secure**, **SameSite=Lax**, Path `/`; Console sem erro de CSP ao trocar tema/destaque; sair e
entrar de novo.

### 7. Produção [CLI]

1. Descobrir o domínio de produção (Project → Settings → Domains; normalmente
   `https://financas.vercel.app` ou com sufixo) e registrar:
   `printf '%s' 'https://<dominio-producao>' | npx vercel@latest env add BETTER_AUTH_URL --environment production --no-sensitive --yes`
2. Promover o Preview testado — **refaz o build** com as variáveis de Production:
   `npx vercel@latest promote "$URL" --yes` (ou `npx vercel@latest deploy --prod`).
3. Repetir o smoke em `https://<dominio-producao>` com `curl` comum (o domínio de produção não
   fica atrás da Deployment Protection padrão) e `pnpm db:verify:prod`.

### 8. Cadastro do Sandro [Painel/navegador]

`https://<dominio-producao>/criar-conta` com o e-mail de `SIGNUP_ALLOWLIST` (senha ≥ 10
caracteres). Para fechar de vez o cadastro, remova o e-mail (`vercel env rm SIGNUP_ALLOWLIST
production` + `vercel deploy --prod`): a Laura entra pelo **convite do casal**, que não depende
da allowlist.

## Checklist pós-deploy

- [ ] `GET /api/health` 200; `GET /api/me` sem cookie 401 problem+json; `/api/openapi.json` 404.
- [ ] Rotas da SPA (`/`, `/entrar`, `/preferencias`, recarregar com F5) devolvem o app; asset
      inexistente 404.
- [ ] Login funciona; cookie `__Secure-financas.session_token` HttpOnly + Secure + SameSite=Lax;
      logout invalida (voltar com o cookie antigo dá 401).
- [ ] POST com `Origin` de outro site → 403 (`invalid_origin`).
- [ ] Rate limit: 6ª tentativa de login errada → 429 com `Retry-After`; chave em `rate_limits`
      com o IP público real.
- [ ] RLS ativo — `pnpm db:verify:prod` "ok" e, no SQL Editor (branch de produção):

  ```sql
  -- papel da API: esperado rolsuper = f, rolbypassrls = f, membro_app = t
  select rolname, rolsuper, rolbypassrls,
         pg_has_role(rolname, 'financas_app', 'member') as membro_app
    from pg_roles where rolname = 'financas_api';
  -- nenhum papel privilegiado herdado (ex.: neon_superuser): esperado 0 linhas
  select r.rolname from pg_roles r
   where (r.rolsuper or r.rolbypassrls) and r.rolname <> 'financas_api'
     and pg_has_role('financas_api', r.oid, 'member');
  -- tabelas financeiras com RLS forçado: esperado t / t em todas
  select relname, relrowsecurity, relforcerowsecurity from pg_class
   where relname in ('transactions','categories','budgets','settlements',
                     'dashboard_layouts','personal_access_tokens');
  ```

- [ ] Headers: CSP/X-Frame-Options/HSTS nas páginas; `cache-control: no-store` em `/api/*`.
- [ ] Logs da função (`vercel logs <url>`) sem senha, token, cookie ou valores.
- [ ] Backup: restauração a um ponto no tempo habilitada no Neon. (`pnpm db:backup` usa o
      `pg_dump` 17 do container — o Neon novo é Postgres 18: use `PG_LOCAL=1` com cliente 18.)

## Fase 4 — MCP + OAuth (ADR 0021)

1. **Migração** `0006_oauth_provider` (tabelas OAuth) **antes** do deploy: `pnpm db:migrate:prod`
   (e `db:migrate:preview` se o Preview tiver banco) → `pnpm db:verify:prod`.
2. **Nenhuma variável nova**: o recurso OAuth é `BETTER_AUTH_URL` + `/mcp`. Com
   `BETTER_AUTH_URL=https://financas-familia-sena.vercel.app`, a URL do conector é
   `https://financas-familia-sena.vercel.app/mcp`. O `vercel.json` já reescreve `/mcp` e
   `/.well-known/*` para a função.
3. Smoke em produção (`curl` comum):
   - `curl -si -X POST https://financas-familia-sena.vercel.app/mcp | grep -i www-authenticate` →
     `resource_metadata="https://financas-familia-sena.vercel.app/.well-known/oauth-protected-resource/mcp"`;
   - os dois `/.well-known/…` acima → 200 JSON;
   - com token pessoal (Configurações → Tokens):
     `curl -s https://financas-familia-sena.vercel.app/mcp -H 'authorization: Bearer fin_pat_…' -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
     → 11 tools.
4. Conectar no claude.ai (skill `mcp-integration`) e conferir a conexão em Configurações →
   "Conexões do Claude" (ou `select client_id, scopes from oauth_consents` no Neon).

## Rotina

- **Mudança de schema**: migração compatível com o código atual → `pnpm db:migrate:preview`
  e `db:migrate:prod` → deploy. Remoções (contrair) num deploy seguinte. Instant Rollback
  (`vercel rollback`) **não** desfaz migração.
- **Reverter migração em produção** (raro):
  `pnpm --filter @repo/api exec tsx src/infra/db/cli.ts rollback 1 --env-from .env.production.local`.
- **Script anti-flash mudou** → o build falha em `check-csp`; rode `pnpm --filter @repo/web build
&& node scripts/check-csp.mjs --print` e atualize o hash em `vercel.json`.
