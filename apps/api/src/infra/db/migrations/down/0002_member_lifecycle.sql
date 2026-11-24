-- down de 0002_member_lifecycle. Contas anonimizadas recebem um e-mail técnico para voltar a
-- satisfazer o NOT NULL (sem perder o histórico do casal).
ALTER TABLE "household_members" DROP CONSTRAINT IF EXISTS "household_members_left_after_join_chk";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_deleted_email_chk";
ALTER TABLE "households" DROP COLUMN IF EXISTS "archived_at";
ALTER TABLE "household_members" DROP COLUMN IF EXISTS "left_at";
UPDATE "users" SET "email" = 'deleted+' || "id"::text || '@invalid' WHERE "email" IS NULL;
ALTER TABLE "users" DROP COLUMN IF EXISTS "deleted_at";
ALTER TABLE "users" ALTER COLUMN "email" SET NOT NULL;
