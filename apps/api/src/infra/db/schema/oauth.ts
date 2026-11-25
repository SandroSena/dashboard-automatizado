/**
 * Tabelas do provedor OAuth 2.1 do Better Auth (`@better-auth/oauth-provider`, ADR 0021) —
 * conector do Claude (claude.ai / celular / Desktop / Claude Code).
 *
 * Nomes de propriedade (camelCase) = campos do plugin (o adapter Drizzle resolve campo →
 * propriedade → coluna); tabelas no plural/snake_case do projeto. Diferenças conscientes em
 * relação ao schema "padrão" do plugin:
 * - `uuid` onde a referência é para `users`/`sessions`/linhas nossas (ids v7 da aplicação);
 *   `client_id`/`identifier` são `text` (gerados pelo plugin / URLs).
 * - FKs para clientes com `on delete cascade` (remover cliente limpa tokens/consentimentos);
 *   tokens/consentimentos do usuário com cascade (a linha de `users` nunca é apagada — conta
 *   excluída é anonimizada e o caso de uso apaga essas linhas explicitamente).
 * - `oauth_client_assertions.id` é `text`: o plugin usa um digest do `jti` como id.
 *
 * Sem RLS, como `sessions`/`accounts`: o Better Auth lê/escreve sem `app.user_id` (troca de
 * código, refresh, validação do token no /mcp). Nenhum dado financeiro mora aqui; a API filtra
 * por `user_id` nas consultas próprias (conexões). Tokens só como hash SHA-256.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { sessions, users } from './auth.js';

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const oauthClients = pgTable(
  'oauth_clients',
  {
    id: uuid('id').primaryKey(),
    clientId: text('client_id').notNull(),
    clientSecret: text('client_secret'),
    clientDiscoveryId: text('client_discovery_id'),
    disabled: boolean('disabled').notNull().default(false),
    skipConsent: boolean('skip_consent'),
    enableEndSession: boolean('enable_end_session'),
    subjectType: text('subject_type'),
    scopes: text('scopes').array(),
    clientCredentialsScopes: text('client_credentials_scopes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    userId: uuid('user_id'),
    createdAt: tz('created_at').notNull().defaultNow(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
    name: text('name'),
    uri: text('uri'),
    icon: text('icon'),
    contacts: text('contacts').array(),
    tos: text('tos'),
    policy: text('policy'),
    softwareId: text('software_id'),
    softwareVersion: text('software_version'),
    softwareStatement: text('software_statement'),
    redirectUris: text('redirect_uris').array().notNull(),
    postLogoutRedirectUris: text('post_logout_redirect_uris').array(),
    backchannelLogoutUri: text('backchannel_logout_uri'),
    backchannelLogoutSessionRequired: boolean('backchannel_logout_session_required'),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
    applicationType: text('application_type'),
    jwks: text('jwks'),
    jwksUri: text('jwks_uri'),
    grantTypes: text('grant_types').array(),
    responseTypes: text('response_types').array(),
    requirePKCE: boolean('require_pkce'),
    // Sem NOT NULL: ao revalidar um documento CIMD o plugin grava null nos campos que o
    // documento omite (o do Claude não traz `dpop_bound_access_tokens`) — migração 0007.
    dpopBoundAccessTokens: boolean('dpop_bound_access_tokens').default(false),
    referenceId: text('reference_id'),
    metadata: jsonb('metadata'),
  },
  (t) => [
    unique('oauth_clients_client_id_uq').on(t.clientId),
    foreignKey({
      name: 'oauth_clients_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('oauth_clients_user_id_idx').on(t.userId),
  ],
);

/** Recurso protegido (RFC 8707): aqui só `<origem>/mcp`, semeado pelo plugin no boot. */
export const oauthResources = pgTable(
  'oauth_resources',
  {
    id: uuid('id').primaryKey(),
    identifier: text('identifier').notNull(),
    name: text('name').notNull(),
    accessTokenTtl: integer('access_token_ttl'),
    refreshTokenTtl: integer('refresh_token_ttl'),
    signingAlgorithm: text('signing_algorithm'),
    signingKeyId: text('signing_key_id'),
    allowedScopes: text('allowed_scopes').array(),
    customClaims: jsonb('custom_claims'),
    dpopBoundAccessTokensRequired: boolean('dpop_bound_access_tokens_required')
      .notNull()
      .default(false),
    disabled: boolean('disabled').notNull().default(false),
    createdAt: tz('created_at').notNull().defaultNow(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
    policyVersion: integer('policy_version').notNull().default(1),
    metadata: jsonb('metadata'),
  },
  (t) => [unique('oauth_resources_identifier_uq').on(t.identifier)],
);

export const oauthClientResources = pgTable(
  'oauth_client_resources',
  {
    id: uuid('id').primaryKey(),
    clientId: text('client_id').notNull(),
    resourceId: text('resource_id').notNull(),
    metadata: jsonb('metadata'),
    createdAt: tz('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('oauth_client_resources_client_resource_uq').on(t.clientId, t.resourceId),
    foreignKey({
      name: 'oauth_client_resources_client_id_fk',
      columns: [t.clientId],
      foreignColumns: [oauthClients.clientId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'oauth_client_resources_resource_id_fk',
      columns: [t.resourceId],
      foreignColumns: [oauthResources.identifier],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    index('oauth_client_resources_resource_id_idx').on(t.resourceId),
  ],
);

/** Refresh token opaco (rotativo; `offline_access`). `token` = SHA-256 base64url. */
export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    token: text('token').notNull(),
    clientId: text('client_id').notNull(),
    sessionId: uuid('session_id'),
    userId: uuid('user_id').notNull(),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    expiresAt: tz('expires_at').notNull(),
    createdAt: tz('created_at').notNull().defaultNow(),
    revoked: tz('revoked'),
    rotatedAt: tz('rotated_at'),
    rotationReplayResponse: text('rotation_replay_response'),
    rotationReplayExpiresAt: tz('rotation_replay_expires_at'),
    authTime: tz('auth_time'),
    confirmation: jsonb('confirmation'),
    scopes: text('scopes').array().notNull(),
  },
  (t) => [
    unique('oauth_refresh_tokens_token_uq').on(t.token),
    foreignKey({
      name: 'oauth_refresh_tokens_client_id_fk',
      columns: [t.clientId],
      foreignColumns: [oauthClients.clientId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'oauth_refresh_tokens_session_id_fk',
      columns: [t.sessionId],
      foreignColumns: [sessions.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'oauth_refresh_tokens_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('oauth_refresh_tokens_user_client_idx').on(t.userId, t.clientId),
    index('oauth_refresh_tokens_client_id_idx').on(t.clientId),
    index('oauth_refresh_tokens_session_id_idx').on(t.sessionId),
    index('oauth_refresh_tokens_authorization_code_id_idx').on(t.authorizationCodeId),
    index('oauth_refresh_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

/** Access token opaco (curto). `token` = SHA-256 base64url; validado no /mcp pela API. */
export const oauthAccessTokens = pgTable(
  'oauth_access_tokens',
  {
    id: uuid('id').primaryKey(),
    token: text('token').notNull(),
    clientId: text('client_id').notNull(),
    sessionId: uuid('session_id'),
    userId: uuid('user_id'),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    refreshId: uuid('refresh_id'),
    expiresAt: tz('expires_at').notNull(),
    createdAt: tz('created_at').notNull().defaultNow(),
    revoked: tz('revoked'),
    confirmation: jsonb('confirmation'),
    scopes: text('scopes').array().notNull(),
  },
  (t) => [
    unique('oauth_access_tokens_token_uq').on(t.token),
    foreignKey({
      name: 'oauth_access_tokens_client_id_fk',
      columns: [t.clientId],
      foreignColumns: [oauthClients.clientId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'oauth_access_tokens_session_id_fk',
      columns: [t.sessionId],
      foreignColumns: [sessions.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'oauth_access_tokens_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'oauth_access_tokens_refresh_id_fk',
      columns: [t.refreshId],
      foreignColumns: [oauthRefreshTokens.id],
    }).onDelete('cascade'),
    // Conexões: último uso por (usuário, cliente).
    index('oauth_access_tokens_user_client_created_idx').on(t.userId, t.clientId, t.createdAt),
    index('oauth_access_tokens_client_id_idx').on(t.clientId),
    index('oauth_access_tokens_session_id_idx').on(t.sessionId),
    index('oauth_access_tokens_refresh_id_idx').on(t.refreshId),
    index('oauth_access_tokens_authorization_code_id_idx').on(t.authorizationCodeId),
    index('oauth_access_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

/** Consentimento por (usuário, cliente) — vira a "conexão" listada em Configurações. */
export const oauthConsents = pgTable(
  'oauth_consents',
  {
    id: uuid('id').primaryKey(),
    clientId: text('client_id').notNull(),
    userId: uuid('user_id'),
    referenceId: text('reference_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    scopes: text('scopes').array().notNull(),
    createdAt: tz('created_at').notNull().defaultNow(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'oauth_consents_client_id_fk',
      columns: [t.clientId],
      foreignColumns: [oauthClients.clientId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'oauth_consents_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('oauth_consents_user_id_idx').on(t.userId),
    index('oauth_consents_client_id_idx').on(t.clientId),
  ],
);

/** `jti` de asserções `private_key_jwt` (uso único). Não usado pelo Claude; exigido pelo plugin. */
export const oauthClientAssertions = pgTable(
  'oauth_client_assertions',
  {
    id: text('id').primaryKey(),
    expiresAt: tz('expires_at').notNull(),
  },
  (t) => [
    index('oauth_client_assertions_expires_at_idx').on(t.expiresAt),
    check('oauth_client_assertions_id_len_chk', sql`char_length(id) between 1 and 200`),
  ],
);
