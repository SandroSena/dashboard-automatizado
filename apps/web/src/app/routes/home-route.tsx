import { yearMonthSchema } from '@repo/shared';
import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from './authenticated-route';

/**
 * Visão geral (`/`): Pessoal ou Espaço do casal conforme `?escopo=`. Filtros na URL (pt-BR):
 * `mes` (`YYYY-MM`, padrão = mês corrente), `consolidado` (pessoal + 50% do casal, só do
 * dono), e no casal `periodo` (1/3/6/12 meses) e `categoria`; `editar` abre o modo edição.
 */
export const homeSearchSchema = z.object({
  mes: yearMonthSchema.optional().catch(undefined),
  consolidado: z.boolean().optional().catch(undefined),
  periodo: z
    .union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)])
    .optional()
    .catch(undefined),
  categoria: z.uuid().optional().catch(undefined),
  /** Abre a visão geral já no modo "Editar painel" (atalho de Preferências). */
  editar: z.boolean().optional().catch(undefined),
});

export const homeRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/',
  validateSearch: homeSearchSchema,
}).lazy(() => import('./home-page').then((m) => m.Route));
