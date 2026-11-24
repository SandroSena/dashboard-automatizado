-- 0004_member_lifecycle_rls — sair do casal, excluir conta, convite e tokens pessoais.
--
-- * Só membros ATIVOS (left_at is null) de casais não arquivados contam para o escopo:
--   quem sai perde todo acesso (RLS de transações, categorias, orçamentos, acertos, layouts…).
-- * Quem tem o link do convite (hash na transação) vê o casal e os membros dele (tela de
--   aceite / checagem de vaga), nada financeiro.
-- * Participação nunca é apagada (sem política de DELETE); cada um só altera a própria linha.
-- * Triggers: no máximo 2 membros ativos; ex-membro não é `paid_by` de despesa nova nem parte
--   de acerto novo.
-- * personal_access_tokens com RLS (enable + force): dono vê os seus; a autenticação por
--   token enxerga só o prefixo informado na transação (`app.pat_prefix`).

CREATE OR REPLACE FUNCTION app.user_household_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT m.household_id
    FROM public.household_members m
    JOIN public.households h ON h.id = m.household_id
    WHERE m.user_id = app.current_user_id()
      AND m.left_at IS NULL
      AND h.archived_at IS NULL
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.can_join_household(p_household_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.households h
      WHERE h.id = p_household_id
        AND h.created_by_user_id = app.current_user_id()
        AND h.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.household_members m WHERE m.household_id = h.id)
    ) OR EXISTS (
      SELECT 1 FROM public.household_invites i
      JOIN public.households h ON h.id = i.household_id
      WHERE i.household_id = p_household_id
        AND i.token_hash = app.current_invite_token_hash()
        AND i.accepted_at IS NULL
        AND i.revoked_at IS NULL
        AND i.expires_at > now()
        AND h.archived_at IS NULL
    )
  $$;
--> statement-breakpoint
CREATE FUNCTION app.current_pat_prefix() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.pat_prefix', true), '') $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_pat_prefix() TO financas_app;
--> statement-breakpoint

-- ── Convite: quem tem o link vê o casal e os membros (sem dados financeiros) ────────────
CREATE POLICY households_invite_pol ON public.households FOR SELECT
  USING (id IN (
    SELECT i.household_id FROM public.household_invites i
    WHERE i.token_hash = app.current_invite_token_hash()
      AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
  ));
--> statement-breakpoint
CREATE POLICY household_members_invite_pol ON public.household_members FOR SELECT
  USING (household_id IN (
    SELECT i.household_id FROM public.household_invites i
    WHERE i.token_hash = app.current_invite_token_hash()
      AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
  ));
--> statement-breakpoint

-- ── Participação: nunca apagada; cada um altera só a própria linha (sair) ────────────────
DROP POLICY household_members_delete_pol ON public.household_members;
--> statement-breakpoint
CREATE POLICY household_members_update_self_pol ON public.household_members
  AS RESTRICTIVE FOR UPDATE
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint

-- Sair do casal (a regra de saldo zerado fica na aplicação, antes desta chamada): arquiva a
-- participação de quem chama, revoga convites pendentes dele e, se ninguém ficou, arquiva o
-- casal e revoga os demais convites. SECURITY DEFINER porque, ao sair, o usuário deixa de
-- passar nas políticas de UPDATE (e o arquivamento precisa acontecer na mesma operação).
CREATE FUNCTION app.leave_household(p_household_id uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
  DECLARE
    v_user uuid := app.current_user_id();
    -- Mesmo relógio de `created_at` (now() do banco): o acerto vigente começa aqui.
    p_at timestamptz := now();
    v_archived boolean;
  BEGIN
    IF v_user IS NULL THEN
      RAISE EXCEPTION 'sem usuário na transação' USING ERRCODE = '42501';
    END IF;
    PERFORM 1 FROM public.households WHERE id = p_household_id FOR UPDATE;
    UPDATE public.household_members SET left_at = p_at
      WHERE household_id = p_household_id AND user_id = v_user AND left_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'não é membro ativo do casal' USING ERRCODE = '42501';
    END IF;
    UPDATE public.household_invites SET revoked_at = p_at
      WHERE household_id = p_household_id AND invited_by_user_id = v_user
        AND accepted_at IS NULL AND revoked_at IS NULL;
    v_archived := NOT EXISTS (
      SELECT 1 FROM public.household_members WHERE household_id = p_household_id AND left_at IS NULL
    );
    IF v_archived THEN
      UPDATE public.households SET archived_at = p_at, updated_at = now() WHERE id = p_household_id;
      UPDATE public.household_invites SET revoked_at = p_at
        WHERE household_id = p_household_id AND accepted_at IS NULL AND revoked_at IS NULL;
    END IF;
    RETURN v_archived;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.leave_household(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.leave_household(uuid) TO financas_app;
--> statement-breakpoint

-- ── Triggers de integridade do casal ───────────────────────────────────────────────────
CREATE FUNCTION app.enforce_household_member_limit() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
  BEGIN
    -- Serializa entradas concorrentes no mesmo casal.
    PERFORM 1 FROM public.households WHERE id = NEW.household_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.households WHERE id = NEW.household_id AND archived_at IS NOT NULL) THEN
      RAISE EXCEPTION 'casal encerrado' USING ERRCODE = '23514',
        CONSTRAINT = 'household_members_household_active_chk';
    END IF;
    IF (SELECT count(*) FROM public.household_members
        WHERE household_id = NEW.household_id AND left_at IS NULL) > 2 THEN
      RAISE EXCEPTION 'casal já tem dois membros' USING ERRCODE = '23514',
        CONSTRAINT = 'household_members_max_active_chk';
    END IF;
    RETURN NEW;
  END
  $$;
--> statement-breakpoint
-- AFTER: roda depois do RLS (WITH CHECK) e conta a linha nova.
CREATE TRIGGER household_members_limit_trg
  AFTER INSERT ON public.household_members
  FOR EACH ROW EXECUTE FUNCTION app.enforce_household_member_limit();
--> statement-breakpoint
-- Ex-membro (saiu do casal)? Não-membros ficam a cargo das FKs compostas.
CREATE FUNCTION app.is_former_member(p_household_id uuid, p_user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.household_members m
      WHERE m.household_id = p_household_id AND m.user_id = p_user_id AND m.left_at IS NOT NULL
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.is_former_member(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION app.enforce_transaction_active_payer() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
  AS $$
  BEGIN
    IF NEW.household_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.paid_by_user_id IS DISTINCT FROM OLD.paid_by_user_id)
       AND app.is_former_member(NEW.household_id, NEW.paid_by_user_id) THEN
      RAISE EXCEPTION 'quem pagou precisa ser membro ativo do casal' USING ERRCODE = '23514',
        CONSTRAINT = 'transactions_paid_by_active_member_chk';
    END IF;
    RETURN NEW;
  END
  $$;
--> statement-breakpoint
CREATE TRIGGER transactions_active_payer_trg
  BEFORE INSERT OR UPDATE OF paid_by_user_id ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION app.enforce_transaction_active_payer();
--> statement-breakpoint
CREATE FUNCTION app.enforce_settlement_active_members() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public
  AS $$
  BEGIN
    IF app.is_former_member(NEW.household_id, NEW.from_user_id)
       OR app.is_former_member(NEW.household_id, NEW.to_user_id) THEN
      RAISE EXCEPTION 'acerto só entre membros ativos do casal' USING ERRCODE = '23514',
        CONSTRAINT = 'settlements_active_members_chk';
    END IF;
    RETURN NEW;
  END
  $$;
--> statement-breakpoint
CREATE TRIGGER settlements_active_members_trg
  BEFORE INSERT ON public.settlements
  FOR EACH ROW EXECUTE FUNCTION app.enforce_settlement_active_members();
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_former_member(uuid, uuid) TO financas_app;
--> statement-breakpoint

-- ── Exclusão de conta: limpa o e-mail de convites (invisíveis via RLS a ex-membros) ────
CREATE FUNCTION app.scrub_invites_of_current_user() RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    UPDATE public.household_invites i
    SET revoked_at = CASE WHEN i.accepted_at IS NULL THEN coalesce(i.revoked_at, now()) ELSE i.revoked_at END,
        email = NULL
    FROM public.users u
    WHERE u.id = app.current_user_id() AND u.email IS NOT NULL AND i.email = u.email
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.scrub_invites_of_current_user() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.scrub_invites_of_current_user() TO financas_app;
--> statement-breakpoint

-- ── Tokens pessoais ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.personal_access_tokens ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.personal_access_tokens FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY personal_access_tokens_select_pol ON public.personal_access_tokens FOR SELECT
  USING (user_id = app.current_user_id() OR token_prefix = app.current_pat_prefix());
--> statement-breakpoint
CREATE POLICY personal_access_tokens_update_pol ON public.personal_access_tokens FOR UPDATE
  USING (user_id = app.current_user_id() OR token_prefix = app.current_pat_prefix())
  WITH CHECK (user_id = app.current_user_id() OR token_prefix = app.current_pat_prefix());
--> statement-breakpoint
CREATE POLICY personal_access_tokens_insert_pol ON public.personal_access_tokens FOR INSERT
  WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY personal_access_tokens_delete_pol ON public.personal_access_tokens FOR DELETE
  USING (user_id = app.current_user_id());
