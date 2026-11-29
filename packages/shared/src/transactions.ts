import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import {
  bankFilterSchema,
  bankSchema,
  centsSchema,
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
  /** Banco (só pessoal); `null` no casal e em lançamentos pessoais antigos. */
  bank: bankSchema.nullable(),
  category: categoryRefSchema,
  /** Quem pagou (só no casal). */
  paidByUserId: z.uuid().nullable(),
  createdByUserId: z.uuid(),
  installment: installmentSchema.nullable(),
  /**
   * Gerado por um gasto recorrente (`GET /api/recurring/:id`); `null` = lançamento comum (ou o
   * recorrente não existe mais). Editar/excluir o lançamento não afeta o recorrente.
   */
  recurringId: z.uuid().nullable(),
});
export type TransactionDto = z.infer<typeof transactionSchema>;

/**
 * `POST /api/transactions`. Casal: só despesa e `paidByUserId` obrigatório (membro ativo).
 * `installments` (2–120) gera N lançamentos mensais vinculados; o resto dos centavos vai na 1ª.
 * `bank`: obrigatório no pessoal (todas as parcelas recebem o mesmo); proibido no casal.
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
    /** Obrigatório no pessoal; o casal não tem banco. */
    bank: bankSchema.optional(),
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
      if (v.bank !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['bank'],
          message: 'Lançamento do casal não tem banco',
        });
      }
    } else {
      if (v.paidByUserId) {
        ctx.addIssue({
          code: 'custom',
          path: ['paidByUserId'],
          message: 'Lançamento pessoal não tem "quem pagou"',
        });
      }
      if (v.bank === undefined) {
        ctx.addIssue({ code: 'custom', path: ['bank'], message: 'Informe o banco' });
      }
    }
  });
export type CreateTransactionBody = z.infer<typeof createTransactionBodySchema>;

export const createTransactionResponseSchema = z.object({ items: z.array(transactionSchema) });

/**
 * Edição de parcelado: `this` (padrão) = só esta parcela; `following` = esta e as próximas
 * (número >= o desta); `all` = todas as parcelas da compra. Lançamento não parcelado ignora o
 * escopo (vale `this`).
 */
export const updateTransactionScopeSchema = z.enum(['this', 'following', 'all']);
export type UpdateTransactionScope = z.infer<typeof updateTransactionScopeSchema>;

/**
 * `PATCH /api/transactions/:id`. Com `scope` following/all só mudam `categoryId`, `description`,
 * `paymentMethod`, `bank` e `paidByUserId`; `amountCents`, `occurredOn` e `type` só parcela a
 * parcela (senão 422 `validation_failed`, campo `scope`).
 */
export const updateTransactionBodySchema = z
  .object({
    type: transactionTypeSchema.optional(),
    amountCents: positiveCentsSchema.optional(),
    categoryId: z.uuid().optional(),
    occurredOn: isoDateSchema.optional(),
    description: descriptionSchema.optional(),
    paymentMethod: paymentMethodSchema.nullable().optional(),
    /**
     * Troca o banco — só em lançamento pessoal (no casal → 400). Não aceita `null`: o banco não
     * volta a ficar vazio.
     */
    bank: bankSchema.optional(),
    paidByUserId: z.uuid().optional(),
    /** Padrão `this`. */
    scope: updateTransactionScopeSchema.optional(),
  })
  .refine((v) => Object.keys(v).some((k) => k !== 'scope'), 'Nada para alterar');
export type UpdateTransactionBody = z.infer<typeof updateTransactionBodySchema>;

/** Resposta do PATCH: o lançamento pedido (já editado) + quantas parcelas mudaram (≥ 1). */
export const updateTransactionResponseSchema = transactionSchema.extend({
  updatedCount: z.number().int().min(1),
});
export type UpdateTransactionResponse = z.infer<typeof updateTransactionResponseSchema>;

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
    /**
     * Banco; `none` = só lançamentos **pessoais** sem banco (os antigos). Lançamentos do casal
     * nunca casam com o filtro `bank` (nem com `none`).
     */
    bank: bankFilterSchema.optional(),
    /** Só com `context=household`: quem pagou (membro ou ex-membro do casal). */
    paidByUserId: z.uuid().optional(),
    /** Busca por descrição (sem diferenciar maiúsculas). */
    q: z.string().trim().min(1).max(100).optional(),
    /**
     * `only` = só lançamentos parcelados (inclusive parcelas futuras — a lista não tem limite
     * de data se `from`/`to` não forem informados). Combina com os demais filtros: com o mês
     * (`from`/`to`), só as parcelas daquele mês (uma por compra); sem período, todas.
     */
    installments: z.enum(['only']).optional(),
    /**
     * Só os lançamentos gerados por este recorrente (ADR 0027). Dentro do escopo: recorrente de
     * outra pessoa ou de casal fora do escopo → lista vazia (como `categoryId`).
     */
    recurringId: z.uuid().optional(),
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

// ─── Compra parcelada inteira ─────────────────────────────────────────────────────────────

export const installmentGroupParamSchema = z.object({ groupId: z.uuid() });

/**
 * `past` = antes de hoje · `today` = hoje · `upcoming` = depois de hoje (São Paulo). `today`
 * soma em "já passou" (`paidCents`).
 */
export const installmentStatusSchema = z.enum(['past', 'today', 'upcoming']);
export type InstallmentStatus = z.infer<typeof installmentStatusSchema>;

/** Uma parcela de uma compra (`occurredOn` = data; `status` pelo dia de hoje em São Paulo). */
export const installmentItemSchema = z.object({
  id: z.uuid(),
  number: z.number().int().min(1),
  occurredOn: isoDateSchema,
  amountCents: positiveCentsSchema,
  status: installmentStatusSchema,
  /** Quem pagou esta parcela (só no casal). */
  paidByUserId: z.uuid().nullable(),
});
export type InstallmentItemDto = z.infer<typeof installmentItemSchema>;

/**
 * `GET /api/transactions/installments/:groupId` — a compra parcelada inteira. Visível só a
 * quem vê as parcelas (dono, ou membro **ativo** do casal); senão 404. Descrição, categoria,
 * forma de pagamento, banco e `paidByUserId` vêm da parcela de menor número (cada parcela pode ter sido
 * editada; os valores por parcela estão em `items`).
 */
export const installmentPurchaseSchema = z.object({
  groupId: z.uuid(),
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  type: transactionTypeSchema,
  /** Descrição sem o sufixo " (n/N)" quando houver. */
  description: z.string(),
  category: categoryRefSchema,
  paymentMethod: paymentMethodSchema.nullable(),
  /** Banco da parcela de referência; `null` = casal ou compra pessoal antiga sem banco. */
  bank: bankSchema.nullable(),
  /** Quem pagou (só no casal). */
  paidByUserId: z.uuid().nullable(),
  /** Nº de parcelas declarado na compra. */
  installmentTotal: z.number().int().min(2),
  /** Números de 1..`installmentTotal` que não existem mais (parcela excluída), ex.: `[3]`. */
  missingNumbers: z.array(z.number().int().min(1)),
  /** Soma exata das parcelas que existem hoje (centavos). */
  totalCents: centsSchema,
  /** "Já passou": soma das parcelas com data até hoje (a de hoje — `today` — conta aqui). */
  paidCents: centsSchema,
  /** "Falta pagar": parcelas com data depois de hoje (`upcoming`) = `totalCents − paidCents`. */
  remainingCents: centsSchema,
  /** Parcelas existentes por número (menos que `installmentTotal` se alguma foi excluída). */
  items: z.array(installmentItemSchema),
});
export type InstallmentPurchaseDto = z.infer<typeof installmentPurchaseSchema>;

// ─── Compras parceladas agregadas ("Só parcelados → Por compra") ─────────────────────────

/**
 * `GET /api/transactions/installment-purchases` — uma linha por compra parcelada visível ao
 * usuário (pessoais dele + casais ativos). Com período (`from`/`to`): só compras com alguma
 * parcela no período; sem período: todas. `categoryId`, `type`, `paymentMethod`, `bank` e `q` valem para a parcela de
 * referência (a de menor número que existe — a mesma que dá descrição/categoria à linha).
 * Ordem: com período, data da (última) parcela do período desc; sem período, data da parcela de
 * referência (≈ data da compra) desc; empate por `groupId` desc. Cursor opaco, como em
 * `GET /api/transactions`.
 */
export const listInstallmentPurchasesQuerySchema = z
  .object({
    context: z.enum(['all', 'personal', 'household']).default('all'),
    householdId: z.uuid().optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    categoryId: z.uuid().optional(),
    type: transactionTypeSchema.optional(),
    /** Forma de pagamento da parcela de referência (mesmos valores de `GET /api/transactions`). */
    paymentMethod: paymentMethodSchema.optional(),
    /** Banco da parcela de referência (`none` = pessoais sem banco; casal nunca), como em `GET /api/transactions`. */
    bank: bankFilterSchema.optional(),
    /** Busca na descrição da parcela de referência (sem diferenciar maiúsculas). */
    q: z.string().trim().min(1).max(100).optional(),
    cursor: z
      .string()
      .max(200)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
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
export type ListInstallmentPurchasesQuery = z.infer<typeof listInstallmentPurchasesQuerySchema>;

/**
 * Uma compra na lista agregada. Mesmas regras de `GET /api/transactions/installments/:groupId`
 * (total das parcelas que existem; a de hoje já passou; `remainingCents` = data > hoje).
 */
export const installmentPurchaseSummarySchema = installmentPurchaseSchema
  .omit({ items: true })
  .extend({
    /** Parcelas que existem (pode ser menos que `installmentTotal`). */
    parcelCount: z.number().int().min(1),
    /** Quantas já passaram (data ≤ hoje). */
    paidCount: z.number().int().min(0),
    /** Data da 1ª e da última parcela existentes. */
    firstDate: isoDateSchema,
    lastDate: isoDateSchema,
    /** Parcelas do período pedido (`from`/`to`), por número; `[]` sem período. */
    periodItems: z.array(installmentItemSchema),
    /** Próxima parcela a vencer (data > hoje); `null` = nenhuma a vencer. */
    next: installmentItemSchema.nullable(),
  });
export type InstallmentPurchaseSummaryDto = z.infer<typeof installmentPurchaseSummarySchema>;

export const listInstallmentPurchasesResponseSchema = z.object({
  items: z.array(installmentPurchaseSummarySchema),
  /** Opaco; repasse em `cursor` para a próxima página. `null` = fim. */
  nextCursor: z.string().nullable(),
  /** Quantas compras batem com o filtro (todas as páginas). */
  purchaseCount: z.number().int().min(0),
  /**
   * "Falta pagar ao todo": Σ `remainingCents` de **todas** as compras de **despesa** que batem
   * com o filtro (todas as páginas, não só esta). Receitas parceladas não entram.
   */
  remainingCentsTotal: centsSchema,
});
export type ListInstallmentPurchasesResponse = z.infer<
  typeof listInstallmentPurchasesResponseSchema
>;

/** `GET /api/search` — só procura lançamentos existentes (nunca cria). */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});
/**
 * Resultado agrupado da busca: lançamento avulso (`purchase: null`) ou compra parcelada (uma
 * entrada por compra, mesmo com várias parcelas encontradas). `transaction` = a parcela que
 * representa a compra: a encontrada mais recente com data ≤ hoje; se todas forem futuras, a
 * mais próxima.
 */
export const searchResultSchema = z.object({
  transaction: transactionSchema,
  purchase: z
    .object({
      groupId: z.uuid(),
      /** Descrição sem o sufixo " (n/N)". */
      description: z.string(),
      installmentTotal: z.number().int().min(2),
      /** Parcelas que existem. */
      parcelCount: z.number().int().min(1),
      /** Quantas parcelas da compra a busca encontrou. */
      matchedCount: z.number().int().min(1),
      totalCents: centsSchema,
      paidCents: centsSchema,
      remainingCents: centsSchema,
      /** Data da 1ª e da última parcela existentes. */
      firstDate: isoDateSchema,
      lastDate: isoDateSchema,
      /** Próxima parcela a vencer (data > hoje); `null` = nenhuma. */
      next: installmentItemSchema.nullable(),
    })
    .nullable(),
});
export type SearchResultDto = z.infer<typeof searchResultSchema>;

export const searchGroupSchema = z.object({
  /** Lançamentos encontrados (cada parcela conta). */
  total: z.number().int(),
  /** Lançamentos, um por parcela (contrato anterior; mesmo limite). */
  items: z.array(transactionSchema),
  /** Resultados agrupados por compra (até `limit` por grupo), na ordem por data desc. */
  results: z.array(searchResultSchema),
  /** Quantos resultados agrupados existem (compra parcelada conta 1). */
  resultTotal: z.number().int(),
});
export const searchResponseSchema = z.object({
  query: z.string(),
  total: z.number().int(),
  /** Σ `resultTotal` dos grupos. */
  resultTotal: z.number().int(),
  personal: searchGroupSchema,
  households: z.array(
    searchGroupSchema.extend({ householdId: z.uuid(), householdName: z.string() }),
  ),
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;
