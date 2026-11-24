# 0006 — Isolamento em duas camadas: AccessScope + Row-Level Security

**Status:** Aceito · 2026-11-24

## Contexto

Regra inegociável: transações pessoais nunca aparecem para outro usuário — nem em totais,
agregações ou MCP. Um único `WHERE` esquecido seria um vazamento.

## Decisão

1. **Aplicação**: cada request resolve um `AccessScope { userId, householdIds[] }` a partir da
   sessão/token. Repositórios exigem o scope como parâmetro obrigatório; ids de dono vindos do
   cliente são ignorados.
2. **Banco (defesa em profundidade)**: RLS habilitado (`FORCE ROW LEVEL SECURITY`) nas tabelas
   financeiras. Cada request roda numa transação que executa
   `select set_config('app.user_id', $1, true)` (escopo local à transação, compatível com pooler
   em modo transação do Neon). Políticas: `owner_id = app.user_id` **ou** `household_id` em que o
   usuário é membro. A API conecta com um papel sem `BYPASSRLS`; migrações usam outro papel.
3. **Testes de isolamento** obrigatórios (ADR 0014): usuário A nunca lê/altera/agrega dados de B,
   inclusive pelo MCP; métricas do casal só consideram linhas com `household_id`.

## Consequências

- Uma transação por request (custo pequeno).
- Agregações do dashboard também passam pelo RLS — vazamento exigiria dois erros independentes.
