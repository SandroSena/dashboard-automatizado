import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/app/app';
import { createAppRouter } from '@/app/router';

/** Renderiza o app inteiro (router + Query + MSW) a partir de uma URL. */
export function renderApp(initialPath: string) {
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const instance = createAppRouter({ history });
  const user = userEvent.setup();
  render(<App instance={instance} />);
  return { history, queryClient: instance.queryClient, router: instance.router, user, screen };
}

export type AppHarness = ReturnType<typeof renderApp>;

/** Caminho + busca atuais do histórico em memória. */
export const currentHref = (history: AppHarness['history']) =>
  `${history.location.pathname}${history.location.search}`;
