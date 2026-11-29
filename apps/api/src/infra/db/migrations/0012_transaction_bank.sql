-- 0012_transaction_bank — banco do lançamento PESSOAL (despesa e receita).
--
-- * Coluna nova `bank` (text + CHECK, lista fixa: bradesco, itau, nubank, other), **nullable**:
--   lançamentos pessoais antigos ficam sem banco (sem backfill). A API exige o banco nos pessoais
--   novos e não deixa voltar a null na edição (regra da aplicação, não do banco).
-- * O casal nunca tem banco: `transactions_household_no_bank_chk` (household_id is null or
--   bank is null).
-- * Sem índice novo: a agregação por banco (`spending-by-bank`, só pessoal) e o filtro `bank`
--   rodam sobre os índices parciais (contexto, occurred_on) já existentes, com poucas linhas/mês.
-- * RLS da tabela continua a mesma (política por linha; a coluna não muda o isolamento).
ALTER TABLE "transactions" ADD COLUMN "bank" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_bank_chk" CHECK (bank is null or bank in ('bradesco', 'itau', 'nubank', 'other'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_household_no_bank_chk" CHECK (household_id is null or bank is null);
