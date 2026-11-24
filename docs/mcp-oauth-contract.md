# Contrato front ↔ API — autorização OAuth do Claude (Fase 4)

Status: **estável** para a Fase 4 (ADR 0021). Schemas Zod em `@repo/shared` (`oauth.ts`):
`oauthRequestSchema`, `oauthDecisionBodySchema`, `oauthDecisionResponseSchema`,
`oauthConnectionSchema`, `listOAuthConnectionsResponseSchema`, `OAUTH_SCOPE_LABELS`.

## Visão geral do fluxo

```
claude.ai ──► GET /api/auth/oauth2/authorize?client_id…&code_challenge…   (Better Auth)
                │  302
                ▼
          GET /api/oauth/pending?<consulta assinada>   (API: guarda o pedido, 10 min)
                │  302
                ▼
          /autorizar?pedido=<id>                       (FRONT — rota nova)
                │  sem sessão → /entrar?redirect=%2Fautorizar%3Fpedido%3D<id>  (guarda já existente)
                │  com sessão ↓
                ▼
          GET  /api/oauth/requests/<id>                → dados para a tela de consentimento
          POST /api/oauth/requests/<id>/decision       → { redirectUrl }
                │  window.location.assign(redirectUrl)
                ▼
          https://claude.ai/api/mcp/auth_callback?code=…&state=…&iss=…   (fim; Claude troca o código)
```

O front **não** fala com `/api/auth/oauth2/*` nem precisa do plugin cliente do Better Auth: o
pedido assinado fica guardado na API e o front só lida com um id opaco (`pedido`).

Se o usuário já tiver aprovado o mesmo cliente antes e estiver logado, o Better Auth pula a tela
e devolve o código direto para o Claude (reconexão sem cliques).

## 1. Rota do front `/autorizar`

- **Query**: `pedido` (string opaca, `^[A-Za-z0-9_-]{16,64}$`). Nenhum outro parâmetro.
- **Atrás da guarda de sessão** (como `/` e `/preferencias`): sem sessão, a guarda existente
  manda para `/entrar?redirect=/autorizar?pedido=<id>`; depois do login volta para cá. O
  cadastro (`/criar-conta`) também deve respeitar o `redirect` se o front já fizer isso.
- `pedido` ausente/ inválido → estado de erro (ver "Erros").
- Layout: tela simples centralizada (estilo das telas de auth), **sem** o app shell completo —
  é uma página de passagem. Título sugerido: "Conectar o Claude ao Finanças".

### Dados para a tela — `GET /api/oauth/requests/:id`

Sessão obrigatória (cookie). Resposta `200` (`oauthRequestSchema`):

```jsonc
{
  "id": "Zk3…",
  "client": {
    "id": "a1B2c3…", // client_id (não exibir, só para depuração)
    "name": "Claude", // INFORMADO PELO PRÓPRIO CLIENTE (pode ser null)
    "uri": "https://claude.ai", // informado pelo cliente; pode ser null
  },
  "redirect": {
    "host": "claude.ai", // SEMPRE exibir: é para onde a resposta vai (com a porta no loopback: "localhost:33418")
    "kind": "claude", // "claude" (claude.ai/celular/Desktop) | "loopback" (Claude Code/app local)
  },
  "scopes": [
    {
      "scope": "mcp:read",
      "label": "Ver seus lançamentos, categorias, orçamentos e resumos (pessoais e do casal)",
      "required": true,
    },
    {
      "scope": "mcp:write",
      "label": "Lançar, alterar e excluir lançamentos, definir orçamentos e registrar acertos",
      "required": false,
    },
    {
      "scope": "offline_access",
      "label": "Continuar conectado sem pedir login de novo, até você desconectar",
      "required": true,
    },
  ],
  "user": { "displayName": "Sandro", "email": "sandro@exemplo.com" }, // conta que vai autorizar
  "expiresAt": "2026-11-24T18:40:00.000Z", // depois disso o pedido some (refazer pelo Claude)
}
```

O que exibir:

1. "**<client.name ?? 'Um aplicativo'>** quer acessar sua conta do Finanças" — deixar claro que
   o nome é declarado pelo aplicativo (ex.: texto menor "nome informado pelo aplicativo").
   **Não** usar `logo_uri`; não renderizar `client.uri` como link se não começar com `https:`.
2. "A resposta será enviada para **<redirect.host>**". Se `redirect.kind === 'loopback'`,
   mostrar aviso: "Este pedido vem de um programa no seu computador (Claude Code). Só continue
   se foi você quem iniciou a conexão agora."
3. Conta: "Entrando como <user.displayName> (<user.email>)" + link "Não é você? Sair"
   (sign-out e volta para `/autorizar?pedido=<id>`, que cai no login).
4. Lista de permissões com os `label` (em pt-BR, vindos da API). `mcp:write` vem com um
   **checkbox marcado** "Permitir lançar e alterar" (`required: false`); desmarcado = só leitura.
   Os itens `required: true` são só texto.
5. Texto de privacidade: "O Claude vê só o que você vê no painel: seus lançamentos pessoais e os
   do casal. Você pode desconectar a qualquer momento em Configurações → Conexões do Claude."
6. Botões: **"Permitir"** (primário) e **"Cancelar"** (secundário).

### Decisão — `POST /api/oauth/requests/:id/decision`

Sessão + `Origin` da própria origem (como toda mutação), `Content-Type: application/json`.

```jsonc
// corpo (oauthDecisionBodySchema)
{ "accept": true, "allowWrite": true }   // Permitir (allowWrite = checkbox; padrão true)
{ "accept": false }                      // Cancelar
```

Resposta `200` (`oauthDecisionResponseSchema`): `{ "redirectUrl": "https://claude.ai/api/mcp/auth_callback?code=…" }`.
O front faz `window.location.assign(redirectUrl)` (navegação de página inteira — **não** usar o
router). Em `accept: false` a URL leva o erro `access_denied` de volta ao Claude.
Enquanto a chamada está em andamento, desabilitar os botões (o pedido é de uso único).

### Erros (problem+json, `code`)

| Status | `code`                    | Quando                                            | UI sugerida                                                                 |
| ------ | ------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------- |
| 401    | `unauthenticated`         | sem sessão                                        | a guarda já leva ao login                                                   |
| 404    | `oauth_request_not_found` | pedido inexistente, expirado (10 min) ou já usado | "Este pedido de conexão expirou. Volte ao Claude e tente conectar de novo." |
| 400    | `oauth_request_invalid`   | assinatura inválida, cliente desativado/removido  | mesma mensagem acima                                                        |
| 403    | `invalid_origin`          | Origin errado                                     | erro genérico                                                               |
| 429    | `too_many_requests`       | rate limit                                        | "Muitas tentativas. Tente em alguns minutos."                               |

## 2. Configurações → "Conexões do Claude"

Lista de conexões OAuth ativas (uma por aplicativo autorizado). Tokens pessoais (`fin_pat_…`)
continuam na seção de tokens já existente (`/api/me/tokens`). Ambas as rotas são **só com
sessão** (token pessoal recebe 403 `session_required`).

### `GET /api/oauth/connections`

`200` (`listOAuthConnectionsResponseSchema`):

```jsonc
{
  "items": [
    {
      "id": "0193…", // uuid — usar no DELETE
      "clientName": "Claude", // informado pelo cliente; null → "Aplicativo sem nome"
      "redirectHost": "claude.ai", // exibir junto do nome
      "kind": "claude", // "claude" | "loopback" (Claude Code)
      "scopes": ["read", "write"], // "read" sempre; "write" se pode lançar/alterar
      "connectedAt": "2026-11-24T18:31:00.000Z", // aprovação (ou última reaprovação)
      "lastUsedAt": "2026-11-24T19:02:00.000Z", // último token emitido (≈ última atividade); pode ser null
    },
  ],
}
```

Sugestão de linha: "**Claude** · claude.ai · Pode lançar e alterar · Conectado em 24/11 ·
Último uso há 5 min" + botão "Desconectar". Lista vazia: "Nenhuma conexão. Para conectar,
adicione o conector no Claude (Configurações → Conectores) com a URL
`<origem>/mcp`." (mostrar a URL com botão de copiar).

### `DELETE /api/oauth/connections/:id`

Sessão + `Origin`. `204` sem corpo. Revoga **na hora**: apaga o consentimento e invalida todos
os tokens de acesso e de atualização daquele aplicativo para este usuário (o Claude passa a
receber 401 e pede para conectar de novo). Conexão de outro usuário ou inexistente → `404`
(`not_found`). Confirmação na UI: "Desconectar o Claude? Ele deixa de ver e lançar seus dados
até você conectar de novo."

## 3. O que o front **não** precisa fazer

- Nada de PKCE, `state`, `client_id`, `redirect_uri` ou tokens: tudo fica entre o Claude e a API.
- Nenhuma mudança no `vercel.json`/CSP: `/autorizar` é rota da SPA; o redirecionamento final é
  navegação de página (não formulário), não afetada por `form-action`.
- O fluxo OAuth não muda o login: `/entrar` continua chamando `/api/auth/sign-in/email` como hoje.

## 4. Para testar localmente (front)

MSW: mockar `GET /api/oauth/requests/:id` com o JSON acima (e 404), `POST …/decision` devolvendo
`{ redirectUrl: 'https://claude.ai/api/mcp/auth_callback?code=x&state=y' }` (no teste, espione
`window.location.assign`), `GET /api/oauth/connections` e `DELETE /api/oauth/connections/:id`.
Ponta a ponta com a API local: `POST /api/auth/oauth2/register` com
`redirect_uris: ["http://localhost:9999/callback"]` e depois abrir
`/api/auth/oauth2/authorize?response_type=code&client_id=…&redirect_uri=http://localhost:9999/callback&scope=mcp:read%20mcp:write%20offline_access&code_challenge=…&code_challenge_method=S256&state=x&resource=http://localhost:5173/mcp`.
