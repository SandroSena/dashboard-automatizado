---
name: database
description: Conhecimento de DBA do projeto — convenções de nomes, modelagem PostgreSQL, constraints, índices para as consultas do dashboard, migrações seguras e reversíveis com Drizzle, RLS e isolamento por usuário/casal, seed pt-BR e backup/restore. Use em QUALQUER mudança de schema, consulta nova de agregação ou operação de banco.
---

# Database

## Convenções

- Tabelas no plural, `snake_case` (`transactions`, `household_members`); colunas `snake_case`.
- PK `id uuid` (v7, gerado na aplicação). FKs `<entidade>_id`.
- `created_at`, `updated_at timestamptz not null default now()`.
- Dinheiro: `amount_cents bigint not null check (amount_cents > 0)`; tipo define o sinal.
- Datas de transação: `occurred_on date not null`.
- Enums via `text` + CHECK (mais fácil de evoluir que `enum` nativo).
- Nomes de constraints explícitos: `transactions_owner_xor_household_chk`, `…_fk`, `…_idx`.

## Isolamento (inegociável)

Toda tabela financeira (`transactions`, `categories`, `budgets`, …):

```sql
owner_id uuid references users(id) on delete cascade,
household_id uuid references households(id) on delete cascade,
constraint <t>_owner_xor_household_chk check ((owner_id is null) <> (household_id is null))
```

- RLS: `alter table … enable row level security; alter table … force row level security;`
  Política: `owner_id = current_setting('app.user_id')::uuid or household_id in (select
household_id from household_members where user_id = current_setting('app.user_id')::uuid)`.
- `set_config('app.user_id', $1, true)` no início de cada transação de request.
- A API usa papel sem `BYPASSRLS`; migrações usam papel de dono.
- Casal: `transactions` com `household_id` exigem `type = 'expense'` e `paid_by_user_id`
  (CHECK).

## Índices (pensados nas consultas do dashboard)

- `transactions (owner_id, occurred_on desc)` e `(household_id, occurred_on desc)` — parciais
  (`where owner_id is not null` / `where household_id is not null`).
- `(…, category_id, occurred_on)` para soma por categoria no período.
- `(household_id, paid_by_user_id, occurred_on)` para gastos por pessoa e saldo.
- Busca por descrição: `pg_trgm` GIN em `description` quando a busca for implementada.
- Rode `EXPLAIN ANALYZE` nas consultas de agregação novas com dados de seed realistas.

## Migrações

1. Alterar o schema Drizzle → `drizzle-kit generate` → **revisar o SQL gerado**.
2. Toda migração tem _down_ correspondente (`migrations/down/NNNN_*.sql`).
3. **Nunca editar migração já aplicada** (em qualquer ambiente). Corrigir = nova migração.
4. Mudanças perigosas em etapas: adicionar coluna nullable → backfill → `set not null`;
   renomear = adicionar nova + copiar + remover depois. Índices grandes `concurrently`.
5. RLS/funções/políticas em migrações SQL manuais.

## Seed

Categorias padrão pt-BR com `system_key` estável: Mercado (`groceries`), Restaurantes e delivery
(`restaurants`), Transporte (`transport`), Moradia (`housing`), Contas da casa (`utilities`),
Saúde (`health`), Educação (`education`), Lazer (`leisure`), Compras (`shopping`), Assinaturas
(`subscriptions`), Pets (`pets`), Viagem (`travel`), Presentes (`gifts`), Outros (`other`).
Receitas: Salário (`salary`), Freelance (`freelance`), Rendimentos (`investment_income`),
Reembolso (`refund`), Outras receitas (`other_income`). Seed idempotente.

## Backup / restore

- Neon: restauração a um ponto no tempo (produção).
- `scripts/backup.sh` → `pg_dump -Fc` com data no nome em `backups/` (fora do git);
  `scripts/restore.sh <arquivo>` → `pg_restore --clean --if-exists`. Testar o restore.
