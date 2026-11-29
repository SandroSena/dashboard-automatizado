import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

/**
 * Recorrentes (ADR 0027, opção N2: aba de Lançamentos). `recorrente=<id>` abre o editar (link do
 * editor do lançamento gerado); `recorrente=novo` abre o "Novo recorrente" (atalho do Lançar).
 */
export const recurringSearchSchema = z.object({
  recorrente: z
    .union([z.literal('novo'), z.uuid()])
    .optional()
    .catch(undefined),
});
export type RecurringSearch = z.output<typeof recurringSearchSchema>;

export const recurringRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/lancamentos/recorrentes',
  validateSearch: recurringSearchSchema,
}).lazy(() => import('./recurring-page').then((m) => m.Route));
