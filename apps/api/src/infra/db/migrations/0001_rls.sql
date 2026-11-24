-- 0001_rls — Row-Level Security (ADR 0006), papel da aplicação e funções de escopo.
--
-- Papéis:
--   * dono/migrador (DATABASE_URL_MIGRATOR): cria e altera o schema; dono das tabelas e funções.
--   * financas_app (NOLOGIN, sem BYPASSRLS): recebe só DML. O papel de login da API
--     (usuário de DATABASE_URL) vira membro dele — ver `db:migrate` / scripts/README.
--
-- Escopo por transação: a API roda cada request em uma transação com
--   select set_config('app.user_id', '<uuid>', true)
-- e, só no fluxo de convite, set_config('app.invite_token_hash', '<sha256>', true).
-- Sem `app.user_id` nada financeiro é visível (falha fechada).
--
-- FORCE nas tabelas financeiras (transactions, categories, budgets, settlements) e em
-- dashboard_layouts: nem o dono escapa das políticas por engano. households,
-- household_members e household_invites têm RLS sem FORCE porque as funções SECURITY DEFINER
-- abaixo (donas = migrador) precisam lê-las sem recursão; a API continua sujeita às políticas.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'financas_app') THEN
    CREATE ROLE financas_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
CREATE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app.current_invite_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.invite_token_hash', true), '') $$;
--> statement-breakpoint
-- Casais do usuário da transação. SECURITY DEFINER evita recursão de RLS em household_members.
CREATE FUNCTION app.user_household_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT m.household_id FROM public.household_members m WHERE m.user_id = app.current_user_id()
  $$;
--> statement-breakpoint
-- Pode o usuário da transação entrar neste casal? (criador de casal ainda vazio, ou convite
-- pendente cujo hash foi informado na transação).
CREATE FUNCTION app.can_join_household(p_household_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.households h
      WHERE h.id = p_household_id
        AND h.created_by_user_id = app.current_user_id()
        AND NOT EXISTS (SELECT 1 FROM public.household_members m WHERE m.household_id = h.id)
    ) OR EXISTS (
      SELECT 1 FROM public.household_invites i
      WHERE i.household_id = p_household_id
        AND i.token_hash = app.current_invite_token_hash()
        AND i.accepted_at IS NULL
        AND i.revoked_at IS NULL
        AND i.expires_at > now()
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.user_household_ids() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_join_household(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO financas_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO financas_app;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO financas_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO financas_app;
--> statement-breakpoint
-- Tabelas criadas em migrações futuras (pelo migrador) já nascem com DML para a API.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO financas_app;
--> statement-breakpoint

-- ── Tabelas financeiras (enable + force) ────────────────────────────────────────────────
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY transactions_scope_pol ON public.transactions
  USING (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
CREATE POLICY transactions_insert_creator_pol ON public.transactions AS RESTRICTIVE FOR INSERT
  WITH CHECK (created_by_user_id = app.current_user_id());
--> statement-breakpoint
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY categories_scope_pol ON public.categories
  USING (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.budgets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY budgets_scope_pol ON public.budgets
  USING (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (owner_id = app.current_user_id() OR household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.settlements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY settlements_scope_pol ON public.settlements
  USING (household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
CREATE POLICY settlements_insert_creator_pol ON public.settlements AS RESTRICTIVE FOR INSERT
  WITH CHECK (created_by_user_id = app.current_user_id());
--> statement-breakpoint
ALTER TABLE public.dashboard_layouts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.dashboard_layouts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY dashboard_layouts_owner_pol ON public.dashboard_layouts
  USING (
    user_id = app.current_user_id()
    AND (household_id IS NULL OR household_id IN (SELECT app.user_household_ids()))
  )
  WITH CHECK (
    user_id = app.current_user_id()
    AND (household_id IS NULL OR household_id IN (SELECT app.user_household_ids()))
  );
--> statement-breakpoint

-- ── Casal (enable, sem force — ver cabeçalho) ───────────────────────────────────────────
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY households_member_pol ON public.households FOR SELECT
  USING (id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
-- Criar casal: só em nome próprio. (Sem RETURNING: a linha só fica visível após entrar nela.)
CREATE POLICY households_insert_pol ON public.households FOR INSERT
  WITH CHECK (created_by_user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY households_update_pol ON public.households FOR UPDATE
  USING (id IN (SELECT app.user_household_ids()))
  WITH CHECK (id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
CREATE POLICY households_delete_pol ON public.households FOR DELETE
  USING (id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY household_members_select_pol ON public.household_members FOR SELECT
  USING (household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
-- Entrar num casal: só a si mesmo, e só como criador de casal vazio ou com convite válido.
CREATE POLICY household_members_insert_pol ON public.household_members FOR INSERT
  WITH CHECK (user_id = app.current_user_id() AND app.can_join_household(household_id));
--> statement-breakpoint
CREATE POLICY household_members_update_pol ON public.household_members FOR UPDATE
  USING (household_id IN (SELECT app.user_household_ids()))
  WITH CHECK (household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
CREATE POLICY household_members_delete_pol ON public.household_members FOR DELETE
  USING (household_id IN (SELECT app.user_household_ids()));
--> statement-breakpoint
ALTER TABLE public.household_invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Membros veem os convites do casal; quem tem o link (hash na transação) vê só aquele convite.
CREATE POLICY household_invites_select_pol ON public.household_invites FOR SELECT
  USING (
    household_id IN (SELECT app.user_household_ids())
    OR token_hash = app.current_invite_token_hash()
  );
--> statement-breakpoint
CREATE POLICY household_invites_insert_pol ON public.household_invites FOR INSERT
  WITH CHECK (
    household_id IN (SELECT app.user_household_ids())
    AND invited_by_user_id = app.current_user_id()
  );
--> statement-breakpoint
CREATE POLICY household_invites_update_pol ON public.household_invites FOR UPDATE
  USING (
    household_id IN (SELECT app.user_household_ids())
    OR token_hash = app.current_invite_token_hash()
  )
  WITH CHECK (
    household_id IN (SELECT app.user_household_ids())
    OR token_hash = app.current_invite_token_hash()
  );
--> statement-breakpoint
CREATE POLICY household_invites_delete_pol ON public.household_invites FOR DELETE
  USING (household_id IN (SELECT app.user_household_ids()));
