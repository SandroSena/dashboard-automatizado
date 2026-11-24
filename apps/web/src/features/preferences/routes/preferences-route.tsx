import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

/** Preferências: aparência, conta, Claude, casal e excluir conta (tela sob demanda). */
export const preferencesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/preferencias',
  component: lazyRouteComponent(() => import('./preferences-page'), 'PreferencesPage'),
});
