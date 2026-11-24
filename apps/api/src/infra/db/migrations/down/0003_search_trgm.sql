-- down de 0003_search_trgm.
DROP INDEX IF EXISTS "transactions_description_trgm_idx";
DROP EXTENSION IF EXISTS pg_trgm;
