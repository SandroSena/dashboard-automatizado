import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import {
  bankSchema,
  isoDateSchema,
  paymentMethodSchema,
  positiveCentsSchema,
  transactionTypeSchema,
} from './primitives.js';
import { descriptionSchema, transactionSchema } from './transactions.js';

/**
 * Recorrentes (ADR 0027): lançamento de **valor fixo** gerado automaticamente todo mês no dia de
 * cobrança (mês sem esse dia → último dia), até ser cancelado. Despesa (pessoal ou do casal) ou
 * — revisão 2026-12-01 — **receita só pessoal** (ex.: salário fixo). Contas e receitas de valor
 * variável (luz, água, gás, salário variável) não são recorrentes. O tipo não muda depois de
 * criado.
 */
export const RECURRING_HOUSEHOLD_ONLY_EXPENSE =
  'No casal, recorrente é só despesa: receita recorrente só no pessoal';

/** Dia de cobrança (1–31). */
export const dayOfMonthSchema = z.number().int().min(1).max(31);

export const recurringStatusSchema = z.enum(['active', 'canceled']);
export type RecurringStatus = z.infer<typeof recurringStatusSchema>;

export const recurringSchema = z.object({
  id: z.uuid(),
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  /** `expense` (pessoal ou casal) ou `income` (só pessoal). Imutável depois de criado. */
  type: transactionTypeSchema,
  description: z.string(),
  amountCents: positiveCentsSchema,
  category: categoryRefSchema,
  paymentMethod: paymentMethodSchema.nullable(),
  /** Só pessoal (sempre preenchido); `null` no casal. */
  bank: bankSchema.nullable(),
  dayOfMonth: dayOfMonthSchema,
  /** Data de início informada (pode ser no passado: meses anteriores nunca são lançados). */
  startsOn: isoDateSchema,
  /**
   * Próxima cobrança ainda não lançada ("vale a partir de": uma alteração feita agora vale a
   * partir desta data); `null` se cancelado.
   */
  nextOccurrenceOn: isoDateSchema.nullable(),
  /** As próximas 3 datas de cobrança (calculadas no servidor; vazio se cancelado). */
  nextOccurrences: z.array(isoDateSchema).max(3),
  /** Data da última cobrança lançada (`null` = nenhuma ainda). */
  lastOccurrenceOn: isoDateSchema.nullable(),
  /** Quantos lançamentos já foram gerados (histórico: apagar um gerado não diminui). */
  generatedCount: z.number().int().min(0),
  status: recurringStatusSchema,
  canceledAt: z.iso.datetime().nullable(),
  createdByUserId: z.uuid(),
  /** Casal: quem "pagou" os lançamentos gerados (sempre quem criou). Pessoal: `null`. */
  paidByUserId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});
export type RecurringDto = z.infer<typeof recurringSchema>;

/**
 * `POST /api/recurring`. `type` opcional, padrão `expense`; `income` só no pessoal (casal → 400
 * "No casal, recorrente é só despesa…"). A categoria tem de ser do mesmo tipo (422). `bank`
 * obrigatório no pessoal e proibido no casal (mesmas regras do lançamento). `startsOn` padrão =
 * hoje (São Paulo).
 */
export const createRecurringBodySchema = z
  .object({
    ...contextShape,
    type: transactionTypeSchema.optional(),
    description: descriptionSchema,
    amountCents: positiveCentsSchema,
    categoryId: z.uuid(),
    paymentMethod: paymentMethodSchema.nullable().optional(),
    bank: bankSchema.optional(),
    dayOfMonth: dayOfMonthSchema,
    startsOn: isoDateSchema.optional(),
  })
  .superRefine((v, ctx) => {
    refineContext(v, ctx);
    if (v.type === 'income' && v.context === 'household') {
      ctx.addIssue({ code: 'custom', path: ['type'], message: RECURRING_HOUSEHOLD_ONLY_EXPENSE });
    }
    if (v.context === 'household' && v.bank !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['bank'],
        message: 'Recorrente do casal não tem banco',
      });
    }
    if (v.context !== 'household' && v.bank === undefined) {
      ctx.addIssue({ code: 'custom', path: ['bank'], message: 'Informe o banco' });
    }
  });
export type CreateRecurringBody = z.infer<typeof createRecurringBodySchema>;

/**
 * `PATCH /api/recurring/:id`. Vale a partir da próxima cobrança ainda não lançada (inclusive a
 * deste mês, se ainda não saiu); lançamentos já gerados não mudam. `startsOn` só antes da 1ª
 * cobrança; `bank` só no pessoal (não volta a ficar vazio). Cancelado → 409 `recurring_canceled`.
 * `type` é imutável: aceito só para conferência — diferente do atual → 422.
 */
export const updateRecurringBodySchema = z
  .object({
    type: transactionTypeSchema.optional(),
    description: descriptionSchema.optional(),
    amountCents: positiveCentsSchema.optional(),
    categoryId: z.uuid().optional(),
    paymentMethod: paymentMethodSchema.nullable().optional(),
    bank: bankSchema.optional(),
    dayOfMonth: dayOfMonthSchema.optional(),
    startsOn: isoDateSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para alterar');
export type UpdateRecurringBody = z.infer<typeof updateRecurringBodySchema>;

/** Resposta de criar/alterar: o recorrente + lançamentos gerados na hora (cobrança que já venceu). */
export const recurringChangeResponseSchema = z.object({
  recurring: recurringSchema,
  generated: z.array(transactionSchema),
});
export type RecurringChangeResponse = z.infer<typeof recurringChangeResponseSchema>;

export const listRecurringQuerySchema = z
  .object({
    /** `all` = pessoais + casais do usuário. */
    context: z.enum(['all', 'personal', 'household']).default('all'),
    householdId: z.uuid().optional(),
    /** Padrão `active`. */
    status: z.enum(['active', 'canceled', 'all']).default('active'),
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
  });
export type ListRecurringQuery = z.infer<typeof listRecurringQuerySchema>;

/**
 * Resumo da lista (o front não calcula dinheiro). Conta só os **ativos que já começaram**
 * (`startsOn` ≤ hoje, São Paulo) entre os itens da lista — cancelados e futuros ficam de fora
 * mesmo com `status=all`.
 */
export const recurringSummarySchema = z.object({
  /** Σ `amountCents` das **despesas** ativas já iniciadas da lista (no casal, o valor cheio). */
  monthlyTotalCents: z.number().int().min(0),
  /**
   * Σ `amountCents` das **receitas** recorrentes ativas já iniciadas da lista (só pessoais; com
   * `context=household` é sempre 0).
   */
  monthlyIncomeCents: z.number().int().min(0),
  /**
   * Só com `context=household` ("sua metade"); `null` em `personal`/`all`. Somado recorrente a
   * recorrente pela regra 50/50 (só despesas — o casal não tem receita): quem criou (o `paidByUserId` dos gerados) arca com o centavo
   * ímpar, o outro membro deve `floor(amountCents/2)`. Ex.: 8975 criado por Sandro → Sandro
   * 4488, Laura 4487.
   */
  yourShareCents: z.number().int().min(0).nullable(),
});
export type RecurringSummaryDto = z.infer<typeof recurringSummarySchema>;

export const listRecurringResponseSchema = z.object({
  items: z.array(recurringSchema),
  summary: recurringSummarySchema,
});
export type ListRecurringResponse = z.infer<typeof listRecurringResponseSchema>;

/**
 * `POST /api/recurring/preview` — prévia das datas **sem gravar nada**. Aceita o mesmo corpo da
 * criação (campos além destes são ignorados; só `dayOfMonth`/`startsOn` são validados) ou, na
 * edição, `recurringId` + os campos do PATCH (`dayOfMonth`/`startsOn` omitidos = os atuais).
 */
export const previewRecurringBodySchema = z
  .object({
    dayOfMonth: dayOfMonthSchema.optional(),
    startsOn: isoDateSchema.optional(),
    recurringId: z.uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.recurringId === undefined && v.dayOfMonth === undefined) {
      ctx.addIssue({ code: 'custom', path: ['dayOfMonth'], message: 'Informe o dia de cobrança' });
    }
  });
export type PreviewRecurringBody = z.infer<typeof previewRecurringBodySchema>;

export const previewRecurringResponseSchema = z.object({
  /** 1ª cobrança se salvar agora (= `nextOccurrences[0]`). */
  firstOccurrenceOn: isoDateSchema,
  /** As próximas 3 cobranças (mês curto → último dia). */
  nextOccurrences: z.array(isoDateSchema).length(3),
  /**
   * A 1ª cobrança é hoje (ou, na edição, um dia que já passou no mês ainda não cobrado): ao
   * salvar ela é lançada na hora (`generated`).
   */
  generatesOnSave: z.boolean(),
});
export type PreviewRecurringResponse = z.infer<typeof previewRecurringResponseSchema>;
