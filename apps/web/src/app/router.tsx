import type { QueryClient } from '@tanstack/react-query';
import { createRouter, type RouterHistory } from '@tanstack/react-router';
import { authorizeRoute } from '@/features/authorize/routes/authorize-route';
import { balanceStatusRoute } from '@/features/balance-status/routes/balance-status-route';
import { budgetsRoute } from '@/features/budgets/routes/budgets-route';
import { categoriesRoute } from '@/features/categories/routes/categories-route';
import { claudeTokensRoute } from '@/features/claude-tokens/routes/claude-tokens-route';
import { createCoupleRoute } from '@/features/couple/routes/create-couple-route';
import { preferencesRoute } from '@/features/preferences/routes/preferences-route';
import { recurringRoute } from '@/features/recurring/routes/recurring-route';
import { transactionsRoute } from '@/features/transactions/routes/transactions-route';
import { signInRoute } from '@/features/auth/routes/sign-in-route';
import { signUpRoute } from '@/features/auth/routes/sign-up-route';
import { inviteRoute } from '@/features/invite/routes/invite-route';
import { createQueryClient } from './query-client';
import { authenticatedRoute } from './routes/authenticated-route';
import { homeRoute } from './routes/home-route';
import { rootRoute } from './routes/root-route';

export const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  inviteRoute,
  authorizeRoute,
  authenticatedRoute.addChildren([
    homeRoute,
    transactionsRoute,
    recurringRoute,
    balanceStatusRoute,
    budgetsRoute,
    categoriesRoute,
    createCoupleRoute,
    preferencesRoute,
    claudeTokensRoute,
  ]),
]);

const PUBLIC_PATHS = ['/entrar', '/criar-conta', '/convite'];

export interface AppRouterOptions {
  /** Histórico em memória nos testes/stories. */
  history?: RouterHistory;
}

/**
 * Router + QueryClient do app. Se qualquer query receber 401 numa tela logada (sessão expirou ou
 * foi encerrada em outro lugar), volta para /entrar guardando o destino e limpa o cache.
 */
export function createAppRouter(options: AppRouterOptions = {}) {
  let onUnauthenticated: () => void = () => undefined;
  const queryClient: QueryClient = createQueryClient({
    onUnauthenticated: () => {
      onUnauthenticated();
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    ...(options.history ? { history: options.history } : {}),
    defaultPreload: 'intent',
    // Dados vêm do TanStack Query; o router não guarda cache próprio dos loaders.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });

  onUnauthenticated = () => {
    const { location } = router.state;
    if (PUBLIC_PATHS.some((p) => location.pathname.startsWith(p))) return;
    void router
      .navigate({ to: '/entrar', search: { redirect: location.href }, replace: true })
      .then(() => {
        queryClient.clear();
      });
  };

  return { router, queryClient };
}

export type AppInstance = ReturnType<typeof createAppRouter>;
export type AppRouter = AppInstance['router'];

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
