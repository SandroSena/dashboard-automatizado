# 0021 — Servidor MCP remoto + OAuth 2.1 para o conector do Claude

**Status:** Proposto · 2026-11-24 (implementa 0005 e 0013; complementa 0019 e 0020)

## Contexto

O usuário adiciona em claude.ai um conector personalizado com a URL
`https://financas-familia-sena.vercel.app/mcp`, faz login com o e-mail/senha do Finanças e passa
a lançar pelo app do Claude no celular ("gastei 45 no iFood ontem"). Claude Code/Desktop usam
token pessoal (`Authorization: Bearer fin_pat_…`). Pesquisa feita em 2026-11-24:

**Requisitos do Claude para conectores remotos**
([Authentication for connectors](https://claude.com/docs/connectors/building/authentication),
[Get started with custom connectors](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)):

- O sign-in começa com **401** + `WWW-Authenticate: Bearer resource_metadata="…"` (RFC 9728);
  o `resource` do documento precisa ser **exatamente** a URL digitada; o Claude usa só o 1º
  `authorization_servers`; o servidor de autorização publica RFC 8414.
- Registro do cliente: **DCR** (RFC 7591, `registration_endpoint`) ou **CIMD** (só se a metadata
  anunciar `client_id_metadata_document_supported: true` **e** `none` em
  `token_endpoint_auth_methods_supported`; senão cai em DCR). DCR registra cliente **público**.
- **PKCE S256** em toda autorização (`code_challenge_methods_supported: ["S256"]`); escopos vêm
  do `scope` do 401 ou de `scopes_supported`; `offline_access` é acrescentado se a metadata do AS
  listá-lo (refresh token).
- Callbacks: `https://claude.ai/api/mcp/auth_callback` (web, Desktop, celular, Cowork) e loopback
  `http://localhost:<porta>/callback` / `127.0.0.1` (Claude Code), porta variável.
- `/token` aceita `application/x-www-form-urlencoded`; refresh inválido → `invalid_grant`;
  **rotacionar** refresh de cliente público; responder em < 10 s (refresh < 30 s). Tráfego vem
  de `160.79.104.0/21`, porta 443.

**SDK MCP** — `@modelcontextprotocol/sdk` 1.x virou legado; a linha estável é a **v2**
(`@modelcontextprotocol/server`/`client` **2.4.0**, spec 2026-07-28 —
[Serve over HTTP](https://ts.sdk.modelcontextprotocol.io/v2/serving/http),
[Require authorization](https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization),
[Protocol versions](https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions),
[Support legacy clients](https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients),
[Test a server](https://ts.sdk.modelcontextprotocol.io/v2/testing)). `createMcpHandler(factory)`
é um `fetch(Request) → Response` **stateless** (instância nova por requisição), atende clientes
2025 (`initialize`) e 2026-07-28 (`server/discover`) pelo mesmo factory e **não** verifica token
(o `authInfo` é repassado por quem monta). Peer: `zod ^4.2` (temos 4.6.7); TS ≥ 6 com
`types: ["node"]` (já usamos).

**Better Auth 1.7.28** — `oidcProvider`/`mcp` antigos saíram do core. Hoje:
`@better-auth/oauth-provider` (OAuth 2.1 + OIDC; PKCE S256 obrigatório; refresh rotativo com
detecção de replay; DCR opcional; RFC 8707; consentimento por página própria —
[OAuth 2.1 Provider](https://www.better-auth.com/docs/plugins/oauth-provider),
[Sign-in and consent](https://www.better-auth.com/docs/plugins/oauth-provider/sign-in-flow),
[Tokens](https://www.better-auth.com/docs/plugins/oauth-provider/tokens)) e
`@better-auth/mcp`, um invólucro dele que **exige o plugin JWT**, recomenda **CIMD** (DCR só
opt-in) e `legacy: "reject"` no SDK ([MCP plugin](https://www.better-auth.com/docs/plugins/mcp)).
Peers do oauth-provider 1.7.28: `better-auth ^1.7.28`, `@better-auth/core ^1.7.28`,
`better-call ~1.4.5` (1.4.6 instalado), `@better-auth/utils ^0.4.2 || ^0.5.0` (0.5.1),
`@better-fetch/fetch 1.3.3` — todos satisfeitos. Publicado hoje: entrou em
`minimumReleaseAgeExclude`.

## Decisão

1. **Provedor**: `@better-auth/oauth-provider@1.7.28` direto (não o `@better-auth/mcp`), com
   `disableJwtPlugin: true` → **access tokens opacos** (prefixo `fin_oat_`, 15 min) e refresh
   opaco rotativo (`fin_ort_`, 30 dias, janela de retentativa de 10 s), ambos guardados só como
   **SHA-256** (`storeTokens.hash`). Motivos: (a) revogação **imediata** (JWT só expira; o plugin
   não revoga JWT de acesso), (b) sem chaves JWKS para gerir/rotacionar, (c) o `@better-auth/mcp`
   empurra `legacy: "reject"` — o claude.ai fala o protocolo 2025 hoje — e CIMD, que pediria
   buscar documentos remotos na função (SSRF) sem ganho para um app de 2 usuários. Escopos:
   `mcp:read`, `mcp:write`, `offline_access` (sem OpenID). `clientPrivileges`/`resourcePrivileges`
   negam tudo; a ponte `/api/auth/*` só expõe `oauth2/{authorize,token,register,revoke}`
   (o resto do plugin → 404) e repassa erros OAuth no formato RFC 6749 (não problem+json).
2. **Registro dinâmico aberto, mas restrito**: `allowUnauthenticatedClientRegistration` (o Claude
   precisa), **só** com redirect URIs `https://claude.ai/api/mcp/auth_callback` (ou `claude.com`) e
   loopback `http://localhost|127.0.0.1|[::1]` (hook `before` em `/oauth2/register`); rate limit
   20/h por IP. Assim um site qualquer não registra "Claude" para receber códigos. Cliente vira
   público (`none`) e tem PKCE obrigatório. Recurso único `<origem>/mcp` vinculado por padrão
   (`enforcePerClientResources`); `authorize` sem `resource` recebe o `/mcp` (RFC 8707 §2 permite
   padrão — evita token sem audiência).
3. **Login e consentimento no front**: `loginPage` = `consentPage` = `GET /api/oauth/pending`
   (nossa rota) — valida a consulta assinada, guarda-a 10 min em `verifications` (só o hash do
   id) e redireciona para `/autorizar?pedido=<id>`. O front usa a guarda de sessão existente
   (`/entrar?redirect=…`) e as rotas `GET /api/oauth/requests/:id` e
   `POST /api/oauth/requests/:id/decision` (sessão + Origin; uso único), que chamam
   `auth.api.oauth2Consent` com o cookie. Contrato em `docs/mcp-oauth-contract.md`. A tela mostra
   o nome **declarado** pelo cliente, o host do redirect e os escopos em pt-BR; "Permitir lançar e
   alterar" desmarcado = conexão só de leitura.
4. **Conexões**: `GET /api/oauth/connections` e `DELETE /api/oauth/connections/:id` (só sessão)
   — revogar apaga consentimento e tokens de acesso e marca os refresh como revogados (o Claude
   recebe 401 na hora; refresh → `invalid_grant`). Excluir conta apaga tudo de OAuth da pessoa.
5. **`/mcp`** (`POST`/`GET`/`DELETE`, fora de `/api`, já reescrito pela Vercel — ADR 0020): a rota
   autentica sozinha (`config.ownAuth`): `fin_pat_…` → `AuthenticatePersonalToken`; `fin_oat_…` →
   `AuthenticateOAuthToken` (hash, validade, revogação, **audiência = `<origem>/mcp`**, cliente
   ativo, conta não excluída, sessão de origem viva) → `AccessScope` (`resolveAccessScope`, mesmo
   do HTTP) → `createMcpHttpHandler` do `@repo/mcp` com `responseMode: 'json'` (sem SSE, cabe na
   função) e `legacy` padrão (stateless; GET/DELETE → 405). Sem token → 401 com
   `WWW-Authenticate: Bearer resource_metadata="<origem>/.well-known/oauth-protected-resource/mcp",
scope="mcp:read mcp:write"`; token inválido → 401 `invalid_token`; sem `mcp:read` → 403
   `insufficient_scope`. `Origin` de outro site → 403 (DNS rebinding). Cabeçalhos repassados ao
   SDK menos credenciais (o SDK 2026 usa `mcp-method`/`mcp-name`).
6. **Descoberta**: `/.well-known/oauth-protected-resource[/mcp]` (nosso JSON: `resource`,
   `authorization_servers: ["<origem>/api/auth"]`, `scopes_supported`) e
   `/.well-known/oauth-authorization-server[/api/auth]` (`oauthProviderAuthServerMetadata`).
7. **Rate limit no banco** (pendência da parte 2): tokens inválidos/expirados 30 por 15 min por IP
   (depois 429 sem consultar tokens — vale também para `Bearer` em `/api/*`, via
   `RateLimitPeek.isBlocked`); `/mcp` autenticado 120/min por usuário; decisões de consentimento
   20/10 min por usuário; endpoints OAuth com regras do Better Auth por IP.
8. **Tools** (`@repo/mcp`): `createMcpServer(ctx)` com 11 tools (add/list/update/delete/search de
   lançamentos, get_summary, list_categories, set_budget, list_households,
   get_household_balance, register_settlement — 14 desde a Fase 5, com
   create/rename/delete_category só para categorias pessoais), descrições pt-BR com "hoje" (São Paulo) no
   texto, schemas com primitivos de `@repo/shared`. A API injeta um `FinanceBackend` que chama os
   **mesmos casos de uso** das rotas com o scope do token, valida com os schemas do contrato e
   converte erros de domínio em mensagens acionáveis (`McpUserError`). Nome de categoria/membro/
   casal é resolvido no pacote (sem chute: ambíguo/inexistente → erro listando opções). Escopo
   `read` → tools de escrita respondem com instrução para reconectar. Logs: só nome da tool e tipo
   do erro.
9. **Tabelas** (migração `0006_oauth_provider`, reversível): `oauth_clients`, `oauth_resources`,
   `oauth_client_resources`, `oauth_access_tokens`, `oauth_refresh_tokens`, `oauth_consents`,
   `oauth_client_assertions`. **Sem RLS**, como `sessions`/`accounts`: o Better Auth opera sem
   `app.user_id` e nada financeiro mora ali; as consultas próprias filtram por `user_id`.

## Consequências

- Mesmo isolamento no HTTP e no MCP (testes `mcp-isolation`/`mcp-oauth` com Postgres real e o
  cliente oficial do SDK). Uma regra nova de negócio só existe no caso de uso.
- Sem variáveis novas: o recurso deriva de `BETTER_AUTH_URL` (`<origem>/mcp`). Trocar o domínio
  muda o recurso — conexões antigas precisam reconectar.
- DCR cria um cliente por conexão do Claude (poucos usuários: ok). Sem limpeza automática de
  tokens expirados/clientes órfãos — se crescer, um job de limpeza por `expires_at`.
- Access token de 15 min + refresh de 30 dias deslizante: a conexão dura enquanto o Claude usar;
  logout do site **não** derruba a conexão (é `offline_access`); desconectar é em Configurações.
- Atualizar Better Auth/SDK: rodar `test:integration` (o fluxo depende de detalhes do plugin —
  assinatura da consulta, `oauth2Consent`, formato dos tokens).

## Adendo (2026-11-24) — correções pós-Fase 3

10. **Origin nos endpoints máquina a máquina**: o Better Auth valida `Origin` em todo POST **com
    cookie** (`MISSING_OR_NULL_ORIGIN`). `/oauth2/{token,register,revoke}` não usam sessão
    (protegidos por PKCE, autenticação do cliente e allowlist de redirect URIs), então a ponte
    `/api/auth/*` **descarta o cookie** nesses três caminhos — chamadas do backend do Claude sem
    `Origin` funcionam mesmo se algum cookie vier junto. Rotas de sessão continuam exigindo
    `Origin`; `/mcp` só recusa `Origin` presente e diferente; `/.well-known/*` é público.
11. **CIMD** (`@better-auth/cimd@1.7.28`, perfil `mcp-2026-07-28`): a opção padrão do claude.ai
    ("Use Claude's published identity") funciona. A metadata anuncia
    `client_id_metadata_document_supported`. Proteções: só `client_id` HTTPS em `claude.ai`/
    `claude.com` (sem porta/query/credenciais — `isAllowedClientMetadataUrl`; outros hosts nem são
    buscados); transporte de Node do plugin (DNS resolvido uma vez, IPs especiais/privados
    recusados, conexão fixada no IP aprovado, sem redirects, timeout e limite de tamanho do
    plugin); cache de até 200 documentos; orçamento de buscas (30/min, 20/min por origem, 4
    simultâneas). As redirect URIs do documento ainda passam pela classificação da tela
    (Claude/loopback). DCR continua habilitado (Claude Code e quem escolher "Registrar
    automaticamente").
12. `redirect.host`/`redirectHost` passam a incluir a porta (`localhost:33418`) — o aviso de
    loopback fica claro; para o claude.ai nada muda.
