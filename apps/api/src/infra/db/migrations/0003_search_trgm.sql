-- migrate:no-transaction
-- 0003_search_trgm — busca de lançamentos por descrição (ILIKE '%termo%') com pg_trgm.
-- `pg_trgm` é extensão confiável (PG 13+): o dono do banco pode criá-la (Neon incluso).
-- Índice criado CONCURRENTLY para não bloquear escrita em `transactions`.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS "transactions_description_trgm_idx" ON "transactions" USING gin (description gin_trgm_ops);
