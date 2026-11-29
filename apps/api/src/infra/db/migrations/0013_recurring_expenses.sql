-- 0013_recurring_expenses — gastos recorrentes (ADR 0027).
--
-- * `recurring_expenses`: despesa de VALOR FIXO lançada todo mês no `day_of_month` (mês curto →
--   último dia). Exatamente um de owner_id/household_id; pessoal sempre com banco, casal nunca;
--   categoria de despesa do mesmo contexto (FK composta com `type` fixo 'expense'); no casal,
--   quem criou é membro (FK composta) e é o `paid_by` dos lançamentos gerados.
-- * Cursor `next_charge_on` = próxima cobrança ainda não gerada. A geração trava a linha
--   (SELECT … FOR UPDATE), insere os lançamentos vencidos e avança o cursor na mesma transação:
--   rodar 2× ou em paralelo não duplica, e apagar um lançamento gerado não o faz voltar.
-- * `transactions.recurring_id` (FK ON DELETE SET NULL) + `recurring_month` (1º dia do mês da
--   cobrança, imutável) com UNIQUE(recurring_id, recurring_month): segunda barreira no banco
--   contra cobrança dupla do mesmo mês (a geração usa ON CONFLICT DO NOTHING nela).
-- * RLS enable + FORCE no padrão das tabelas financeiras (0001/0004): pessoal só o dono; casal
--   só membros ATIVOS (`app.user_household_ids()`); inserir só em nome próprio. Sem função
--   SECURITY DEFINER: a rotina diária roda a geração no scope de cada usuário (RLS valendo).
-- * Índices: (created_by_user_id, next_charge_on) parcial dos ativos para a rotina; listagem
--   por contexto; categoria (excluir categoria em uso). DML para `financas_app` vem dos
--   default privileges da 0001.
CREATE TABLE "recurring_expenses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid,
	"household_id" uuid,
	"type" text DEFAULT 'expense' NOT NULL,
	"description" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"category_id" uuid NOT NULL,
	"payment_method" text,
	"bank" text,
	"day_of_month" smallint NOT NULL,
	"starts_on" date NOT NULL,
	"created_on" date NOT NULL,
	"next_charge_on" date NOT NULL,
	"last_charged_on" date,
	"generated_count" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"canceled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_expenses_owner_xor_household_chk" CHECK ((owner_id is null) <> (household_id is null)),
	CONSTRAINT "recurring_expenses_type_chk" CHECK (type = 'expense'),
	CONSTRAINT "recurring_expenses_amount_positive_chk" CHECK (amount_cents > 0),
	CONSTRAINT "recurring_expenses_description_len_chk" CHECK (char_length(btrim(description)) between 1 and 200),
	CONSTRAINT "recurring_expenses_payment_method_chk" CHECK (payment_method is null or payment_method in ('pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other')),
	CONSTRAINT "recurring_expenses_bank_chk" CHECK (bank is null or bank in ('bradesco', 'itau', 'nubank', 'other')),
	CONSTRAINT "recurring_expenses_bank_context_chk" CHECK ((household_id is null) = (bank is not null)),
	CONSTRAINT "recurring_expenses_day_chk" CHECK (day_of_month between 1 and 31),
	CONSTRAINT "recurring_expenses_generated_count_chk" CHECK (generated_count >= 0),
	CONSTRAINT "recurring_expenses_owner_is_creator_chk" CHECK (owner_id is null or owner_id = created_by_user_id),
	CONSTRAINT "recurring_expenses_charge_dates_chk" CHECK (next_charge_on >= created_on and next_charge_on >= starts_on
        and (last_charged_on is null or last_charged_on < next_charge_on))
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_month" date;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_owner_category_fk" FOREIGN KEY ("category_id","owner_id","type") REFERENCES "public"."categories"("id","owner_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_household_category_fk" FOREIGN KEY ("category_id","household_id","type") REFERENCES "public"."categories"("id","household_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_household_creator_fk" FOREIGN KEY ("household_id","created_by_user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_expenses_due_idx" ON "recurring_expenses" USING btree ("created_by_user_id","next_charge_on") WHERE canceled_at is null;--> statement-breakpoint
CREATE INDEX "recurring_expenses_owner_idx" ON "recurring_expenses" USING btree ("owner_id") WHERE owner_id is not null;--> statement-breakpoint
CREATE INDEX "recurring_expenses_household_idx" ON "recurring_expenses" USING btree ("household_id") WHERE household_id is not null;--> statement-breakpoint
CREATE INDEX "recurring_expenses_category_idx" ON "recurring_expenses" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_id_fk" FOREIGN KEY ("recurring_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_month_uq" UNIQUE("recurring_id","recurring_month");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_month_chk" CHECK ((recurring_id is null or recurring_month is not null)
        and (recurring_month is null or extract(day from recurring_month) = 1));--> statement-breakpoint
ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.recurring_expenses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recurring_expenses_scope_pol ON public.recurring_expenses
  USING (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
CREATE POLICY recurring_expenses_insert_creator_pol ON public.recurring_expenses AS RESTRICTIVE FOR INSERT
  WITH CHECK (created_by_user_id = app.current_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_expenses TO financas_app;
