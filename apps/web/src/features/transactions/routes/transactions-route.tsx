import { paymentMethodSchema, yearMonthSchema } from '@repo/shared';
import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

/**
 * Filtros da lista na URL (pt-BR): `mes`, `categoria`, `tipo`, `pagamento`, `contexto=todos`
 * (pessoal + casal; sem ele, segue o escopo Pessoal/Casal do cabeçalho), `q` (busca) e
 * `lancamento` (abre a edição — usado pela busca do cabeçalho). Inválidos são ignorados.
 */
export const transactionsSearchSchema = z.object({
  mes: yearMonthSchema.optional().catch(undefined),
  categoria: z.uuid().optional().catch(undefined),
  tipo: z.enum(['despesa', 'receita']).optional().catch(undefined),
  pagamento: paymentMethodSchema.optional().catch(undefined),
  contexto: z.enum(['todos']).optional().catch(undefined),
  q: z.string().trim().min(1).max(100).optional().catch(undefined),
  lancamento: z.uuid().optional().catch(undefined),
});
export type TransactionsSearch = z.output<typeof transactionsSearchSchema>;

export const transactionsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/lancamentos',
  validateSearch: transactionsSearchSchema,
}).lazy(() => import('./transactions-page').then((m) => m.Route));
