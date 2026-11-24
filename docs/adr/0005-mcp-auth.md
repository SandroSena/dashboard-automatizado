# 0005 — Autenticação do MCP: OAuth (claude.ai/celular) + token pessoal (Claude Code/Desktop)

**Status:** Aceito · 2026-11-24

## Contexto

O usuário quer lançar gastos pelo app do Claude no celular. Conectores remotos do claude.ai
autenticam via **OAuth 2.1**, não aceitam colar um token em header. Já Claude Code/Desktop
aceitam header `Authorization: Bearer`.

## Decisão

Dois caminhos, mesmo resultado (um `userId` autenticado → `AccessScope`):

1. **OAuth** pelo plugin do Better Auth: o usuário adiciona o conector em claude.ai e faz login
   com e-mail/senha do dashboard; o conector passa a valer também no app do celular.
2. **Token pessoal** `fin_pat_<prefixo>_<segredo 256 bits>` gerado em Configurações:
   - guardado como **SHA-256** (segredo aleatório de alta entropia não precisa de argon2; o hash
     determinístico permite busca direta), com prefixo visível, `last_used_at`, `revoked_at`;
   - escopos `read` / `write`; mostrado uma única vez.

## Consequências

- Tools do MCP não sabem qual caminho autenticou; recebem o mesmo `AccessScope`.
- Revogação imediata dos dois tipos pela tela de Configurações.
