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
import {
  bankSchema,
  centsSchema,
  isoDateSchema,
  positiveCentsSchema,
  yearMonthSchema,
} from './primitives.js';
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

const countSchema = z.number().int().min(0);

const totalsSchema = z.object({
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  /** receitas − despesas. */
  balanceCents: centsSchema,
  /** saldo / receitas; `null` quando não há receita (exibir "—"). */
  savingsRate: z.number().nullable(),
  /** Nº de lançamentos no período contado (receitas + despesas) e por tipo. */
  count: countSchema,
  incomeCount: countSchema,
  expenseCount: countSchema,
});

/**
 * Régua do mês (Fase 7, ADR 0025). `spentShare` = despesas / receitas do período contado
 * (`null` sem receita — no casal, sempre); `monthShare` = dias decorridos / dias do mês
 * (passado = 1, futuro = 0). `status`: `ahead` quando `spentShare > monthShare + 0,05`
 * ("o gasto está na frente do calendário"), `ok` caso contrário; `none` fora do mês corrente ou
 * sem receita (a régua não opina — num mês fechado mostra só "saiu X% do que entrou").
 */
export const monthPaceSchema = z.object({
  spentShare: z.number().nullable(),
  monthShare: z.number().min(0).max(1),
  /** Corrente: dia de hoje; passado: dias do mês; futuro: 0. */
  elapsedDays: countSchema,
  daysInMonth: z.number().int().min(28).max(31),
  status: z.enum(['ok', 'ahead', 'none']),
});
export type MonthPaceDto = z.infer<typeof monthPaceSchema>;

export const monthlySummarySchema = z.object({
  ...contextFields,
  ...totalsSchema.shape,
  /**
   * Mês anterior no **mesmo intervalo de dias** quando o mês está em andamento. Num mês futuro,
   * o anterior é contado pela regra dele (até hoje se for o mês corrente; inteiro se futuro).
   */
  previous: totalsSchema.extend({
    month: yearMonthSchema,
    period: periodSchema,
    /**
     * O mês anterior **inteiro** (pela regra dele: até hoje se for o corrente) tem algum
     * lançamento no contexto? `false` = 1º mês de uso / nada com o que comparar: o front **não**
     * mostra variação ("+R$ X vs out") nem "Comparar com". `change` continua calculado.
     */
    hasTransactions: z.boolean(),
  }),
  pace: monthPaceSchema,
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

/**
 * Query de `GET /api/dashboard/spending-by-bank`: **só pessoal** (o casal não tem banco —
 * `context=household` → 400) e mês (`YYYY-MM`, padrão = mês corrente em São Paulo).
 */
export const spendingByBankQuerySchema = z.object({
  context: z.literal('personal').default('personal'),
  month: yearMonthSchema.optional(),
});
export type SpendingByBankQuery = z.infer<typeof spendingByBankQuerySchema>;

/**
 * `GET /api/dashboard/spending-by-bank` — despesas **pessoais** do mês por banco (maior
 * primeiro), mesmas regras de contagem de `spending-by-category` (mês corrente até hoje; futuro =
 * só o já lançado). Nada do casal entra (nem a metade do consolidado); acertos nunca entram.
 * `bank: null` = despesas pessoais antigas sem banco (bucket próprio, só aparece se houver).
 */
export const spendingByBankSchema = z.object({
  ...contextFields,
  totalCents: centsSchema,
  items: z.array(
    z.object({
      bank: bankSchema.nullable(),
      totalCents: centsSchema,
      count: z.number().int(),
      /** Fração do total de gastos (0–1). */
      share: z.number(),
    }),
  ),
});
export type SpendingByBankDto = z.infer<typeof spendingByBankSchema>;

// ─── O mês dia a dia (Fase 7) ─────────────────────────────────────────────────────────────

export const dailyQuerySchema = dashboardQuerySchema;

/**
 * `GET /api/dashboard/daily` (ADR 0025) — mesma regra de contagem do resumo: mês corrente **até
 * hoje**, passado inteiro, futuro só o já lançado (sem estimativa). Pessoal = só lançamentos
 * pessoais do dono; casal = só despesas do casal (membro ativo; fora do scope → 404). Acertos
 * nunca entram.
 */
export const dailyBreakdownSchema = z.object({
  ...contextFields,
  /** Hoje (São Paulo). */
  today: isoDateSchema,
  daysInMonth: z.number().int().min(28).max(31),
  /** Dias decorridos: corrente = dia de hoje; passado = dias do mês; futuro = 0. */
  elapsedDays: countSchema,
  /** Totais do período contado (iguais aos do resumo). */
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  /** Um ponto por dia **contado** (`period.from`..`period.to`; no corrente, até hoje). */
  days: z.array(
    z.object({
      date: isoDateSchema,
      incomeCents: centsSchema,
      expenseCents: centsSchema,
      /** Despesas somadas do dia 1 até este dia (linha do "Ritmo do mês"). */
      cumulativeExpenseCents: centsSchema,
      /** Nº de lançamentos do dia. */
      count: countSchema,
    }),
  ),
  /**
   * Semanas do **calendário** dentro do mês, de domingo a sábado (a 1ª começa no dia 1 e a
   * última termina no fim do mês; 4 a 6 semanas). Vêm todas as semanas do mês, inclusive as que
   * ainda não chegaram (`status = future`, zeradas no mês corrente); `current` = semana de hoje,
   * contada até hoje. Num mês futuro todas são `future` e trazem o já lançado.
   */
  weeks: z.array(
    z.object({
      index: z.number().int().min(1),
      from: isoDateSchema,
      to: isoDateSchema,
      status: monthStatusSchema,
      incomeCents: centsSchema,
      expenseCents: centsSchema,
    }),
  ),
  /** Dia com mais despesa (empate → o mais cedo); `null` sem despesa. */
  topDay: z
    .object({
      date: isoDateSchema,
      expenseCents: positiveCentsSchema,
      /** Maior despesa daquele dia ("05 nov: R$ 2.400,00 (Aluguel)"). */
      largestExpense: z
        .object({
          transactionId: z.uuid(),
          description: z.string(),
          amountCents: positiveCentsSchema,
          categoryId: z.uuid(),
        })
        .nullable(),
    })
    .nullable(),
  /** Dias contados sem nenhuma despesa. */
  zeroExpenseDays: countSchema,
  /** Gasto ÷ dias decorridos (centavos, arredondado); `null` num mês futuro. */
  averageDailyExpenseCents: centsSchema.nullable(),
  /**
   * Comparação da média por dia com o **mês anterior inteiro** (P4): média dele = total de
   * despesas do mês anterior ÷ dias daquele mês (centavos, arredondado), não o mesmo período.
   * `changeRatio` = variação relativa da média atual sobre ela (0.1 = +10%; 3 casas = 0,1 p.p.;
   * mesma convenção de `change.expenseRatio` do resumo). `null` num mês futuro (sem média
   * atual) ou quando o mês anterior não tem despesa no contexto (1º mês / média zero).
   */
  previousAverage: z
    .object({
      month: yearMonthSchema,
      averageDailyExpenseCents: positiveCentsSchema,
      changeRatio: z.number(),
    })
    .nullable(),
  /**
   * **Estimativa** do gasto no fim do mês — só no mês corrente **a partir do dia 5** (`null`
   * antes disso e nos outros meses): média simples por dia × dias do mês (gasto até hoje ÷ `basedOnDays` × `daysInMonth`). Nunca entra
   * em totais, KPIs ou manchete. `exceedsIncome`: a estimativa passa do que entrou até hoje
   * ("nesse ritmo, passa do que entrou"); `null` no casal (sem receitas).
   */
  /**
   * Mês corrente: dia a partir do qual a estimativa aparece (`YYYY-MM-05`) — antes dele,
   * `projection = null` e o front diz "a estimativa aparece a partir do dia 5". `null` fora do
   * mês corrente.
   */
  projectionAvailableFrom: isoDateSchema.nullable(),
  projection: z
    .object({
      expenseCents: centsSchema,
      method: z.literal('daily-average'),
      basedOnDays: z.number().int().min(5),
      exceedsIncome: z.boolean().nullable(),
    })
    .nullable(),
  /**
   * Só no casal: quanto cada membro pagou (`paid_by`) em cada semana — todos os membros, ativos
   * e ex-membros, na ordem de entrada (cores fixas). Ausente no pessoal.
   */
  members: z
    .array(
      z.object({
        userId: z.uuid(),
        weeks: z.array(z.object({ index: z.number().int().min(1), paidCents: centsSchema })),
      }),
    )
    .optional(),
});
export type DailyBreakdownDto = z.infer<typeof dailyBreakdownSchema>;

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
  /**
   * Régua do mês **com a parte do casal** (só do dono): mesma regra do `pace` do resumo, com
   * `spentShare` = (pessoais + parte do casal) ÷ receitas pessoais.
   */
  pace: monthPaceSchema,
});
export type ConsolidatedDto = z.infer<typeof consolidatedSchema>;

// ─── Previsto do mês (recorrentes) ────────────────────────────────────────────────────────

/**
 * `GET /api/dashboard/recurring-forecast` — contexto + mês como o resumo. `consolidated=true`
 * (só `context=personal`, o modo "Com a minha parte do casal"): entram também os recorrentes do
 * casal ativo, pela parte de quem vê, e o gasto do mês é o do consolidado.
 */
export const recurringForecastQuerySchema = z
  .object({
    ...contextShape,
    month: yearMonthSchema.optional(),
    consolidated: z.stringbool().default(false),
  })
  .superRefine((v, ctx) => {
    refineContext(v, ctx);
    if (v.consolidated && v.context !== 'personal') {
      ctx.addIssue({
        code: 'custom',
        path: ['consolidated'],
        message: 'consolidated só vale para o contexto pessoal',
      });
    }
  });
export type RecurringForecastQuery = z.infer<typeof recurringForecastQuerySchema>;

const forecastTotalsSchema = z.object({
  /** Recorrentes ativos que ainda não foram lançados no mês (soma de `items`). */
  recurringCents: centsSchema,
  /**
   * Despesas **já lançadas com data depois de hoje** no mês em andamento (parcelas, avulsas;
   * receitas nunca). Mês futuro ou passado: 0 (no futuro todo o lançado já está no gasto).
   */
  scheduledCents: centsSchema,
  /** "Ainda vai cair" = `recurringCents + scheduledCents`. */
  forecastCents: centsSchema,
  /**
   * Gasto do mês, com a mesma regra do resumo do painel nesse contexto: mês em andamento =
   * 1º..hoje ("Gasto até agora"); futuro = tudo já lançado no mês ("Já lançado"); passado = o
   * mês todo.
   */
  spentSoFarCents: centsSchema,
  /** "Fim do mês com os recorrentes" = `spentSoFarCents + forecastCents`. */
  projectedTotalCents: centsSchema,
});

const recurringForecastItemSchema = z.object({
  recurringId: z.uuid(),
  /** De onde vem a cobrança (no consolidado aparecem os dois). */
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  description: z.string(),
  category: categoryRefSchema,
  /** Só pessoal; `null` no casal. */
  bank: bankSchema.nullable(),
  chargeOn: isoDateSchema,
  amountCents: positiveCentsSchema,
  /** Cobrança do casal: a parte de quem vê. Pessoal: `null` (é toda sua). */
  yourShareCents: centsSchema.nullable(),
});
export type RecurringForecastItemDto = z.infer<typeof recurringForecastItemSchema>;

/**
 * "Previsto do mês" (ADR 0027, revisão 2026-11-29). `items`: cobranças de **despesas**
 * recorrentes **ativas** que a rotina ainda vai lançar no mês, por data (receitas recorrentes
 * pessoais nunca entram aqui — revisão 2026-12-01; elas são receita prevista no status
 * financeiro) — corrente: as ainda não geradas (inclusive a
 * de hoje antes das 06:00); futuro (até 24 meses à frente): todas as do mês (início e
 * cancelamento respeitados; mês curto → último dia); passado: nenhuma. "Ainda vai cair"
 * (`forecastCents`) = recorrentes (`recurringCents`) + despesas já lançadas com data depois de
 * hoje no mês em andamento (`scheduledCents`). O previsto **não entra** em nenhum outro total
 * ou gráfico. Gasto: pessoal = só pessoais; casal = despesas do casal; consolidado = pessoais +
 * a parte de quem vê do casal. No casal, `yourShare` traz a parte de quem vê (centavo ímpar com
 * quem paga); fora dele, `null`. No consolidado os totais já são a parte de quem vê.
 */
export const recurringForecastSchema = z.object({
  ...contextFields,
  consolidated: z.boolean(),
  items: z.array(recurringForecastItemSchema),
  ...forecastTotalsSchema.shape,
  yourShare: forecastTotalsSchema.nullable(),
});
export type RecurringForecastDto = z.infer<typeof recurringForecastSchema>;

/** Teto de linhas por lista em `recurring-forecast/details` (contagens e totais são exatos). */
export const FORECAST_DETAILS_LIMIT = 500;

/** Despesa lançada no painel de detalhes: o lançamento + a parte de quem vê (casal). */
export const forecastTransactionItemSchema = transactionSchema.extend({
  /** Despesa do casal: a parte de quem vê (centavo ímpar com quem pagou). Pessoal: `null`. */
  yourShareCents: centsSchema.nullable(),
});
export type ForecastTransactionItemDto = z.infer<typeof forecastTransactionItemSchema>;

const forecastGroupShape = {
  /** Quantidade exata (mesmo quando `items` passa do teto e vem cortado). */
  count: z.number().int().nonnegative(),
  /** Total exato, na unidade dos totais do topo (consolidado: casal pela parte de quem vê). */
  totalCents: centsSchema,
  /** Só no casal: a parte de quem vê no total; fora dele, `null`. */
  yourShareCents: centsSchema.nullable(),
  /** `true` = `count` passou de `FORECAST_DETAILS_LIMIT` e `items` traz só os mais recentes. */
  truncated: z.boolean(),
};

/**
 * `GET /api/dashboard/recurring-forecast/details` (mesma query) — "a conta completa" do painel.
 * Mesmos totais do `recurring-forecast` (calculados na mesma transação) + as listas por data:
 * `spent` (despesas que compõem `spentSoFarCents`), `scheduled` (lançadas com data depois de
 * hoje no mês em andamento — `scheduledCents`) e `recurring` (cobranças ainda não geradas —
 * `recurringCents`). Só despesas; casal: `yourShareCents` por linha e por grupo; consolidado:
 * pessoais inteiros + linhas do casal com `yourShareCents` (os totais já são a parte de quem vê).
 */
export const recurringForecastDetailsSchema = z.object({
  ...contextFields,
  consolidated: z.boolean(),
  ...forecastTotalsSchema.shape,
  yourShare: forecastTotalsSchema.nullable(),
  spent: z.object({ ...forecastGroupShape, items: z.array(forecastTransactionItemSchema) }),
  scheduled: z.object({ ...forecastGroupShape, items: z.array(forecastTransactionItemSchema) }),
  recurring: z.object({ ...forecastGroupShape, items: z.array(recurringForecastItemSchema) }),
});
export type RecurringForecastDetailsDto = z.infer<typeof recurringForecastDetailsSchema>;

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

/**
 * Blocos do painel pessoal (ordem = ordem padrão da opção A "Mês em foco", Fase 7 — ver
 * `DEFAULT_PERSONAL_LAYOUT`). A "Régua do mês" não é bloco (fica no cabeçalho). Fase 7:
 * `month-pace` (Ritmo do mês), `month-days` (Dias do mês), `highlights` (Destaques),
 * `recent-transactions` (Lançamentos recentes). Banco (§22): `spending-by-bank` (Gastos por banco,
 * só pessoal). Recorrentes (§23.3): `recurring-forecast` (Previsto do mês).
 */
export const personalWidgetIdSchema = z.enum([
  'summary',
  'month-pace',
  'spending-by-category',
  'budget-vs-actual',
  'recurring-forecast',
  'month-days',
  'recent-transactions',
  'spending-by-bank',
  'evolution',
  'upcoming-installments',
  'highlights',
  'cash-flow',
  'top-expenses',
]);
export type PersonalWidgetId = z.infer<typeof personalWidgetIdSchema>;

/**
 * Blocos do painel do casal (ordem = ordem padrão — `DEFAULT_HOUSEHOLD_LAYOUT`). "Saldo do
 * acerto" e Membros/Sair **não** são blocos: ficam fixos, fora do layout. Fase 7:
 * `household-pace` (Ritmo do casal), `household-days` (Dias do casal), `household-highlights`
 * (Destaques do casal). "Quem pagou, semana a semana" é o próprio `paid-by-month` enquanto não
 * há mês anterior (dados em `daily.members`), não um bloco novo. Recorrentes (§23.3):
 * `household-recurring-forecast` (Previsto do mês do casal).
 */
export const householdWidgetIdSchema = z.enum([
  'household-summary',
  'household-pace',
  'household-by-category',
  'recent-household-expenses',
  'household-days',
  'household-recurring-forecast',
  'settlements',
  'paid-by-month',
  'household-highlights',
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
  'month-pace': ALL_SIZES,
  'month-days': ['sm', 'md'],
  highlights: ['sm', 'md'],
  'recent-transactions': ALL_SIZES,
  evolution: ALL_SIZES,
  'spending-by-category': ALL_SIZES,
  'spending-by-bank': ALL_SIZES,
  'cash-flow': ALL_SIZES,
  'top-expenses': ALL_SIZES,
  'budget-vs-actual': ALL_SIZES,
  'upcoming-installments': ['sm', 'md'],
  'recurring-forecast': ALL_SIZES,
  'household-summary': ['lg'],
  'household-pace': HOUSEHOLD_SIZES,
  'household-days': HOUSEHOLD_SIZES,
  'household-highlights': HOUSEHOLD_SIZES,
  'paid-by-month': HOUSEHOLD_SIZES,
  'household-by-category': HOUSEHOLD_SIZES,
  'recent-household-expenses': HOUSEHOLD_SIZES,
  settlements: HOUSEHOLD_SIZES,
  'household-recurring-forecast': HOUSEHOLD_SIZES,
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

export interface DefaultLayoutEntry<Id extends WidgetId = WidgetId> {
  readonly id: Id;
  readonly visible: boolean;
  readonly size: WidgetSize;
}

/**
 * Layout padrão do painel pessoal (revisto em 2026-11-29 — "do mais urgente ao contexto"; cada
 * linha responde a uma pergunta):
 * 1. Resumo G — como está o mês.
 * 2. Ritmo M + Para onde foi P — vou fechar bem? para onde está indo?
 * 3. Orçamento M + Previsto do mês P — o que ainda pode/vai sair (limites e cobranças a cair).
 * 4. Dias do mês, Lançamentos recentes e Gastos por banco P — o dia a dia.
 * 5. Evolução M + Próximas parcelas P — o contexto: meses anteriores e os próximos.
 * Ocultos (no catálogo de "Editar painel"): Destaques (repetia a média por dia do Resumo, a
 * estimativa do Ritmo e a 1ª categoria de "Para onde foi"), Fluxo de caixa e Maiores gastos.
 */
export const DEFAULT_PERSONAL_LAYOUT: readonly DefaultLayoutEntry<PersonalWidgetId>[] = [
  { id: 'summary', visible: true, size: 'lg' },
  { id: 'month-pace', visible: true, size: 'md' },
  { id: 'spending-by-category', visible: true, size: 'sm' },
  { id: 'budget-vs-actual', visible: true, size: 'md' },
  { id: 'recurring-forecast', visible: true, size: 'sm' },
  { id: 'month-days', visible: true, size: 'sm' },
  { id: 'recent-transactions', visible: true, size: 'sm' },
  { id: 'spending-by-bank', visible: true, size: 'sm' },
  { id: 'evolution', visible: true, size: 'md' },
  { id: 'upcoming-installments', visible: true, size: 'sm' },
  { id: 'highlights', visible: false, size: 'sm' },
  { id: 'cash-flow', visible: false, size: 'sm' },
  { id: 'top-expenses', visible: false, size: 'sm' },
];

/**
 * Layout padrão do casal (revisto em 2026-11-29, mesma lógica do pessoal; só Metade/Inteira —
 * ADR 0022): Resumo · Ritmo + Por categoria · Últimas despesas + Dias do casal · Previsto do
 * mês + Acertos · Quem pagou, mês a mês (inteira: é a série no tempo, cresce com os meses).
 * Destaques do casal fica oculto (repetia a estimativa do Ritmo, a média do Resumo e a 1ª linha
 * de "Por categoria").
 */
export const DEFAULT_HOUSEHOLD_LAYOUT: readonly DefaultLayoutEntry<HouseholdWidgetId>[] = [
  { id: 'household-summary', visible: true, size: 'lg' },
  { id: 'household-pace', visible: true, size: 'md' },
  { id: 'household-by-category', visible: true, size: 'md' },
  { id: 'recent-household-expenses', visible: true, size: 'md' },
  { id: 'household-days', visible: true, size: 'md' },
  { id: 'household-recurring-forecast', visible: true, size: 'md' },
  { id: 'settlements', visible: true, size: 'md' },
  { id: 'paid-by-month', visible: true, size: 'lg' },
  { id: 'household-highlights', visible: false, size: 'md' },
];

/**
 * Blocos "novos" de um layout **salvo**: ids do catálogo do contexto que não estão nele (ex.:
 * os da Fase 7 para quem personalizou antes). O front os põe no fim, visíveis, com o selo
 * "Novo"; salvar o painel (inclusive "dispensar" = salvar o layout normalizado) os grava e o
 * selo some. Layout nunca salvo (`null`) → nada é novo (vale o padrão).
 */
export function newWidgetIds(
  context: 'personal' | 'household',
  layout: DashboardLayout | null,
): WidgetId[] {
  if (!layout) return [];
  const saved = new Set(layout.widgets.map((w) => w.id));
  const ids: readonly WidgetId[] =
    context === 'personal' ? personalWidgetIdSchema.options : householdWidgetIdSchema.options;
  return ids.filter((id) => !saved.has(id));
}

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
  /**
   * Blocos do catálogo que **não** estão no layout salvo (selo "Novo"; entram no fim, visíveis).
   * Vazio quando `layout` é `null` ou depois de salvar com todos os blocos.
   */
  newWidgetIds: z.array(z.string()),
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
