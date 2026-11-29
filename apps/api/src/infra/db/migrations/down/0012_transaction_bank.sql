-- down de 0012_transaction_bank.
--
-- Perda de dados documentada: o banco de todos os lançamentos pessoais some junto com a coluna.
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_household_no_bank_chk";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_bank_chk";--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "bank";
