import {
  balanceStatusSchema,
  budgetSchema,
  budgetVsActualSchema,
  consolidatedQuerySchema,
  consolidatedSchema,
  dashboardLayoutResponseSchema,
  dashboardLayoutSchema,
  dashboardQuerySchema,
  contextQuerySchema,
  dailyBreakdownSchema,
  dailyQuerySchema,
  evolutionQuerySchema,
  idParamSchema,
  listBudgetsQuerySchema,
  listBudgetsResponseSchema,
  monthRangeQuerySchema,
  monthRangeResponseSchema,
  newWidgetIds,
  monthlySeriesSchema,
  monthlySummarySchema,
  recurringForecastDetailsSchema,
  recurringForecastQuerySchema,
  recurringForecastSchema,
  saveDashboardLayoutBodySchema,
  setBudgetBodySchema,
  spendingByBankQuerySchema,
  spendingByBankSchema,
  spendingByCategorySchema,
  topExpensesQuerySchema,
  topExpensesSchema,
  upcomingInstallmentsQuerySchema,
  upcomingInstallmentsResponseSchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { GetDashboardLayout } from '../../application/use-cases/account/get-dashboard-layout.js';
import type { SaveDashboardLayout } from '../../application/use-cases/account/save-dashboard-layout.js';
import type { GetBalanceStatus } from '../../application/use-cases/balance-status/get-balance-status.js';
import type { DeleteBudget } from '../../application/use-cases/budgets/delete-budget.js';
import type { ListBudgets } from '../../application/use-cases/budgets/list-budgets.js';
import type { SetBudget } from '../../application/use-cases/budgets/set-budget.js';
import type { GetBudgetVsActual } from '../../application/use-cases/dashboard/get-budget-vs-actual.js';
import type { GetCashFlow } from '../../application/use-cases/dashboard/get-cash-flow.js';
import type { GetConsolidatedPersonal } from '../../application/use-cases/dashboard/get-consolidated-personal.js';
import type { GetDailyBreakdown } from '../../application/use-cases/dashboard/get-daily-breakdown.js';
import type { GetMonthRange } from '../../application/use-cases/dashboard/get-month-range.js';
import type {
  GetMonthlyEvolution,
  MonthlySeries,
} from '../../application/use-cases/dashboard/get-monthly-evolution.js';
import type { GetMonthlySummary } from '../../application/use-cases/dashboard/get-monthly-summary.js';
import type { GetRecurringForecastDetails } from '../../application/use-cases/dashboard/get-recurring-forecast-details.js';
import type { GetRecurringForecast } from '../../application/use-cases/dashboard/get-recurring-forecast.js';
import type { GetSpendingByBank } from '../../application/use-cases/dashboard/get-spending-by-bank.js';
import type { GetSpendingByCategory } from '../../application/use-cases/dashboard/get-spending-by-category.js';
import type { GetTopExpenses } from '../../application/use-cases/dashboard/get-top-expenses.js';
import type { GetUpcomingInstallments } from '../../application/use-cases/dashboard/get-upcoming-installments.js';
import {
  balanceStatusDto,
  budgetDto,
  categoryRefDto,
  contextDto,
  dailyBreakdownDto,
  isoOrNull,
  monthRangeDto,
  monthlySummaryDto,
  monthWindowDto,
  periodDto,
  recurringForecastDetailsDto,
  recurringForecastDto,
  spendingByBankDto,
  spendingByCategoryDto,
  transactionDto,
  upcomingInstallmentsDto,
} from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface DashboardRoutesDeps {
  readonly getMonthlySummary: GetMonthlySummary;
  readonly getSpendingByCategory: GetSpendingByCategory;
  readonly getSpendingByBank: GetSpendingByBank;
  readonly getMonthlyEvolution: GetMonthlyEvolution;
  readonly getCashFlow: GetCashFlow;
  readonly getTopExpenses: GetTopExpenses;
  readonly getBudgetVsActual: GetBudgetVsActual;
  readonly getConsolidatedPersonal: GetConsolidatedPersonal;
  readonly getUpcomingInstallments: GetUpcomingInstallments;
  readonly getRecurringForecast: GetRecurringForecast;
  readonly getRecurringForecastDetails: GetRecurringForecastDetails;
  readonly getBalanceStatus: GetBalanceStatus;
  readonly getDailyBreakdown: GetDailyBreakdown;
  readonly getMonthRange: GetMonthRange;
  readonly listBudgets: ListBudgets;
  readonly setBudget: SetBudget;
  readonly deleteBudget: DeleteBudget;
  readonly getDashboardLayout: GetDashboardLayout;
  readonly saveDashboardLayout: SaveDashboardLayout;
}

const windowDto = monthWindowDto;

const seriesDto = (s: MonthlySeries) => ({
  ...contextDto(s.context),
  months: s.months.map((m) => ({
    month: m.month.toString(),
    period: periodDto(m.period),
    monthStatus: m.monthStatus,
    incomeCents: m.incomeCents,
    expenseCents: m.expenseCents,
    balanceCents: m.balanceCents,
  })),
});

const tags = ['Dashboard'];

export function dashboardRoutes(deps: DashboardRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/dashboard/summary',
      {
        schema: {
          tags,
          summary: 'Resumo do mês',
          description:
            'Recebido, gasto, saldo e taxa de poupança (`null` sem receita), com variação vs ' +
            'mês anterior (mesmo intervalo de dias quando o mês está em andamento). O casal ' +
            'não tem receitas. Mês futuro (`monthStatus = future`): totais = lançamentos já ' +
            'registrados nele (parcelas); o anterior segue a regra dele (o corrente até hoje). ' +
            '`count`/`incomeCount`/`expenseCount`: nº de lançamentos. `previous.hasTransactions ' +
            '= false`: o mês anterior não tem lançamento (1º mês) — não mostrar variação. ' +
            '`pace`: régua do mês (`ahead` quando gasto/receita passa dias decorridos/dias do ' +
            'mês + 5 p.p.; `none` fora do mês corrente ou sem receita).',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: monthlySummarySchema, ...errorResponses },
        },
      },
      async (request) => {
        return monthlySummaryDto(
          await deps.getMonthlySummary.execute(requireScope(request), request.query),
        );
      },
    );

    app.get(
      '/dashboard/daily',
      {
        schema: {
          tags,
          summary: 'O mês dia a dia',
          description:
            'Série diária (entrou, saiu, acumulado), semanas do calendário dentro do mês ' +
            '(domingo a sábado), dia que mais pesou, dias sem gasto, média por dia decorrido e ' +
            '**estimativa** do fim do mês (média simples por dia × dias do mês; só no mês ' +
            'corrente, nunca entra em totais). Corrente até hoje; passado inteiro; futuro só o ' +
            'já lançado. Casal: só despesas do casal + quanto cada membro pagou por semana ' +
            '(`members`). `previousAverage`: média por dia do mês anterior **inteiro** (total ÷ ' +
            'dias dele) e a variação da média atual (`changeRatio`, 0.1 = +10%); `null` no mês ' +
            'futuro ou quando o mês anterior não tem despesa no contexto.',
          security: anyAuth,
          querystring: dailyQuerySchema,
          response: { 200: dailyBreakdownSchema, ...errorResponses },
        },
      },
      async (request) =>
        dailyBreakdownDto(
          await deps.getDailyBreakdown.execute(requireScope(request), request.query),
        ),
    );

    app.get(
      '/dashboard/spending-by-category',
      {
        schema: {
          tags,
          summary: 'Gastos por categoria',
          description:
            'Mês futuro (`monthStatus = future`): conta os lançamentos já registrados nele ' +
            '(parcelas).',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: spendingByCategorySchema, ...errorResponses },
        },
      },
      async (request) => {
        return spendingByCategoryDto(
          await deps.getSpendingByCategory.execute(requireScope(request), request.query),
        );
      },
    );

    app.get(
      '/dashboard/spending-by-bank',
      {
        schema: {
          tags,
          summary: 'Gastos por banco',
          description:
            'Só pessoal (o casal não tem banco; `context=household` → 400). Despesas pessoais do ' +
            'mês por banco (maior primeiro), mesmas regras de `spending-by-category`: mês corrente ' +
            'até hoje, futuro só o já lançado; nada do casal nem acertos. `bank: null` = despesas ' +
            'pessoais antigas sem banco.',
          security: anyAuth,
          querystring: spendingByBankQuerySchema,
          response: { 200: spendingByBankSchema, ...errorResponses },
        },
      },
      async (request) =>
        spendingByBankDto(
          await deps.getSpendingByBank.execute(requireScope(request), request.query),
        ),
    );

    app.get(
      '/dashboard/evolution',
      {
        schema: {
          tags,
          summary: 'Evolução mensal (12 meses)',
          description:
            'Termina em `month`. Cada ponto traz `monthStatus`; o mês corrente conta até hoje ' +
            'e os futuros só o já lançado (parcelas).',
          security: anyAuth,
          querystring: evolutionQuerySchema,
          response: { 200: monthlySeriesSchema, ...errorResponses },
        },
      },
      async (request) =>
        seriesDto(await deps.getMonthlyEvolution.execute(requireScope(request), request.query)),
    );

    app.get(
      '/dashboard/cash-flow',
      {
        schema: {
          tags,
          summary: 'Fluxo de caixa (6 meses)',
          description:
            'Termina em `month`. Cada ponto traz `monthStatus`; o mês corrente conta até hoje ' +
            'e os futuros só o já lançado (parcelas).',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: monthlySeriesSchema, ...errorResponses },
        },
      },
      async (request) =>
        seriesDto(await deps.getCashFlow.execute(requireScope(request), request.query)),
    );

    app.get(
      '/dashboard/top-expenses',
      {
        schema: {
          tags,
          summary: 'Maiores despesas do mês',
          description:
            'Mês futuro (`monthStatus = future`): conta os lançamentos já registrados nele ' +
            '(parcelas).',
          security: anyAuth,
          querystring: topExpensesQuerySchema,
          response: { 200: topExpensesSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getTopExpenses.execute(requireScope(request), request.query);
        return { ...contextDto(r.context), ...windowDto(r), items: r.items.map(transactionDto) };
      },
    );

    app.get(
      '/dashboard/budget-vs-actual',
      {
        schema: {
          tags,
          summary: 'Orçado × realizado',
          description:
            'Faixas: ok (< 80%), warning (80–100%), over (> 100%). Mês futuro: realizado = ' +
            'lançamentos já registrados (parcelas).',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: budgetVsActualSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getBudgetVsActual.execute(requireScope(request), request.query);
        return {
          ...contextDto(r.context),
          ...windowDto(r),
          totals: r.totals,
          items: r.items.map((i) => ({ ...i, category: categoryRefDto(i.category) })),
        };
      },
    );

    app.get(
      '/dashboard/upcoming-installments',
      {
        schema: {
          tags,
          summary: 'Próximas parcelas',
          description:
            'Despesas parceladas com data depois de hoje (São Paulo). `items`: as 6 próximas ' +
            'por data; `months`: soma por mês (próximos meses com parcela, no máximo 12); ' +
            '`totalCents`: soma de todas as parcelas futuras.',
          security: anyAuth,
          querystring: upcomingInstallmentsQuerySchema,
          response: { 200: upcomingInstallmentsResponseSchema, ...errorResponses },
        },
      },
      async (request) =>
        upcomingInstallmentsDto(
          await deps.getUpcomingInstallments.execute(requireScope(request), request.query),
        ),
    );

    app.get(
      '/dashboard/consolidated',
      {
        schema: {
          tags,
          summary: 'Consolidado pessoal',
          description:
            'Só do usuário da sessão: gastos pessoais + a parte dele (50%) das despesas do ' +
            'casal, agrupados por `system_key`. Mês futuro: o que já está lançado (parcelas). ' +
            '`pace`: régua do mês com a parte do casal (mesma regra do resumo: gasto = ' +
            'pessoais + parte do casal, receita = pessoais; `none` fora do mês corrente ou sem ' +
            'receita).',
          security: anyAuth,
          querystring: consolidatedQuerySchema,
          response: { 200: consolidatedSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getConsolidatedPersonal.execute(requireScope(request), request.query);
        return {
          ...windowDto(r),
          incomeCents: r.incomeCents,
          personalExpenseCents: r.personalExpenseCents,
          householdShareCents: r.householdShareCents,
          totalExpenseCents: r.totalExpenseCents,
          balanceCents: r.balanceCents,
          households: r.households,
          items: r.items,
          pace: r.pace,
        };
      },
    );

    app.get(
      '/dashboard/recurring-forecast',
      {
        schema: {
          tags,
          summary: 'Previsto do mês (recorrentes e lançados com data futura)',
          description:
            'Gasto do mês (`spentSoFarCents`) + o que **ainda vai cair** (`forecastCents` = ' +
            '`recurringCents` + `scheduledCents`) = "Fim do mês com os recorrentes" ' +
            '(`projectedTotalCents`). `items`/`recurringCents`: **despesas** recorrentes ' +
            'ativas ainda não lançadas — receitas recorrentes nunca entram (corrente: as não ' +
            'geradas, inclusive a de hoje antes da rotina das 06:00; ' +
            'futuro, até 24 meses: todas as cobranças do mês, respeitando início e cancelamento, ' +
            'mês curto → último dia; passado: nenhuma). `scheduledCents`: só no mês em ' +
            'andamento, despesas já lançadas com data depois de hoje (parcelas, avulsas; ' +
            'receitas nunca). Gasto: corrente = 1º..hoje; futuro = tudo já lançado no mês; ' +
            'passado = o mês todo — regra do resumo (pessoal: pessoais; casal: despesas do ' +
            'casal; `consolidated=true`, só pessoal: pessoais + a parte de quem vê do casal, e ' +
            'os itens do casal entram pela parte de quem vê). Casal: `yourShare` = parte de quem ' +
            'vê (centavo ímpar com quem paga). O previsto não entra em nenhum outro total ou ' +
            'gráfico. Listas completas: `/dashboard/recurring-forecast/details`.',
          security: anyAuth,
          querystring: recurringForecastQuerySchema,
          response: { 200: recurringForecastSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringForecastDto(
          await deps.getRecurringForecast.execute(requireScope(request), request.query),
        ),
    );

    app.get(
      '/dashboard/recurring-forecast/details',
      {
        schema: {
          tags,
          summary: 'Previsto do mês — a conta completa (listas)',
          description:
            'Mesma query e mesmos totais do `/dashboard/recurring-forecast` (calculados na mesma ' +
            'transação) + três listas por data, para o painel "ver a conta completa": `spent` ' +
            '(despesas que compõem `spentSoFarCents`), `scheduled` (despesas lançadas com data ' +
            'depois de hoje no mês em andamento — `scheduledCents`) e `recurring` (cobranças ' +
            'ainda não geradas — `recurringCents`). Cada grupo traz `count` e `totalCents` ' +
            'exatos e no máximo 500 linhas (`truncated`). Linhas de despesa = lançamento + ' +
            '`yourShareCents` (casal: parte de quem vê; pessoal: `null`). Só despesas do ' +
            'contexto pedido; consolidado = pessoais de quem vê + casais ativos pela parte dele.',
          security: anyAuth,
          querystring: recurringForecastQuerySchema,
          response: { 200: recurringForecastDetailsSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringForecastDetailsDto(
          await deps.getRecurringForecastDetails.execute(requireScope(request), request.query),
        ),
    );

    app.get(
      '/dashboard/balance-status',
      {
        schema: {
          tags,
          summary: 'Status financeiro (saldo transportado, só pessoal)',
          description:
            'Só os lançamentos **pessoais** de quem pergunta (nunca o casal, nem a metade). Saldo ' +
            'transportado mês a mês: `carryInCents` (fim do mês anterior) + receitas − despesas = ' +
            '`closingCents`, desde o primeiro lançamento pessoal ou o ponto de partida ' +
            '(`/api/me/starting-balance`: vale para o fim daquele dia; lançamentos com data ≤ ' +
            'ele são ignorados) até o **próximo mês** (São Paulo) — só um mês à frente: ' +
            'lançamentos com data depois do fim do próximo mês não entram. Mês corrente ' +
            'completo = real (data ≤ hoje) + previsto (lançamentos já existentes com data futura ' +
            'no mês + recorrentes pessoais ativos ainda não gerados; o previsto nunca é gravado). ' +
            '`current`: saldo de hoje, fim do mês, resultado do mês (`monthResultCents` = ' +
            'receitas − despesas com recorrentes, sem o saldo anterior), `launchedExpenseCents` ' +
            '(gastos lançados no mês inteiro, sem os recorrentes a cair), listas `income`/`expenses` ' +
            'do mês inteiro (mesmo formato do `next`), quebra "já aconteceu" / ' +
            '"ainda vai acontecer" (com listas), ponto mais baixo do mês e o dia em que volta ao ' +
            'positivo. `next`: próximo mês, todo previsto — veio = `current.closingCents`, ' +
            'receitas e despesas já lançadas com data nele e cobranças dos recorrentes pessoais ' +
            'ativos daquele mês (com listas), resultado e fim do mês. `daily`: série **só** do mês ' +
            'corrente (`real` até hoje, `projected` depois). `months`: tabela do início ao ' +
            'próximo mês (`past`/`current`/`next`, cada linha com `monthResultCents`). `empty`: sem lançamento pessoal até o fim do ' +
            'próximo mês, sem ponto de partida e sem recorrente a cair (`current = next = null`).',
          security: anyAuth,
          response: { 200: balanceStatusSchema, ...errorResponses },
        },
      },
      async (request) =>
        balanceStatusDto(await deps.getBalanceStatus.execute(requireScope(request))),
    );

    app.get(
      '/dashboard/month-range',
      {
        schema: {
          tags,
          summary: 'Até onde vai o seletor de mês',
          description:
            'Primeiro e último mês com lançamento visível ao usuário no contexto (`all` = ' +
            'pessoais + casais ativos; `null` sem lançamentos) e o mês corrente (São Paulo). ' +
            'O seletor vai até `maxSelectableMonth` (o último mês com lançamento, no máximo 24 ' +
            'meses à frente do corrente).',
          security: anyAuth,
          querystring: monthRangeQuerySchema,
          response: { 200: monthRangeResponseSchema, ...errorResponses },
        },
      },
      async (request) =>
        monthRangeDto(await deps.getMonthRange.execute(requireScope(request), request.query)),
    );

    // ─── Orçamentos ────────────────────────────────────────────────────────────────────
    app.get(
      '/budgets',
      {
        schema: {
          tags: ['Orçamentos'],
          summary: 'Orçamentos do mês',
          security: anyAuth,
          querystring: listBudgetsQuerySchema,
          response: { 200: listBudgetsResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.listBudgets.execute(requireScope(request), request.query);
        return { month: r.month.toString(), items: r.items.map(budgetDto) };
      },
    );

    app.put(
      '/budgets',
      {
        schema: {
          tags: ['Orçamentos'],
          summary: 'Definir orçamento (upsert)',
          description: 'Cria ou substitui o orçamento da categoria (de despesa) no mês.',
          security: anyAuth,
          body: setBudgetBodySchema,
          response: { 200: budgetSchema, ...errorResponses },
        },
      },
      async (request) =>
        budgetDto(await deps.setBudget.execute(requireScope(request), request.body)),
    );

    app.delete(
      '/budgets/:id',
      {
        schema: {
          tags: ['Orçamentos'],
          summary: 'Remover orçamento',
          security: anyAuth,
          params: idParamSchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.deleteBudget.execute(requireScope(request), request.params.id);
        return reply.status(204).send(null);
      },
    );

    // ─── Layout ────────────────────────────────────────────────────────────────────────
    app.get(
      '/dashboard/layout',
      {
        schema: {
          tags: ['Preferências'],
          summary: 'Layout do dashboard (por contexto)',
          description:
            '`newWidgetIds`: blocos do catálogo ausentes do layout salvo (selo "Novo"; o front ' +
            'os põe no fim, visíveis). Somem quando o layout é salvo com eles.',
          security: anyAuth,
          querystring: contextQuerySchema,
          response: { 200: dashboardLayoutResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getDashboardLayout.execute(requireScope(request), request.query);
        const parsed = r.stored ? dashboardLayoutSchema.safeParse(r.stored.layout) : null;
        const layout = parsed?.success ? parsed.data : null;
        const dto = contextDto(r.context);
        return {
          ...dto,
          layout,
          updatedAt: isoOrNull(r.stored?.updatedAt),
          newWidgetIds: newWidgetIds(dto.context, layout),
        };
      },
    );

    app.put(
      '/dashboard/layout',
      {
        schema: {
          tags: ['Preferências'],
          summary: 'Salvar layout do dashboard',
          security: anyAuth,
          body: saveDashboardLayoutBodySchema,
          response: { 200: dashboardLayoutResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.saveDashboardLayout.execute(requireScope(request), request.body);
        const layout = dashboardLayoutSchema.parse(r.stored.layout);
        const dto = contextDto(r.context);
        return {
          ...dto,
          layout,
          updatedAt: isoOrNull(r.stored.updatedAt),
          newWidgetIds: newWidgetIds(dto.context, layout),
        };
      },
    );

    return Promise.resolve();
  };
}
