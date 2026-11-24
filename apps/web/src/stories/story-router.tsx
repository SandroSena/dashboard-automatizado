import type { MeResponse } from '@repo/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { App } from '@/app/app';
import { createAppRouter } from '@/app/router';
import { sessionKeys } from '@/lib/session';

const StoryContent = createContext<ReactNode>(null);

function StoryOutlet() {
  return useContext(StoryContent);
}

/** Router mínimo em memória para componentes que usam `<Link>` (telas de auth). */
export function StoryRouter({ children }: { children: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: StoryOutlet }),
      history: createMemoryHistory(),
    }),
  );
  return (
    <StoryContent value={children}>
      <RouterProvider router={router} />
    </StoryContent>
  );
}

/**
 * O app de verdade (router + shell) já logado: a sessão (`/api/me`) vem pré-carregada no cache
 * do Query, então nada é buscado na rede. Use para as telas autenticadas.
 */
export function LoggedInApp({ me, path = '/' }: { me: MeResponse; path?: string }) {
  const [instance] = useState(() => {
    const created = createAppRouter({ history: createMemoryHistory({ initialEntries: [path] }) });
    created.queryClient.setQueryData(sessionKeys.me, me);
    return created;
  });
  return <App instance={instance} />;
}
