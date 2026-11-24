-- down de 0001_rls — remove políticas, RLS, funções de escopo e o papel da aplicação.
DROP POLICY IF EXISTS household_invites_delete_pol ON public.household_invites;
DROP POLICY IF EXISTS household_invites_update_pol ON public.household_invites;
DROP POLICY IF EXISTS household_invites_insert_pol ON public.household_invites;
DROP POLICY IF EXISTS household_invites_select_pol ON public.household_invites;
ALTER TABLE public.household_invites DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS household_members_delete_pol ON public.household_members;
DROP POLICY IF EXISTS household_members_update_pol ON public.household_members;
DROP POLICY IF EXISTS household_members_insert_pol ON public.household_members;
DROP POLICY IF EXISTS household_members_select_pol ON public.household_members;
ALTER TABLE public.household_members DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS households_delete_pol ON public.households;
DROP POLICY IF EXISTS households_update_pol ON public.households;
DROP POLICY IF EXISTS households_insert_pol ON public.households;
DROP POLICY IF EXISTS households_member_pol ON public.households;
ALTER TABLE public.households DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dashboard_layouts_owner_pol ON public.dashboard_layouts;
ALTER TABLE public.dashboard_layouts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_layouts DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS settlements_insert_creator_pol ON public.settlements;
DROP POLICY IF EXISTS settlements_scope_pol ON public.settlements;
ALTER TABLE public.settlements NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.settlements DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS budgets_scope_pol ON public.budgets;
ALTER TABLE public.budgets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.budgets DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS categories_scope_pol ON public.categories;
ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transactions_insert_creator_pol ON public.transactions;
DROP POLICY IF EXISTS transactions_scope_pol ON public.transactions;
ALTER TABLE public.transactions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions DISABLE ROW LEVEL SECURITY;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM financas_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM financas_app;
REVOKE USAGE ON SCHEMA public FROM financas_app;

DROP SCHEMA IF EXISTS app CASCADE;

-- O papel é global do cluster: só some se nenhum outro banco o usar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'financas_app') THEN
    BEGIN
      DROP ROLE financas_app;
    EXCEPTION WHEN dependent_objects_still_exist THEN
      RAISE NOTICE 'financas_app ainda tem dependências em outro banco; mantido';
    END;
  END IF;
END
$$;
