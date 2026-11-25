import { z } from 'zod';
import {
  categoryColorIndexSchema,
  categoryCustomColorSchema,
  categoryRefSchema,
} from './categories.js';
import {
  contextKindSchema,
  contextQuerySchema,
  contextShape,
  monthStatusSchema,
  periodSchema,
  refineContext,
} from './context.js';
import { centsSchema, isoDateSchema, positiveCentsSchema, yearMonthSchema } from './primitives.js';
import { transactionSchema } from './transactions.js';

/**
 * Query comum dos resumos: contexto + mês (`YYYY-MM`, padrão = mês corrente em São Paulo).
 * Mês em andamento é contado **até hoje** (`isPartialMonth`); mês passado, inteiro; mês futuro,
 * inteiro com o que já está lançado (parcelas) — ver `monthStatus`.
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
  /** `true` só no mês em andamento (= `monthStatus === 'current'`). */
  isPartialMonth: z.boolean(),
  monthStatus: monthStatusSchema,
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
  /**
   * Mês anterior no **mesmo intervalo de dias** quando o mês está em andamento. Num mês futuro,
   * o anterior é contado pela regra dele (até hoje se for o mês corrente; inteiro se futuro).
   */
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
  /** Dias contados: o mês corrente vai só até hoje, mesmo numa série que chega ao futuro. */
  period: periodSchema,
  monthStatus: monthStatusSchema,
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  balanceCents: centsSchema,
});

export const evolutionQuerySchema = z
  .object({ ...contextShape, month: yearMonthSchema.optional(), categoryId: z.uuid().optional() })
  .superRefine(refineContext);

/**
 * Série mensal (evolução: 12 meses; fluxo de caixa: 6), terminando em `month`. Se `month` é
 * futuro, a série inclui os meses futuros (só o já lançado) e o corrente até hoje.
 */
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
  monthStatus: monthStatusSchema,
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
      colorIndex: categoryColorIndexSchema,
      customColor: categoryCustomColorSchema,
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

// ─── Até onde vai o seletor de mês ────────────────────────────────────────────────────────

/**
 * `GET /api/dashboard/month-range` — contexto como na lista de lançamentos: `all` = pessoais do
 * usuário + casais ativos dele; `personal`; `household` (+ `householdId`, fora do scope → 404).
 */
export const monthRangeQuerySchema = z
  .object({
    context: z.enum(['all', 'personal', 'household']).default('all'),
    householdId: z.uuid().optional(),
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
export type MonthRangeQuery = z.infer<typeof monthRangeQuerySchema>;

/** Quantos meses à frente do corrente o seletor oferece, no máximo. */
export const MONTH_SELECTOR_MAX_FUTURE_MONTHS = 24;

/**
 * Primeiro e último mês com lançamento **visível ao usuário** no contexto (`null` sem nenhum)
 * e o mês corrente (São Paulo). `lastMonth` é o real (sem limite); o seletor vai até
 * `maxSelectableMonth` = o maior entre o corrente e `lastMonth`, limitado a 24 meses à frente.
 */
export const monthRangeResponseSchema = z.object({
  context: z.enum(['all', 'personal', 'household']),
  householdId: z.uuid().nullable(),
  currentMonth: yearMonthSchema,
  firstMonth: yearMonthSchema.nullable(),
  lastMonth: yearMonthSchema.nullable(),
  /** Último mês que o seletor oferece (≥ `currentMonth`, ≤ corrente + 24). */
  maxSelectableMonth: yearMonthSchema,
});
export type MonthRangeDto = z.infer<typeof monthRangeResponseSchema>;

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

/** Blocos do painel pessoal (ordem = ordem padrão). */
export const personalWidgetIdSchema = z.enum([
  'summary',
  'evolution',
  'spending-by-category',
  'cash-flow',
  'top-expenses',
  'budget-vs-actual',
  'upcoming-installments',
]);
export type PersonalWidgetId = z.infer<typeof personalWidgetIdSchema>;

/**
 * Blocos do painel do casal (ordem = ordem padrão). "Saldo do acerto" e Membros/Sair **não**
 * são blocos: ficam fixos, fora do layout.
 */
export const householdWidgetIdSchema = z.enum([
  'household-summary',
  'paid-by-month',
  'household-by-category',
  'recent-household-expenses',
  'settlements',
]);
export type HouseholdWidgetId = z.infer<typeof householdWidgetIdSchema>;

export type WidgetId = PersonalWidgetId | HouseholdWidgetId;

export const widgetSizeSchema = z.enum(['sm', 'md', 'lg']);
/** sm = 1/3 · md = 2/3 (no casal, metade) · lg = linha inteira. */
export type WidgetSize = z.infer<typeof widgetSizeSchema>;

const ALL_SIZES = ['sm', 'md', 'lg'] as const;
const HOUSEHOLD_SIZES = ['md', 'lg'] as const;

/** Tamanhos permitidos por bloco (o primeiro **não** é o padrão; o front decide o padrão). */
export const widgetAllowedSizes: Record<WidgetId, readonly WidgetSize[]> = {
  summary: ['lg'],
  evolution: ALL_SIZES,
  'spending-by-category': ALL_SIZES,
  'cash-flow': ALL_SIZES,
  'top-expenses': ALL_SIZES,
  'budget-vs-actual': ALL_SIZES,
  'upcoming-installments': ['sm', 'md'],
  'household-summary': ['lg'],
  'paid-by-month': HOUSEHOLD_SIZES,
  'household-by-category': HOUSEHOLD_SIZES,
  'recent-household-expenses': HOUSEHOLD_SIZES,
  settlements: HOUSEHOLD_SIZES,
};

/**
 * Formato genérico (leitura): lista ordenada de blocos. A validação por contexto (ids do
 * contexto certo, sem duplicados, tamanho permitido) é feita no salvamento
 * (`saveDashboardLayoutBodySchema` / `validateDashboardLayout`). Ids que faltarem são
 * permitidos: o front acrescenta os blocos novos no fim.
 */
export const dashboardLayoutSchema = z.object({
  version: z.literal(1),
  widgets: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{1,40}$/),
        visible: z.boolean(),
        size: widgetSizeSchema.optional(),
      }),
    )
    .max(40),
});
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

/** Problemas do layout para o contexto (vazio = válido). `path` relativo ao layout. */
export function validateDashboardLayout(
  context: 'personal' | 'household',
  layout: DashboardLayout,
): { path: (string | number)[]; message: string }[] {
  const ids = context === 'personal' ? personalWidgetIdSchema : householdWidgetIdSchema;
  const label = context === 'personal' ? 'pessoal' : 'do casal';
  const seen = new Set<string>();
  const issues: { path: (string | number)[]; message: string }[] = [];
  layout.widgets.forEach((widget, i) => {
    const parsed = ids.safeParse(widget.id);
    if (!parsed.success) {
      issues.push({ path: ['widgets', i, 'id'], message: `Bloco desconhecido no painel ${label}` });
      return;
    }
    if (seen.has(widget.id)) {
      issues.push({ path: ['widgets', i, 'id'], message: 'Bloco repetido no layout' });
    }
    seen.add(widget.id);
    if (widget.size && !widgetAllowedSizes[parsed.data].includes(widget.size)) {
      issues.push({
        path: ['widgets', i, 'size'],
        message: `Tamanho não permitido para este bloco (use ${widgetAllowedSizes[parsed.data].join(', ')})`,
      });
    }
  });
  return issues;
}

export const dashboardLayoutResponseSchema = z.object({
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  /** `null` = ainda não salvo (o front usa o layout padrão). */
  layout: dashboardLayoutSchema.nullable(),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const saveDashboardLayoutBodySchema = z
  .object({ ...contextShape, layout: dashboardLayoutSchema })
  .superRefine((value, ctx) => {
    refineContext(value, ctx);
    for (const issue of validateDashboardLayout(value.context, value.layout)) {
      ctx.addIssue({ code: 'custom', path: ['layout', ...issue.path], message: issue.message });
    }
  });
export type SaveDashboardLayoutBody = z.infer<typeof saveDashboardLayoutBodySchema>;

// ─── Próximas parcelas ────────────────────────────────────────────────────────────────────

export const upcomingInstallmentsQuerySchema = contextQuerySchema;

/**
 * `GET /api/dashboard/upcoming-installments` — parcelas (despesas parceladas) com data
 * **depois de hoje** (São Paulo). `items`: as 6 próximas por data; `months`: soma por mês
 * (próximos meses com parcela, no máximo 12); `totalCents`: soma de **todas** as futuras.
 */
export const upcomingInstallmentsResponseSchema = z.object({
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  totalCents: centsSchema,
  months: z.array(z.object({ month: yearMonthSchema, totalCents: centsSchema })),
  items: z.array(
    z.object({
      transactionId: z.uuid(),
      /** Compra (`installment_group_id`) — abre `GET /api/transactions/installments/:groupId`. */
      groupId: z.uuid(),
      description: z.string(),
      categoryId: z.uuid().nullable(),
      amountCents: positiveCentsSchema,
      date: isoDateSchema,
      installment: z.object({
        number: z.number().int().min(1),
        total: z.number().int().min(2),
      }),
    }),
  ),
});
export type UpcomingInstallmentsDto = z.infer<typeof upcomingInstallmentsResponseSchema>;
