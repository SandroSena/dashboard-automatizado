-- down de 0007_oauth_client_dpop_nullable.
UPDATE "oauth_clients" SET "dpop_bound_access_tokens" = false WHERE "dpop_bound_access_tokens" IS NULL;
ALTER TABLE "oauth_clients" ALTER COLUMN "dpop_bound_access_tokens" SET NOT NULL;
