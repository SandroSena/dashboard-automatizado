-- down de 0004_member_lifecycle_rls — volta às funções/políticas de 0001.
DROP POLICY IF EXISTS personal_access_tokens_delete_pol ON public.personal_access_tokens;
DROP POLICY IF EXISTS personal_access_tokens_insert_pol ON public.personal_access_tokens;
DROP POLICY IF EXISTS personal_access_tokens_update_pol ON public.personal_access_tokens;
DROP POLICY IF EXISTS personal_access_tokens_select_pol ON public.personal_access_tokens;
ALTER TABLE public.personal_access_tokens NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.personal_access_tokens DISABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS app.scrub_invites_of_current_user();
DROP FUNCTION IF EXISTS app.leave_household(uuid);

DROP TRIGGER IF EXISTS settlements_active_members_trg ON public.settlements;
DROP FUNCTION IF EXISTS app.enforce_settlement_active_members();
DROP TRIGGER IF EXISTS transactions_active_payer_trg ON public.transactions;
DROP FUNCTION IF EXISTS app.enforce_transaction_active_payer();
DROP FUNCTION IF EXISTS app.is_former_member(uuid, uuid);
DROP TRIGGER IF EXISTS household_members_limit_trg ON public.household_members;
DROP FUNCTION IF EXISTS app.enforce_household_member_limit();

DROP POLICY IF EXISTS household_members_update_self_pol ON public.household_members;
CREATE POLICY household_members_delete_pol ON public.household_members FOR DELETE
  USING (household_id IN (SELECT app.user_household_ids()));

DROP POLICY IF EXISTS household_members_invite_pol ON public.household_members;
DROP POLICY IF EXISTS households_invite_pol ON public.households;

DROP FUNCTION IF EXISTS app.current_pat_prefix();

CREATE OR REPLACE FUNCTION app.can_join_household(p_household_id uuid) RETURNS boolean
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

CREATE OR REPLACE FUNCTION app.user_household_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT m.household_id FROM public.household_members m WHERE m.user_id = app.current_user_id()
  $$;
