import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { buttonVariants } from '@/components/ui/button';

export interface RouterContext {
  queryClient: QueryClient;
}

function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-(--layout-max-width) flex-col items-start justify-center gap-3 px-(--layout-gutter)">
      <title>Página não encontrada · Finanças</title>
      <p className="text-overline text-text-subtle uppercase">Erro 404</p>
      <h1 className="font-display text-title text-text opsz-display">Página não encontrada</h1>
      <p className="max-w-prose text-body text-text-subtle">
        O endereço pode ter mudado ou não existe mais.
      </p>
      <Link to="/" className={buttonVariants({ variant: 'secondary', className: 'mt-2' })}>
        Ir para a visão geral
      </Link>
    </main>
  );
}

export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
});
