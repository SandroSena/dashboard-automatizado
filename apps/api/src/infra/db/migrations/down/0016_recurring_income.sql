-- down de 0016_recurring_income.
--
-- Escolha documentada: o down FALHA (sem apagar nada) se existir alguma receita recorrente.
-- Apagar receitas recorrentes em silêncio seria perda de dados do usuário; convertê-las em
-- despesa seria pior (passariam a lançar despesa todo mês). Para reverter, cancele/remova as
-- receitas recorrentes conscientemente antes (os lançamentos já gerados ficam como estão — a FK
-- `transactions.recurring_id` é ON DELETE SET NULL).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recurring_expenses WHERE type <> 'expense') THEN
    RAISE EXCEPTION 'down 0016_recurring_income: existem receitas recorrentes (type = income); remova-as antes de reverter';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "recurring_expenses" DROP CONSTRAINT "recurring_expenses_household_expense_chk";--> statement-breakpoint
ALTER TABLE "recurring_expenses" DROP CONSTRAINT "recurring_expenses_type_chk";--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_type_chk" CHECK (type = 'expense');
