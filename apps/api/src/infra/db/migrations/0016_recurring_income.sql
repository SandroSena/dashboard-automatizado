-- 0016_recurring_income — receita recorrente de valor fixo, só no pessoal (ADR 0027, revisão
-- 2026-12-01). A tabela continua `recurring_expenses` (não renomeada).
--
-- * `type` passa a aceitar 'income' além de 'expense'.
-- * Novo CHECK `recurring_expenses_household_expense_chk`: casal só despesa (ADR 0011).
-- * Categoria: as FKs compostas (category_id, owner_id|household_id, type) → categories(id,
--   owner_id|household_id, kind) já existem desde a 0013 e agora garantem também que uma receita
--   recorrente só usa categoria de RECEITA do mesmo dono. Nada a mudar nelas.
-- * Sem índice novo: as consultas (rotina, listagem por contexto, previsto, status) são as
--   mesmas; o filtro por `type` é feito sobre as poucas linhas já selecionadas pelo contexto.
-- * Os lançamentos gerados por uma receita recorrente são `transactions` pessoais com
--   type = 'income' (os CHECKs de `transactions` já permitem).
ALTER TABLE "recurring_expenses" DROP CONSTRAINT "recurring_expenses_type_chk";--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_type_chk" CHECK (type in ('expense', 'income'));--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_household_expense_chk" CHECK (household_id is null or type = 'expense');
