import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';

export const households = pgTable(
  'households',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    createdByUserId: uuid('created_by_user_id'),
    /** Sem membros ativos (todos saíram): ninguém acessa. */
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    check('households_name_len_chk', sql`char_length(btrim(name)) between 1 and 60`),
    foreignKey({
      name: 'households_created_by_user_id_fk',
      columns: [t.createdByUserId],
      foreignColumns: [users.id],
    }).onDelete('set null'),
  ],
);

/** Membros do casal. `joined_at` define a ordem de entrada → cor fixa do membro. */
export const householdMembers = pgTable(
  'household_members',
  {
    householdId: uuid('household_id').notNull(),
    userId: uuid('user_id').notNull(),
    role: text('role', { enum: ['owner', 'member'] }).notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    /** Saída do casal: participação arquivada (nunca apagada); `null` = ativo. */
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
    /** Reentrada mais recente (convite novo); `joined_at` original define a cor. */
    rejoinedAt: timestamp('rejoined_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    check('household_members_left_after_join_chk', sql`left_at is null or left_at >= joined_at`),
    check(
      'household_members_rejoined_after_join_chk',
      sql`rejoined_at is null or rejoined_at >= joined_at`,
    ),
    // Um casal ativo por pessoa (regra de produto de 2026-11-24).
    uniqueIndex('household_members_one_active_uq')
      .on(t.userId)
      .where(sql`left_at is null`),
    primaryKey({ name: 'household_members_pkey', columns: [t.householdId, t.userId] }),
    check('household_members_role_chk', sql`role in ('owner', 'member')`),
    foreignKey({
      name: 'household_members_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'household_members_user_id_fk',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    // Escopo da sessão: "de quais casais este usuário é membro?" (função RLS + AccessScope).
    index('household_members_user_id_idx').on(t.userId),
  ],
);

/**
 * Convite por link copiável (sem e-mail no v1). Guarda só o SHA-256 do token de 256 bits;
 * expira em 7 dias; uso único (`accepted_at`).
 */
export const householdInvites = pgTable(
  'household_invites',
  {
    id: uuid('id').primaryKey(),
    householdId: uuid('household_id').notNull(),
    invitedByUserId: uuid('invited_by_user_id').notNull(),
    email: text('email'),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    acceptedByUserId: uuid('accepted_by_user_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('household_invites_token_hash_uq').on(t.tokenHash),
    check('household_invites_token_hash_chk', sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check('household_invites_expiry_chk', sql`expires_at > created_at`),
    check(
      'household_invites_accepted_chk',
      sql`accepted_by_user_id is null or accepted_at is not null`,
    ),
    check('household_invites_email_lower_chk', sql`email is null or email = lower(email)`),
    foreignKey({
      name: 'household_invites_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'household_invites_invited_by_user_id_fk',
      columns: [t.invitedByUserId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'household_invites_accepted_by_user_id_fk',
      columns: [t.acceptedByUserId],
      foreignColumns: [users.id],
    }).onDelete('set null'),
    // Convites pendentes de um casal (tela de convite).
    index('household_invites_household_pending_idx')
      .on(t.householdId, t.expiresAt)
      .where(sql`accepted_at is null and revoked_at is null`),
  ],
);
