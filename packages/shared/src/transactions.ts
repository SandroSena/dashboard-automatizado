import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import {
  isoDateSchema,
  paymentMethodSchema,
  positiveCentsSchema,
  transactionTypeSchema,
} from './primitives.js';

export const descriptionSchema = z.string().trim().min(1).max(200);

export const installmentSchema = z.object({
  groupId: z.uuid(),
  number: z.number().int().min(1),
  total: z.number().int().min(2),
});

export const transactionSchema = z.object({
  id: z.uuid(),
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  type: transactionTypeSchema,
  amountCents: positiveCentsSchema,
  occurredOn: isoDateSchema,
  description: z.string(),
  paymentMethod: paymentMethodSchema.nullable(),
  category: categoryRefSchema,
  /** Quem pagou (só no casal). */
  paidByUserId: z.uuid().nullable(),
  createdByUserId: z.uuid(),
  installment: installmentSchema.nullable(),
});
export type TransactionDto = z.infer<typeof transactionSchema>;

/**
 * `POST /api/transactions`. Casal: só despesa e `paidByUserId` obrigatório (membro ativo).
 * `installments` (2–120) gera N lançamentos mensais vinculados; o resto dos centavos vai na 1ª.
 */
export const createTransactionBodySchema = z
  .object({
    ...contextShape,
    type: transactionTypeSchema,
    amountCents: positiveCentsSchema,
    categoryId: z.uuid(),
    occurredOn: isoDateSchema,
    description: descriptionSchema,
    paymentMethod: paymentMethodSchema.nullable().optional(),
    paidByUserId: z.uuid().optional(),
    installments: z.number().int().min(2).max(120).optional(),
  })
  .superRefine((v, ctx) => {
    refineContext(v, ctx);
    if (v.context === 'household') {
      if (v.type !== 'expense') {
        ctx.addIssue({ code: 'custom', path: ['type'], message: 'O casal só registra despesas' });
      }
      if (!v.paidByUserId) {
        ctx.addIssue({ code: 'custom', path: ['paidByUserId'], message: 'Informe quem pagou' });
      }
    } else if (v.paidByUserId) {
      ctx.addIssue({
        code: 'custom',
        path: ['paidByUserId'],
        message: 'Lançamento pessoal não tem "quem pagou"',
      });
    }
  });
export type CreateTransactionBody = z.infer<typeof createTransactionBodySchema>;

export const createTransactionResponseSchema = z.object({ items: z.array(transactionSchema) });

/** `PATCH /api/transactions/:id` — só este lançamento (também numa série parcelada). */
export const updateTransactionBodySchema = z
  .object({
    type: transactionTypeSchema.optional(),
    amountCents: positiveCentsSchema.optional(),
    categoryId: z.uuid().optional(),
    occurredOn: isoDateSchema.optional(),
    description: descriptionSchema.optional(),
    paymentMethod: paymentMethodSchema.nullable().optional(),
    paidByUserId: z.uuid().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para alterar');
export type UpdateTransactionBody = z.infer<typeof updateTransactionBodySchema>;

/** Parcelado: `this` = só esta parcela; `following` = esta e as próximas. */
export const deleteTransactionQuerySchema = z.object({
  scope: z.enum(['this', 'following']).default('this'),
});
export const deleteTransactionResponseSchema = z.object({ deletedIds: z.array(z.uuid()) });

export const listTransactionsQuerySchema = z
  .object({
    /** `all` = pessoais + casais do usuário. */
    context: z.enum(['all', 'personal', 'household']).default('all'),
    householdId: z.uuid().optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    categoryId: z.uuid().optional(),
    type: transactionTypeSchema.optional(),
    paymentMethod: paymentMethodSchema.optional(),
    /** Só com `context=household`: quem pagou (membro ou ex-membro do casal). */
    paidByUserId: z.uuid().optional(),
    /** Busca por descrição (sem diferenciar maiúsculas). */
    q: z.string().trim().min(1).max(100).optional(),
    cursor: z
      .string()
      .max(200)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .superRefine((v, ctx) => {
    if (v.context === 'household' && !v.householdId) {
      ctx.addIssue({ code: 'custom', path: ['householdId'], message: 'Informe o casal' });
    }
    if (v.context !== 'household' && v.householdId) {
      ctx.addIssue({
        code: 'custom',
        path: ['householdId'],
        message: 'householdId só vale para o contexto do casal',
      });
    }
    if (v.from && v.to && v.from > v.to) {
      ctx.addIssue({ code: 'custom', path: ['from'], message: 'Início deve ser antes do fim' });
    }
  });
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

export const listTransactionsResponseSchema = z.object({
  items: z.array(transactionSchema),
  /** Opaco; repasse em `cursor` para a próxima página. `null` = fim. */
  nextCursor: z.string().nullable(),
});
export type ListTransactionsResponse = z.infer<typeof listTransactionsResponseSchema>;

/** `GET /api/search` — só procura lançamentos existentes (nunca cria). */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});
export const searchGroupSchema = z.object({
  total: z.number().int(),
  items: z.array(transactionSchema),
});
export const searchResponseSchema = z.object({
  query: z.string(),
  total: z.number().int(),
  personal: searchGroupSchema,
  households: z.array(
    searchGroupSchema.extend({ householdId: z.uuid(), householdName: z.string() }),
  ),
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;
