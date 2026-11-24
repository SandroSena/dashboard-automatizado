-- down de 0006_oauth_provider.
DROP TABLE IF EXISTS "oauth_access_tokens";
DROP TABLE IF EXISTS "oauth_refresh_tokens";
DROP TABLE IF EXISTS "oauth_consents";
DROP TABLE IF EXISTS "oauth_client_resources";
DROP TABLE IF EXISTS "oauth_client_assertions";
DROP TABLE IF EXISTS "oauth_resources";
DROP TABLE IF EXISTS "oauth_clients";
