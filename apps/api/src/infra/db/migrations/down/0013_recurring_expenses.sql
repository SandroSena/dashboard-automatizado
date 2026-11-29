-- down de 0013_recurring_expenses.
--
-- Perda de dados documentada: os recorrentes somem e os lançamentos gerados viram lançamentos
-- comuns (perdem `recurring_id`/`recurring_month`); nenhum lançamento é apagado.
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_recurring_month_chk";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_recurring_month_uq";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_recurring_id_fk";--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "recurring_month";--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "recurring_id";--> statement-breakpoint
DROP TABLE "recurring_expenses";
