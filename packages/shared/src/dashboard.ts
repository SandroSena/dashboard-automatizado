import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { contextKindSchema, contextShape, periodSchema, refineContext } from './context.js';
import { centsSchema, positiveCentsSchema, yearMonthSchema } from './primitives.js';
import { transactionSchema } from './transactions.js';

/**
 * Query comum dos resumos: contexto + mês (`YYYY-MM`, padrão = mês corrente em São Paulo).
 * Mês em andamento é contado **até hoje** (`isPartialMonth`).
 */
export const dashboardQuerySchema = z
  .object({ ...contextShape, month: yearMonthSchema.optional() })
  .superRefine(refineContext);
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const contextFields = {
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  month: yearMonthSchema,
  period: periodSchema,
  isPartialMonth: z.boolean(),
};

const totalsSchema = z.object({
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  /** receitas − despesas. */
  balanceCents: centsSchema,
  /** saldo / receitas; `null` quando não há receita (exibir "—"). */
  savingsRate: z.number().nullable(),
});

export const monthlySummarySchema = z.object({
  ...contextFields,
  ...totalsSchema.shape,
  /** Mês anterior no **mesmo intervalo de dias** quando o mês está em andamento. */
  previous: totalsSchema.extend({ month: yearMonthSchema, period: periodSchema }),
  change: z.object({
    incomeCents: centsSchema,
    expenseCents: centsSchema,
    balanceCents: centsSchema,
    /** Variação relativa (0.1 = +10%); `null` quando o anterior é zero. */
    incomeRatio: z.number().nullable(),
    expenseRatio: z.number().nullable(),
  }),
});
export type MonthlySummaryDto = z.infer<typeof monthlySummarySchema>;

export const spendingByCategorySchema = z.object({
  ...contextFields,
  totalCents: centsSchema,
  items: z.array(
    z.object({
      category: categoryRefSchema,
      totalCents: centsSchema,
      count: z.number().int(),
      /** Fração do total de gastos (0–1). */
      share: z.number(),
    }),
  ),
});
export type SpendingByCategoryDto = z.infer<typeof spendingByCategorySchema>;

export const monthlyPointSchema = z.object({
  month: yearMonthSchema,
  period: periodSchema,
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  balanceCents: centsSchema,
});

export const evolutionQuerySchema = z
  .object({ ...contextShape, month: yearMonthSchema.optional(), categoryId: z.uuid().optional() })
  .superRefine(refineContext);

/** Série mensal (evolução: 12 meses; fluxo de caixa: 6), terminando em `month`. */
export const monthlySeriesSchema = z.object({
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  months: z.array(monthlyPointSchema),
});
export type MonthlySeriesDto = z.infer<typeof monthlySeriesSchema>;

export const topExpensesQuerySchema = z
  .object({
    ...contextShape,
    month: yearMonthSchema.optional(),
    limit: z.coerce.number().int().min(1).max(20).default(5),
  })
  .superRefine(refineContext);

export const topExpensesSchema = z.object({
  ...contextFields,
  items: z.array(transactionSchema),
});

export const budgetStatusSchema = z.enum(['ok', 'warning', 'over']);

export const budgetVsActualSchema = z.object({
  ...contextFields,
  totals: z.object({ budgetCents: centsSchema, spentCents: centsSchema }),
  items: z.array(
    z.object({
      budgetId: z.uuid(),
      category: categoryRefSchema,
      budgetCents: positiveCentsSchema,
      spentCents: centsSchema,
      /** orçamento − gasto (negativo quando estourou). */
      remainingCents: centsSchema,
      ratio: z.number(),
      /** ok (< 80%) · warning (80–100%) · over (> 100%). */
      status: budgetStatusSchema,
    }),
  ),
});
export type BudgetVsActualDto = z.infer<typeof budgetVsActualSchema>;

export const consolidatedQuerySchema = z.object({ month: yearMonthSchema.optional() });

/** Consolidado pessoal (só do dono): pessoais + a parte dele (50%) das despesas do casal. */
export const consolidatedSchema = z.object({
  month: yearMonthSchema,
  period: periodSchema,
  isPartialMonth: z.boolean(),
  incomeCents: centsSchema,
  personalExpenseCents: centsSchema,
  householdShareCents: centsSchema,
  totalExpenseCents: centsSchema,
  balanceCents: centsSchema,
  households: z.array(
    z.object({ householdId: z.uuid(), householdName: z.string(), shareCents: centsSchema }),
  ),
  items: z.array(
    z.object({
      /** `system_key` ou `category:<id>` para categorias sem chave. */
      key: z.string(),
      systemKey: z.string().nullable(),
      name: z.string(),
      colorIndex: z.number().int(),
      /** `personal` / `household` só para categorias sem chave (origem). */
      origin: z.enum(['shared_key', 'personal', 'household']),
      personalCents: centsSchema,
      householdShareCents: centsSchema,
      totalCents: centsSchema,
      share: z.number(),
    }),
  ),
});
export type ConsolidatedDto = z.infer<typeof consolidatedSchema>;

// ─── Orçamentos ───────────────────────────────────────────────────────────────────────────

export const listBudgetsQuerySchema = z
  .object({ ...contextShape, month: yearMonthSchema.optional() })
  .superRefine(refineContext);

export const budgetSchema = z.object({
  id: z.uuid(),
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  month: yearMonthSchema,
  category: categoryRefSchema,
  amountCents: positiveCentsSchema,
});
export type BudgetDto = z.infer<typeof budgetSchema>;

export const listBudgetsResponseSchema = z.object({
  month: yearMonthSchema,
  items: z.array(budgetSchema),
});

/** `PUT /api/budgets` — cria ou substitui o orçamento da categoria no mês. */
export const setBudgetBodySchema = z
  .object({
    ...contextShape,
    categoryId: z.uuid(),
    month: yearMonthSchema,
    amountCents: positiveCentsSchema,
  })
  .superRefine(refineContext);
export type SetBudgetBody = z.infer<typeof setBudgetBodySchema>;

// ─── Layout do dashboard ──────────────────────────────────────────────────────────────────

export const dashboardLayoutSchema = z.object({
  version: z.literal(1),
  widgets: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{1,40}$/),
        visible: z.boolean(),
        size: z.enum(['sm', 'md', 'lg']).optional(),
      }),
    )
    .max(40),
});
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const dashboardLayoutResponseSchema = z.object({
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  /** `null` = ainda não salvo (o front usa o layout padrão). */
  layout: dashboardLayoutSchema.nullable(),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const saveDashboardLayoutBodySchema = z
  .object({ ...contextShape, layout: dashboardLayoutSchema })
  .superRefine(refineContext);
