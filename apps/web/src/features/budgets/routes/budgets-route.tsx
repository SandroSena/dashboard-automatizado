import { yearMonthSchema } from '@repo/shared';
import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

export const budgetsSearchSchema = z.object({
  mes: yearMonthSchema.optional().catch(undefined),
});

/** Orçamentos do mês (`?mes=`), no contexto do escopo Pessoal/Casal. */
export const budgetsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/orcamentos',
  validateSearch: budgetsSearchSchema,
}).lazy(() => import('./budgets-page').then((m) => m.Route));
