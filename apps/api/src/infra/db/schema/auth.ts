/**
 * Tabelas do Better Auth (ADR 0004). Nomes no plural/snake_case do projeto; os nomes de
 * propriedade (camelCase) são os campos que o Better Auth espera — o adapter Drizzle resolve
 * campo → propriedade → coluna. `name` do Better Auth é mapeado para `displayName`
 * (coluna `display_name`, usada na saudação).
 *
 * Plugins OAuth/MCP (Fase 4) adicionam tabelas próprias via nova migração; os ids são `uuid`
 * (v7, gerados na aplicação), compatíveis com as FKs que eles criarem.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
};

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    displayName: text('display_name').notNull(),
    /** `null` só em conta excluída (anonimizada). */
    email: text('email'),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    /** Conta excluída: linha anonimizada mantida só para o histórico do casal. */
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
    /** Dica de primeiro uso do "Editar painel" dispensada (`null` = mostrar). */
    dashboardHintDismissedAt: timestamp('dashboard_hint_dismissed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    ...timestamps,
  },
  (t) => [
    unique('users_email_uq').on(t.email),
    check('users_display_name_len_chk', sql`char_length(btrim(display_name)) between 1 and 60`),
    check('users_email_lower_chk', sql`email = lower(email)`),
    check('users_deleted_email_chk', sql`(deleted_at is null) = (email is not null)`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    token: text('token').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    ...timestamps,
  },
  (t) => [
    unique('sessions_token_uq').on(t.token),
    foreignKey({
      name: 'sessions_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    scope: text('scope'),
    /** Hash argon2id (só para provider `credential`). */
    password: text('password'),
    ...timestamps,
  },
  (t) => [
    unique('accounts_provider_account_uq').on(t.providerId, t.accountId),
    foreignKey({
      name: 'accounts_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('accounts_user_id_idx').on(t.userId),
  ],
);

export const verifications = pgTable(
  'verifications',
  {
    id: uuid('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    ...timestamps,
  },
  (t) => [
    index('verifications_identifier_idx').on(t.identifier),
    // Limpeza diária (`app.cleanup_expired()`, migração 0011 — ADR 0023).
    index('verifications_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Rate limit em banco (serverless: várias instâncias). Usada pelo Better Auth (chave por IP +
 * rota) e pelo nosso limitador (chave por IP + e-mail no login, convites, tokens, /mcp).
 * `last_request` em epoch ms.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    id: uuid('id').primaryKey(),
    key: text('key').notNull(),
    count: integer('count').notNull(),
    lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
  },
  (t) => [
    unique('rate_limits_key_uq').on(t.key),
    index('rate_limits_last_request_idx').on(t.lastRequest),
  ],
);
