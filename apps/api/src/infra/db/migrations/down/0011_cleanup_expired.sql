-- down de 0011_cleanup_expired — remove a função de limpeza e o índice de verifications.
-- Sem perda de dados (o que a função já apagou estava vencido e não volta).
DROP FUNCTION IF EXISTS app.cleanup_expired();--> statement-breakpoint
DROP INDEX IF EXISTS "verifications_expires_at_idx";
