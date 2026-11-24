import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

export const categoriesSearchSchema = z.object({
  tipo: z.enum(['despesa', 'receita']).optional().catch(undefined),
  arquivadas: z.boolean().optional().catch(undefined),
});

/** Categorias do contexto (escopo Pessoal/Casal); `tipo` e `arquivadas` na URL. */
export const categoriesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/categorias',
  validateSearch: categoriesSearchSchema,
}).lazy(() => import('./categories-page').then((m) => m.Route));
