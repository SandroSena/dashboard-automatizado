import {
  budgetSchema,
  budgetVsActualSchema,
  consolidatedQuerySchema,
  consolidatedSchema,
  dashboardLayoutResponseSchema,
  dashboardLayoutSchema,
  dashboardQuerySchema,
  contextQuerySchema,
  evolutionQuerySchema,
  idParamSchema,
  listBudgetsQuerySchema,
  listBudgetsResponseSchema,
  monthlySeriesSchema,
  monthlySummarySchema,
  saveDashboardLayoutBodySchema,
  setBudgetBodySchema,
  spendingByCategorySchema,
  topExpensesQuerySchema,
  topExpensesSchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { GetDashboardLayout } from '../../application/use-cases/account/get-dashboard-layout.js';
import type { SaveDashboardLayout } from '../../application/use-cases/account/save-dashboard-layout.js';
import type { DeleteBudget } from '../../application/use-cases/budgets/delete-budget.js';
import type { BudgetView, ListBudgets } from '../../application/use-cases/budgets/list-budgets.js';
import type { SetBudget } from '../../application/use-cases/budgets/set-budget.js';
import type { GetBudgetVsActual } from '../../application/use-cases/dashboard/get-budget-vs-actual.js';
import type { GetCashFlow } from '../../application/use-cases/dashboard/get-cash-flow.js';
import type { GetConsolidatedPersonal } from '../../application/use-cases/dashboard/get-consolidated-personal.js';
import type {
  GetMonthlyEvolution,
  MonthlySeries,
} from '../../application/use-cases/dashboard/get-monthly-evolution.js';
import type { GetMonthlySummary } from '../../application/use-cases/dashboard/get-monthly-summary.js';
import type { GetSpendingByCategory } from '../../application/use-cases/dashboard/get-spending-by-category.js';
import type { GetTopExpenses } from '../../application/use-cases/dashboard/get-top-expenses.js';
import type { MonthWindow } from '../../application/use-cases/dashboard/month-window.js';
import { categoryRefDto, contextDto, isoOrNull, periodDto, transactionDto } from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface DashboardRoutesDeps {
  readonly getMonthlySummary: GetMonthlySummary;
  readonly getSpendingByCategory: GetSpendingByCategory;
  readonly getMonthlyEvolution: GetMonthlyEvolution;
  readonly getCashFlow: GetCashFlow;
  readonly getTopExpenses: GetTopExpenses;
  readonly getBudgetVsActual: GetBudgetVsActual;
  readonly getConsolidatedPersonal: GetConsolidatedPersonal;
  readonly listBudgets: ListBudgets;
  readonly setBudget: SetBudget;
  readonly deleteBudget: DeleteBudget;
  readonly getDashboardLayout: GetDashboardLayout;
  readonly saveDashboardLayout: SaveDashboardLayout;
}

const windowDto = (w: MonthWindow) => ({
  month: w.month.toString(),
  period: periodDto(w.period),
  isPartialMonth: w.isPartialMonth,
});

const seriesDto = (s: MonthlySeries) => ({
  ...contextDto(s.context),
  months: s.months.map((m) => ({
    month: m.month.toString(),
    period: periodDto(m.period),
    incomeCents: m.incomeCents,
    expenseCents: m.expenseCents,
    balanceCents: m.balanceCents,
  })),
});

const budgetDto = ({ budget, category }: BudgetView) => ({
  id: budget.props.id,
  ...contextDto(budget.props.context),
  month: budget.props.month.toString(),
  category: categoryRefDto(category),
  amountCents: budget.props.amount.cents,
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
            'não tem receitas.',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: monthlySummarySchema, ...errorResponses },
        },
      },
      async (request) => {
        const s = await deps.getMonthlySummary.execute(requireScope(request), request.query);
        return {
          ...contextDto(s.context),
          ...windowDto(s),
          incomeCents: s.incomeCents,
          expenseCents: s.expenseCents,
          balanceCents: s.balanceCents,
          savingsRate: s.savingsRate,
          previous: {
            month: s.previous.month.toString(),
            period: periodDto(s.previous.period),
            incomeCents: s.previous.incomeCents,
            expenseCents: s.previous.expenseCents,
            balanceCents: s.previous.balanceCents,
            savingsRate: s.previous.savingsRate,
          },
          change: s.change,
        };
      },
    );

    app.get(
      '/dashboard/spending-by-category',
      {
        schema: {
          tags,
          summary: 'Gastos por categoria',
          security: anyAuth,
          querystring: dashboardQuerySchema,
          response: { 200: spendingByCategorySchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getSpendingByCategory.execute(requireScope(request), request.query);
        return {
          ...contextDto(r.context),
          ...windowDto(r),
          totalCents: r.totalCents,
          items: r.items.map((i) => ({
            category: categoryRefDto(i.category),
            totalCents: i.totalCents,
            count: i.count,
            share: i.share,
          })),
        };
      },
    );

    app.get(
      '/dashboard/evolution',
      {
        schema: {
          tags,
          summary: 'Evolução mensal (12 meses)',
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
          description: 'Faixas: ok (< 80%), warning (80–100%), over (> 100%).',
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
      '/dashboard/consolidated',
      {
        schema: {
          tags,
          summary: 'Consolidado pessoal',
          description:
            'Só do usuário da sessão: gastos pessoais + a parte dele (50%) das despesas do ' +
            'casal, agrupados por `system_key`.',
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
        };
      },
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
          security: anyAuth,
          querystring: contextQuerySchema,
          response: { 200: dashboardLayoutResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getDashboardLayout.execute(requireScope(request), request.query);
        const parsed = r.stored ? dashboardLayoutSchema.safeParse(r.stored.layout) : null;
        return {
          ...contextDto(r.context),
          layout: parsed?.success ? parsed.data : null,
          updatedAt: isoOrNull(r.stored?.updatedAt),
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
        return {
          ...contextDto(r.context),
          layout: dashboardLayoutSchema.parse(r.stored.layout),
          updatedAt: isoOrNull(r.stored.updatedAt),
        };
      },
    );

    return Promise.resolve();
  };
}
