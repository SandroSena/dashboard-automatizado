-- 0005_rejoin_one_household — um casal ativo por pessoa e reentrada com convite novo.
--
-- * Índice único parcial: no máximo uma participação ativa (left_at is null) por usuário.
-- * Reentrada reativa a MESMA linha (PK household_id+user_id): mantém as FKs compostas
--   (paid_by, acertos, layouts) e o joined_at original (ordem de entrada = cor fixa);
--   rejoined_at marca o início do novo período (o acerto recomeça dali).
-- * Horários sempre pelo relógio do banco (now()).
ALTER TABLE "household_members" ADD COLUMN "rejoined_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "household_members_one_active_uq" ON "household_members" USING btree ("user_id") WHERE left_at is null;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_rejoined_after_join_chk" CHECK (rejoined_at is null or rejoined_at >= joined_at);--> statement-breakpoint
-- Limite de 2 ativos também quando alguém é reativado.
CREATE TRIGGER household_members_limit_reactivate_trg
  AFTER UPDATE OF left_at ON public.household_members
  FOR EACH ROW WHEN (OLD.left_at IS NOT NULL AND NEW.left_at IS NULL)
  EXECUTE FUNCTION app.enforce_household_member_limit();
--> statement-breakpoint
-- Reentrada pelo convite (hash na transação): o ex-membro não passa nas políticas de UPDATE
-- (não é ativo), então a reativação é feita aqui, restrita ao usuário da transação e a um
-- convite pendente válido para o casal (`app.can_join_household`).
CREATE FUNCTION app.rejoin_household(p_household_id uuid) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
  DECLARE
    v_user uuid := app.current_user_id();
  BEGIN
    IF v_user IS NULL OR NOT app.can_join_household(p_household_id) THEN
      RAISE EXCEPTION 'sem convite válido para este casal' USING ERRCODE = '42501';
    END IF;
    UPDATE public.household_members SET left_at = NULL, rejoined_at = now()
      WHERE household_id = p_household_id AND user_id = v_user AND left_at IS NOT NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'não é ex-membro deste casal' USING ERRCODE = '42501';
    END IF;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.rejoin_household(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.rejoin_household(uuid) TO financas_app;
