-- 0014_starting_balances — ponto de partida do saldo transportado ("Status financeiro", ADR 0028).
--
-- * `starting_balances`: no máximo UM por usuário (UNIQUE owner_id), só pessoal. Data + valor em
--   centavos COM SINAL (positivo = "tinha dinheiro", negativo = "estava devendo"), valendo para o
--   FIM daquele dia: o acumulado começa nele e só conta lançamentos com data > balance_on.
-- * Só `owner_id NOT NULL` (não há ponto de partida do casal, então não há coluna household_id):
--   a regra "exatamente um de owner_id/household_id" fica satisfeita por construção.
-- * |valor| ≤ R$ 100 milhões (CHECK) — trava erro de digitação absurdo; a API valida igual.
-- * RLS enable + FORCE no padrão das tabelas pessoais (0001/0004): só o dono lê/escreve.
-- * Índice: o próprio UNIQUE(owner_id) atende a única busca (por dono). A agregação do status
--   usa os índices parciais de `transactions` (owner_id, occurred_on) já existentes.
-- * Excluir conta apaga a linha explicitamente (o usuário é anonimizado, não apagado; a FK
--   ON DELETE CASCADE cobre só a remoção real do usuário). DML para `financas_app` vem dos
--   default privileges da 0001 (GRANT explícito abaixo, como na 0013).
CREATE TABLE "starting_balances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"balance_on" date NOT NULL,
	"amount_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "starting_balances_owner_uq" UNIQUE("owner_id"),
	CONSTRAINT "starting_balances_amount_range_chk" CHECK (amount_cents between -10000000000 and 10000000000)
);
--> statement-breakpoint
ALTER TABLE "starting_balances" ADD CONSTRAINT "starting_balances_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public.starting_balances ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.starting_balances FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY starting_balances_owner_pol ON public.starting_balances
  USING (owner_id = app.current_user_id())
  WITH CHECK (owner_id = app.current_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.starting_balances TO financas_app;
