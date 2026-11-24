import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { householdMembers, households } from './households.js';

/**
 * Token pessoal para o MCP (ADR 0005): `fin_pat_<prefixo8>_<segredo>`. Guarda só o SHA-256 do
 * segredo (busca direta pelo hash), o prefixo visível, escopos e datas de uso/revogação.
 */
export const personalAccessTokens = pgTable(
  'personal_access_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    name: text('name').notNull(),
    tokenPrefix: text('token_prefix').notNull(),
    tokenHash: text('token_hash').notNull(),
    scopes: text('scopes').array().notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'date' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('personal_access_tokens_prefix_uq').on(t.tokenPrefix),
    unique('personal_access_tokens_token_hash_uq').on(t.tokenHash),
    check('personal_access_tokens_prefix_chk', sql`token_prefix ~ '^[A-Za-z0-9]{8}$'`),
    check('personal_access_tokens_token_hash_chk', sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check(
      'personal_access_tokens_scopes_chk',
      sql`cardinality(scopes) > 0 and scopes <@ array['read', 'write']::text[]`,
    ),
    check('personal_access_tokens_name_len_chk', sql`char_length(btrim(name)) between 1 and 60`),
    foreignKey({
      name: 'personal_access_tokens_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    index('personal_access_tokens_user_id_idx').on(t.userId),
  ],
);

/** Layout/preferências do dashboard por usuário e contexto (pessoal ou um casal). */
export const dashboardLayouts = pgTable(
  'dashboard_layouts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    context: text('context', { enum: ['personal', 'household'] }).notNull(),
    householdId: uuid('household_id'),
    layout: jsonb('layout').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    check('dashboard_layouts_context_chk', sql`context in ('personal', 'household')`),
    check(
      'dashboard_layouts_context_household_chk',
      sql`(context = 'household') = (household_id is not null)`,
    ),
    check('dashboard_layouts_layout_object_chk', sql`jsonb_typeof(layout) = 'object'`),
    unique('dashboard_layouts_user_context_uq')
      .on(t.userId, t.context, t.householdId)
      .nullsNotDistinct(),
    foreignKey({
      name: 'dashboard_layouts_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dashboard_layouts_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    // Layout de casal só para membro; sai junto quando a pessoa deixa o casal.
    foreignKey({
      name: 'dashboard_layouts_member_fk',
      columns: [t.householdId, t.userId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }).onDelete('cascade'),
  ],
);
