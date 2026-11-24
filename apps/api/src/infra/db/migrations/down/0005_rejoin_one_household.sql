-- down de 0005_rejoin_one_household.
DROP FUNCTION IF EXISTS app.rejoin_household(uuid);
DROP TRIGGER IF EXISTS household_members_limit_reactivate_trg ON public.household_members;
ALTER TABLE "household_members" DROP CONSTRAINT IF EXISTS "household_members_rejoined_after_join_chk";
DROP INDEX IF EXISTS "household_members_one_active_uq";
ALTER TABLE "household_members" DROP COLUMN IF EXISTS "rejoined_at";
