import {
  createRoute,
  redirect,
  retainSearchParams,
  stripSearchParams,
} from '@tanstack/react-router';
import { isUnauthenticated } from '@/lib/api-client';
import { hasHousehold, meQueryOptions } from '@/lib/session';
import { AppShell, ShellError, ShellPending } from '../layouts/app-shell';
import { scopeSearchSchema } from '../scope-search';
import { rootRoute } from './root-route';

export const AUTHENTICATED_ROUTE_ID = '/_autenticado';

/**
 * Layout das telas logadas. Guarda: sem sessão (`/api/me` → 401) redireciona para `/entrar`
 * preservando o destino em `?redirect=`. O escopo Pessoal/Casal vive na URL e acompanha a
 * navegação; "casal" sem casal volta para pessoal.
 */
export const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_autenticado',
  validateSearch: scopeSearchSchema,
  search: {
    middlewares: [retainSearchParams(['escopo']), stripSearchParams({ escopo: 'pessoal' })],
  },
  beforeLoad: async ({ context, location, search }) => {
    try {
      const me = await context.queryClient.query({ ...meQueryOptions, staleTime: 'static' });
      if (search.escopo === 'casal' && !hasHousehold(me)) {
        // Busca explícita: o `retainSearchParams` não reaproveita o "casal" da URL atual.
        throw redirect({
          to: '.',
          search: (prev) => ({ ...prev, escopo: 'pessoal' as const }),
          replace: true,
        });
      }
    } catch (error) {
      if (isUnauthenticated(error)) {
        throw redirect({ to: '/entrar', search: { redirect: location.href }, replace: true });
      }
      throw error;
    }
  },
  pendingComponent: ShellPending,
  errorComponent: ShellError,
  component: AppShell,
});
