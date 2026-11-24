---
name: auth-security
description: Autenticação e segurança — Better Auth, sessões em cookie, argon2id, CSRF, rate limit, cadastro fechado, OAuth do conector MCP, tokens pessoais, autorização por AccessScope e checklist OWASP. Use ao mexer em login, cadastro, sessão, tokens, permissões ou qualquer rota exposta.
---

# Auth & security

## Sessão

- Better Auth, cookie `httpOnly`, `secure` (prod), `sameSite=lax`, `path=/`.
- Mesma origem web/API (ADR 0016) — sem CORS com credenciais.
- CSRF: verificação de `Origin`/`Referer` em métodos não seguros + `sameSite`; API só aceita
  `application/json` em mutações.
- Expiração da sessão com renovação deslizante; logout invalida no servidor.

## Senhas

- **argon2id** (`@node-rs/argon2`), parâmetros OWASP (m=19 MiB, t=2, p=1) ou mais.
- Mínimo 10 caracteres; sem regras de composição; checagem contra senhas comuns.
- Mensagens de erro genéricas ("e-mail ou senha inválidos").

## Rate limit

Armazenado no banco (serverless). Login: 5 tentativas/15 min por IP + e-mail. Também em
cadastro, aceite de convite, criação de token e `/mcp`.

## Cadastro fechado

Sign-up só se o e-mail estiver em `SIGNUP_ALLOWLIST` **ou** houver convite de casal válido para
ele. Convite: token aleatório (256 bits) guardado como hash, expira em 7 dias, uso único.

## Tokens pessoais (MCP — Claude Code/Desktop)

- Formato `fin_pat_<prefixo8>_<segredo>`; guardar `sha256(segredo)`, prefixo, escopos,
  `last_used_at`, `revoked_at`. Mostrar só uma vez. Comparação em tempo constante.

## OAuth (conector claude.ai / celular)

Plugin OAuth/MCP do Better Auth; tokens de acesso curtos, refresh rotativo; consentimento
mostra o que o Claude poderá fazer; revogável em Configurações.

## Autorização

- `AccessScope` derivado da sessão/token em um único ponto (hook do Fastify).
- Recurso fora do scope → 404. Escrita no casal exige ser membro.
- Toda rota nova tem teste de isolamento (outro usuário, outro casal, sem sessão).

## Checklist OWASP (revisar a cada feature)

- [ ] A01 Controle de acesso: scope + RLS + teste de isolamento
- [ ] A02 Criptografia: segredos só em env; hashes corretos; HTTPS
- [ ] A03 Injeção: só queries parametrizadas (Drizzle); Zod nas bordas
- [ ] A04 Design: regras de privacidade do casal respeitadas
- [ ] A05 Configuração: headers de segurança (`@fastify/helmet`), sem stack em produção
- [ ] A07 Autenticação: rate limit, mensagens genéricas, sessão invalidada no logout
- [ ] A09 Logs: sem senha/token/valores pessoais em log
