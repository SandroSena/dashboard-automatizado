-- down de 0008_dashboard_hint.
ALTER TABLE "users" DROP COLUMN IF EXISTS "dashboard_hint_dismissed_at";
