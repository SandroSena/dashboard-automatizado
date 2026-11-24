-- down de 0000_init — remove todas as tabelas criadas (ordem inversa das dependências).
DROP TABLE IF EXISTS "dashboard_layouts";
DROP TABLE IF EXISTS "personal_access_tokens";
DROP TABLE IF EXISTS "settlements";
DROP TABLE IF EXISTS "budgets";
DROP TABLE IF EXISTS "transactions";
DROP TABLE IF EXISTS "categories";
DROP TABLE IF EXISTS "household_invites";
DROP TABLE IF EXISTS "household_members";
DROP TABLE IF EXISTS "households";
DROP TABLE IF EXISTS "rate_limits";
DROP TABLE IF EXISTS "verifications";
DROP TABLE IF EXISTS "accounts";
DROP TABLE IF EXISTS "sessions";
DROP TABLE IF EXISTS "users";
