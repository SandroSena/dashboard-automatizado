# 0018 — Runner de migrações próprio e schema do Better Auth escrito no Drizzle

**Status:** Proposto · 2026-11-24 (complementa 0003 e 0004)

## Contexto

- ADR 0003 pede migrações SQL versionadas **com down**; o `drizzle-kit migrate` não tem down
  nem detecta migração aplicada que foi editada.
- ADR 0004 diz que as tabelas de auth seriam "geradas pela CLI do Better Auth". A CLI gera nomes
  singulares/camelCase (`user`, `emailVerified`) e um campo `name`, enquanto o projeto usa
  plural/snake_case e precisa de `display_name NOT NULL` (saudação).
- RLS precisa de um papel de aplicação separado do dono (ADR 0006), criado de forma repetível em
  dev, teste e Neon.

## Decisão

1. **Schema de auth escrito à mão** em `apps/api/src/infra/db/schema/auth.ts` (tabelas
   `users`, `sessions`, `accounts`, `verifications`, `rate_limits`), mapeado no adapter Drizzle
   (`schema: { user: users, … }`) e com `user.fields.name = 'displayName'` → coluna
   `display_name`. Campo ausente faz o adapter falhar na primeira consulta (coberto pelos testes de integração); plugins futuros (OAuth/MCP, Fase 4)
   entram como nova migração gerada a partir de tabelas Drizzle equivalentes.
2. **Runner próprio** (`migrator.ts`): lê `meta/_journal.json` do drizzle-kit, aplica cada _up_
   numa transação (ou statement a statement com `-- migrate:no-transaction`), registra tag +
   SHA-256 em `app_migrations.applied` (fora de `public`, invisível à API) e reverte com
   `migrations/down/<tag>.sql`. Migração sem down ou aplicada-e-editada é erro.
3. **Papéis**: a migração `0001_rls` cria `financas_app` (NOLOGIN, sem BYPASSRLS) com DML em
   `public`; `db:migrate` garante que o usuário de `DATABASE_URL` exista, não tenha
   SUPERUSER/BYPASSRLS e seja membro de `financas_app`.
4. RLS com `FORCE` nas tabelas financeiras e em `dashboard_layouts`; `households`,
   `household_members` e `household_invites` têm RLS **sem** `FORCE`, porque as funções
   `SECURITY DEFINER` (`app.user_household_ids()`, `app.can_join_household()`) precisam lê-las
   como dono sem recursão. A API continua sujeita às políticas nas três.

## Consequências

- `drizzle-kit migrate`/`push` **não** devem ser usados.
- O teste de integração reverte e reaplica todas as migrações a cada execução (os downs são
  exercitados sempre).
- Em Neon, o papel da API pode ser criado no console; o runner só concede a associação.
