/**
 * Tabelas financeiras. Regras no banco (defesa em profundidade, ADR 0006/0011):
 * - exatamente um de `owner_id` / `household_id` (CHECK `*_owner_xor_household_chk`);
 * - casal só despesa, `paid_by_user_id` obrigatório e só no casal;
 * - FKs compostas garantem que categoria, pagador e membros pertencem ao **mesmo** contexto;
 * - RLS (enable + force) e políticas na migração manual `0001_rls`.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { householdMembers, households } from './households.js';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
};

export const TRANSACTION_TYPES = ['expense', 'income'] as const;
export const PAYMENT_METHODS = [
  'pix',
  'debit',
  'credit',
  'cash',
  'boleto',
  'transfer',
  'other',
] as const;
export const BANKS = ['bradesco', 'itau', 'nubank', 'other'] as const;

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id'),
    householdId: uuid('household_id'),
    kind: text('kind', { enum: TRANSACTION_TYPES }).notNull(),
    systemKey: text('system_key'),
    name: text('name').notNull(),
    aliases: text('aliases')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    colorIndex: smallint('color_index'),
    /** Cor livre ("Personalizada", Fase 5 opção C): `#rrggbb` minúsculo; exclusiva com `color_index`. */
    customColor: text('custom_color'),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    ...timestamps,
  },
  (t) => [
    check('categories_owner_xor_household_chk', sql`(owner_id is null) <> (household_id is null)`),
    check('categories_kind_chk', sql`kind in ('expense', 'income')`),
    check('categories_household_expense_only_chk', sql`household_id is null or kind = 'expense'`),
    check('categories_name_len_chk', sql`char_length(btrim(name)) between 1 and 40`),
    check('categories_color_index_chk', sql`color_index is null or color_index between 1 and 16`),
    check(
      'categories_custom_color_chk',
      sql`custom_color is null or custom_color ~ '^#[0-9a-f]{6}$'`,
    ),
    check('categories_color_exclusive_chk', sql`color_index is null or custom_color is null`),
    check('categories_system_key_chk', sql`system_key is null or system_key ~ '^[a-z_]{2,40}$'`),
    foreignKey({
      name: 'categories_owner_id_fk',
      columns: [t.ownerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'categories_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    // Alvos das FKs compostas (categoria do mesmo contexto e do mesmo tipo da transação).
    unique('categories_id_owner_uq').on(t.id, t.ownerId),
    unique('categories_id_household_uq').on(t.id, t.householdId),
    unique('categories_id_owner_kind_uq').on(t.id, t.ownerId, t.kind),
    unique('categories_id_household_kind_uq').on(t.id, t.householdId, t.kind),
    // Seed idempotente: uma categoria por system_key em cada contexto.
    uniqueIndex('categories_owner_system_key_uq')
      .on(t.ownerId, t.systemKey)
      .where(sql`owner_id is not null and system_key is not null`),
    uniqueIndex('categories_household_system_key_uq')
      .on(t.householdId, t.systemKey)
      .where(sql`household_id is not null and system_key is not null`),
    // Nome único (sem diferenciar maiúsculas) entre as ativas; também serve à listagem.
    uniqueIndex('categories_owner_name_uq')
      .on(t.ownerId, t.kind, sql`lower(name)`)
      .where(sql`owner_id is not null and archived_at is null`),
    uniqueIndex('categories_household_name_uq')
      .on(t.householdId, t.kind, sql`lower(name)`)
      .where(sql`household_id is not null and archived_at is null`),
    index('categories_owner_id_idx')
      .on(t.ownerId)
      .where(sql`owner_id is not null`),
    index('categories_household_id_idx')
      .on(t.householdId)
      .where(sql`household_id is not null`),
  ],
);

/**
 * Recorrente (ADR 0027): lançamento de valor fixo gerado todo mês no `day_of_month` (mês
 * curto → último dia). `next_charge_on` é o cursor da próxima cobrança ainda não gerada; a
 * rotina diária trava a linha (`FOR UPDATE`), gera o que venceu e avança o cursor. `type`
 * despesa ou receita (receita só no pessoal — migração 0016, revisão 2026-12-01); o `type`
 * ancora a FK composta da categoria (categoria do mesmo tipo e contexto). Casal: só despesa,
 * sem banco e `created_by_user_id` é membro do casal (FK composta) — ele é o `paid_by` dos
 * gerados. RLS (enable + force) na migração `0013_recurring_expenses`.
 */
export const recurringExpenses = pgTable(
  'recurring_expenses',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id'),
    householdId: uuid('household_id'),
    type: text('type', { enum: TRANSACTION_TYPES }).notNull().default('expense'),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    categoryId: uuid('category_id').notNull(),
    paymentMethod: text('payment_method', { enum: PAYMENT_METHODS }),
    bank: text('bank', { enum: BANKS }),
    dayOfMonth: smallint('day_of_month').notNull(),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    /** "Hoje" (São Paulo, relógio da aplicação) na criação: limite do "sem retroativo". */
    createdOn: date('created_on', { mode: 'string' }).notNull(),
    nextChargeOn: date('next_charge_on', { mode: 'string' }).notNull(),
    lastChargedOn: date('last_charged_on', { mode: 'string' }),
    /** Lançamentos já gerados (histórico; não diminui se um gerado for apagado). */
    generatedCount: integer('generated_count').notNull().default(0),
    createdByUserId: uuid('created_by_user_id').notNull(),
    canceledAt: timestamp('canceled_at', { withTimezone: true, mode: 'date' }),
    ...timestamps,
  },
  (t) => [
    check(
      'recurring_expenses_owner_xor_household_chk',
      sql`(owner_id is null) <> (household_id is null)`,
    ),
    check('recurring_expenses_type_chk', sql`type in ('expense', 'income')`),
    // Casal: só despesa (ADR 0011); receita recorrente só no pessoal.
    check(
      'recurring_expenses_household_expense_chk',
      sql`household_id is null or type = 'expense'`,
    ),
    check('recurring_expenses_amount_positive_chk', sql`amount_cents > 0`),
    check(
      'recurring_expenses_description_len_chk',
      sql`char_length(btrim(description)) between 1 and 200`,
    ),
    check(
      'recurring_expenses_payment_method_chk',
      sql`payment_method is null or payment_method in ('pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other')`,
    ),
    check(
      'recurring_expenses_bank_chk',
      sql`bank is null or bank in ('bradesco', 'itau', 'nubank', 'other')`,
    ),
    // Pessoal sempre com banco; casal nunca.
    check('recurring_expenses_bank_context_chk', sql`(household_id is null) = (bank is not null)`),
    check('recurring_expenses_day_chk', sql`day_of_month between 1 and 31`),
    check('recurring_expenses_generated_count_chk', sql`generated_count >= 0`),
    check(
      'recurring_expenses_owner_is_creator_chk',
      sql`owner_id is null or owner_id = created_by_user_id`,
    ),
    check(
      'recurring_expenses_charge_dates_chk',
      sql`next_charge_on >= created_on and next_charge_on >= starts_on
        and (last_charged_on is null or last_charged_on < next_charge_on)`,
    ),
    foreignKey({
      name: 'recurring_expenses_owner_id_fk',
      columns: [t.ownerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'recurring_expenses_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'recurring_expenses_owner_category_fk',
      columns: [t.categoryId, t.ownerId, t.type],
      foreignColumns: [categories.id, categories.ownerId, categories.kind],
    }),
    foreignKey({
      name: 'recurring_expenses_household_category_fk',
      columns: [t.categoryId, t.householdId, t.type],
      foreignColumns: [categories.id, categories.householdId, categories.kind],
    }),
    foreignKey({
      name: 'recurring_expenses_household_creator_fk',
      columns: [t.householdId, t.createdByUserId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }),
    foreignKey({
      name: 'recurring_expenses_created_by_user_id_fk',
      columns: [t.createdByUserId],
      foreignColumns: [users.id],
    }),
    // Rotina diária: ativos vencidos de quem criou (a geração roda no scope dele).
    index('recurring_expenses_due_idx')
      .on(t.createdByUserId, t.nextChargeOn)
      .where(sql`canceled_at is null`),
    // Listagem por contexto.
    index('recurring_expenses_owner_idx')
      .on(t.ownerId)
      .where(sql`owner_id is not null`),
    index('recurring_expenses_household_idx')
      .on(t.householdId)
      .where(sql`household_id is not null`),
    // "Categoria em uso por recorrente" (excluir categoria).
    index('recurring_expenses_category_idx').on(t.categoryId),
  ],
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id'),
    householdId: uuid('household_id'),
    type: text('type', { enum: TRANSACTION_TYPES }).notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    description: text('description').notNull(),
    paymentMethod: text('payment_method', { enum: PAYMENT_METHODS }),
    /** Banco (só pessoal); `null` no casal e nos pessoais antigos (a aplicação exige nos novos). */
    bank: text('bank', { enum: BANKS }),
    categoryId: uuid('category_id').notNull(),
    paidByUserId: uuid('paid_by_user_id'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    installmentGroupId: uuid('installment_group_id'),
    installmentNumber: smallint('installment_number'),
    installmentTotal: smallint('installment_total'),
    /** Gerado por um gasto recorrente (ADR 0027); `null` se comum ou se o recorrente sumiu. */
    recurringId: uuid('recurring_id'),
    /** Mês da cobrança (`YYYY-MM-01`), imutável: com `recurring_id`, impede gerar o mesmo mês 2×. */
    recurringMonth: date('recurring_month', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [
    check(
      'transactions_owner_xor_household_chk',
      sql`(owner_id is null) <> (household_id is null)`,
    ),
    check('transactions_type_chk', sql`type in ('expense', 'income')`),
    check('transactions_amount_positive_chk', sql`amount_cents > 0`),
    check('transactions_household_expense_only_chk', sql`household_id is null or type = 'expense'`),
    check(
      'transactions_paid_by_household_only_chk',
      sql`(household_id is null) = (paid_by_user_id is null)`,
    ),
    check(
      'transactions_payment_method_chk',
      sql`payment_method is null or payment_method in ('pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other')`,
    ),
    check(
      'transactions_bank_chk',
      sql`bank is null or bank in ('bradesco', 'itau', 'nubank', 'other')`,
    ),
    check('transactions_household_no_bank_chk', sql`household_id is null or bank is null`),
    check(
      'transactions_description_len_chk',
      sql`char_length(btrim(description)) between 1 and 200`,
    ),
    check(
      'transactions_installment_chk',
      sql`(installment_group_id is null and installment_number is null and installment_total is null)
        or (installment_group_id is not null and installment_total between 2 and 120
            and installment_number between 1 and installment_total)`,
    ),
    foreignKey({
      name: 'transactions_owner_id_fk',
      columns: [t.ownerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'transactions_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    // Categoria do mesmo dono / casal e do mesmo tipo (MATCH SIMPLE: só a do contexto vale).
    foreignKey({
      name: 'transactions_owner_category_fk',
      columns: [t.categoryId, t.ownerId, t.type],
      foreignColumns: [categories.id, categories.ownerId, categories.kind],
    }),
    foreignKey({
      name: 'transactions_household_category_fk',
      columns: [t.categoryId, t.householdId, t.type],
      foreignColumns: [categories.id, categories.householdId, categories.kind],
    }),
    // Quem pagou é membro do casal.
    foreignKey({
      name: 'transactions_paid_by_member_fk',
      columns: [t.householdId, t.paidByUserId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }),
    foreignKey({
      name: 'transactions_created_by_user_id_fk',
      columns: [t.createdByUserId],
      foreignColumns: [users.id],
    }),
    unique('transactions_installment_uq').on(t.installmentGroupId, t.installmentNumber),
    check(
      'transactions_recurring_month_chk',
      sql`(recurring_id is null or recurring_month is not null)
        and (recurring_month is null or extract(day from recurring_month) = 1)`,
    ),
    foreignKey({
      name: 'transactions_recurring_id_fk',
      columns: [t.recurringId],
      foreignColumns: [recurringExpenses.id],
    }).onDelete('set null'),
    // Uma cobrança por recorrente e mês (NULLs distintos: lançamentos comuns não colidem).
    unique('transactions_recurring_month_uq').on(t.recurringId, t.recurringMonth),
    // Listagem/resumo por período (dashboard) — parciais por contexto.
    index('transactions_owner_occurred_idx')
      .on(t.ownerId, t.occurredOn.desc(), t.id.desc())
      .where(sql`owner_id is not null`),
    index('transactions_household_occurred_idx')
      .on(t.householdId, t.occurredOn.desc(), t.id.desc())
      .where(sql`household_id is not null`),
    // Soma por categoria no período.
    index('transactions_owner_category_occurred_idx')
      .on(t.ownerId, t.categoryId, t.occurredOn)
      .where(sql`owner_id is not null`),
    index('transactions_household_category_occurred_idx')
      .on(t.householdId, t.categoryId, t.occurredOn)
      .where(sql`household_id is not null`),
    // Gastos por pessoa e saldo do casal.
    index('transactions_household_paid_by_occurred_idx')
      .on(t.householdId, t.paidByUserId, t.occurredOn)
      .where(sql`household_id is not null`),
    // Busca por descrição (ILIKE '%termo%') — pg_trgm (migração 0003).
    index('transactions_description_trgm_idx').using('gin', sql`description gin_trgm_ops`),
  ],
);

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id'),
    householdId: uuid('household_id'),
    categoryId: uuid('category_id').notNull(),
    /** Primeiro dia do mês (`YYYY-MM-01`). */
    month: date('month', { mode: 'string' }).notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    ...timestamps,
  },
  (t) => [
    check('budgets_owner_xor_household_chk', sql`(owner_id is null) <> (household_id is null)`),
    check('budgets_amount_positive_chk', sql`amount_cents > 0`),
    check('budgets_month_first_day_chk', sql`extract(day from month) = 1`),
    foreignKey({
      name: 'budgets_owner_id_fk',
      columns: [t.ownerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'budgets_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'budgets_owner_category_fk',
      columns: [t.categoryId, t.ownerId],
      foreignColumns: [categories.id, categories.ownerId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'budgets_household_category_fk',
      columns: [t.categoryId, t.householdId],
      foreignColumns: [categories.id, categories.householdId],
    }).onDelete('cascade'),
    // Um orçamento por categoria/mês; a ordem (contexto, mês, categoria) atende "orçamentos do mês".
    uniqueIndex('budgets_owner_month_category_uq')
      .on(t.ownerId, t.month, t.categoryId)
      .where(sql`owner_id is not null`),
    uniqueIndex('budgets_household_month_category_uq')
      .on(t.householdId, t.month, t.categoryId)
      .where(sql`household_id is not null`),
  ],
);

/** Acerto entre membros: abate o saldo; **não é gasto** (ADR 0011). Só existe no casal. */
export const settlements = pgTable(
  'settlements',
  {
    id: uuid('id').primaryKey(),
    householdId: uuid('household_id').notNull(),
    fromUserId: uuid('from_user_id').notNull(),
    toUserId: uuid('to_user_id').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    settledOn: date('settled_on', { mode: 'string' }).notNull(),
    note: text('note'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    ...timestamps,
  },
  (t) => [
    check('settlements_amount_positive_chk', sql`amount_cents > 0`),
    check('settlements_distinct_members_chk', sql`from_user_id <> to_user_id`),
    check('settlements_note_len_chk', sql`note is null or char_length(note) <= 200`),
    foreignKey({
      name: 'settlements_household_id_fk',
      columns: [t.householdId],
      foreignColumns: [households.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'settlements_from_member_fk',
      columns: [t.householdId, t.fromUserId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }),
    foreignKey({
      name: 'settlements_to_member_fk',
      columns: [t.householdId, t.toUserId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }),
    foreignKey({
      name: 'settlements_created_by_user_id_fk',
      columns: [t.createdByUserId],
      foreignColumns: [users.id],
    }),
    index('settlements_household_settled_idx').on(t.householdId, t.settledOn.desc()),
  ],
);

/**
 * Ponto de partida do saldo transportado (ADR 0028, "Status financeiro"): **só pessoal**, no
 * máximo um por usuário. Vale para o FIM de `balance_on`: lançamentos com data ≤ essa data são
 * ignorados e o acumulado começa em `amount_cents` (com sinal: negativo = "estava devendo").
 * Só `owner_id` (não existe ponto de partida do casal): a regra "exatamente um de owner/household"
 * fica garantida por `owner_id not null` — não há coluna de casal. RLS forçado (migração 0014).
 */
export const startingBalances = pgTable(
  'starting_balances',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id').notNull(),
    balanceOn: date('balance_on', { mode: 'string' }).notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    ...timestamps,
  },
  (t) => [
    check(
      'starting_balances_amount_range_chk',
      sql`amount_cents between -10000000000 and 10000000000`,
    ),
    foreignKey({
      name: 'starting_balances_owner_id_fk',
      columns: [t.ownerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    // No máximo um por usuário (e a busca por dono usa o próprio índice único).
    unique('starting_balances_owner_uq').on(t.ownerId),
  ],
);
