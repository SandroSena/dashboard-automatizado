# 0004 — Better Auth com argon2id

**Status:** Aceito · 2026-11-24

## Contexto

Precisamos de e-mail + senha, sessão em cookie httpOnly/secure/sameSite, CSRF, rate limit no login
e, para o MCP remoto, um servidor OAuth (ADR 0005). Implementar tudo à mão aumenta risco.

## Decisão

Better Auth com adapter Drizzle:

- Hash de senha **substituído por argon2id** (`@node-rs/argon2`) — o padrão da lib é scrypt.
- Cookie `httpOnly`, `secure`, `sameSite=lax`; verificação de `Origin` em mutações (CSRF).
- Rate limit com **armazenamento no banco** (serverless tem várias instâncias; memória não serve).
- **Cadastro fechado**: hook antes do sign-up valida o e-mail contra `SIGNUP_ALLOWLIST` ou
  contra um convite de casal válido.
- Plugin OAuth/MCP do Better Auth para o conector remoto do Claude.

## Consequências

- Tabelas de auth geradas pela CLI do Better Auth, versionadas como migrações nossas.
- Recuperação de senha no v1 é feita pelo administrador (sem provedor de e-mail).
