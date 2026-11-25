-- 0008_dashboard_hint — dica de primeiro uso do "Editar painel" (Fase 5).
--
-- Coluna nullable (null = mostrar a dica); gravada com o Clock da API no PATCH /api/me.
-- Conta excluída (anonimizada) volta a null.
ALTER TABLE "users" ADD COLUMN "dashboard_hint_dismissed_at" timestamp with time zone;
