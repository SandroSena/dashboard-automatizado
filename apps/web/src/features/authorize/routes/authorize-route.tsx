import { createRoute, lazyRouteComponent, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { rootRoute } from '@/app/routes/root-route';
import { isUnauthenticated } from '@/lib/api-client';
import { meQueryOptions } from '@/lib/session';

/** `?pedido=` é um id opaco; formato inválido vira "pedido expirado" na própria tela. */
export const authorizeSearchSchema = z.object({
  pedido: z.string().max(200).optional().catch(undefined),
});

/**
 * `/autorizar?pedido=<id>` — consentimento do conector do Claude (contrato OAuth). Atrás da
 * guarda de sessão, mas sem o shell do app: sem sessão, vai para `/entrar` e volta para cá
 * com o mesmo pedido.
 */
export const authorizeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/autorizar',
  validateSearch: authorizeSearchSchema,
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.query({ ...meQueryOptions, staleTime: 'static' });
    } catch (error) {
      if (isUnauthenticated(error)) {
        throw redirect({ to: '/entrar', search: { redirect: location.href }, replace: true });
      }
      throw error;
    }
  },
  component: lazyRouteComponent(() => import('./authorize-page'), 'AuthorizePage'),
});
