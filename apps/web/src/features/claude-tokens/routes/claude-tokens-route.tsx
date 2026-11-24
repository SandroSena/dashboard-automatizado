import { createRoute } from '@tanstack/react-router';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

/** Preferências → Tokens do Claude (criar, listar, revogar). */
export const claudeTokensRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/preferencias/claude',
}).lazy(() => import('./claude-tokens-page').then((m) => m.Route));
