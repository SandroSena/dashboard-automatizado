# 0016 — Mesma origem para web e API

**Status:** Aceito · 2026-11-24

## Contexto

`*.vercel.app` está na Public Suffix List: `app-x.vercel.app` e `api-x.vercel.app` seriam sites
**diferentes**, quebrando cookies `sameSite` e exigindo CORS com credenciais.

## Decisão

Web e API servidas na **mesma origem**: a API responde em `/api/*` (e `/mcp`, rotas OAuth em
`/api/auth/*` e `/.well-known/*`). Em produção via configuração de rotas da Vercel; em dev via
proxy do Vite (`/api` → `localhost:3000`). Domínio próprio pode ser adicionado depois sem mudança
de código.

## Consequências

- Cookies `sameSite=lax` funcionam sem CORS; superfície de CSRF reduzida.
