import { QueryCache, QueryClient } from '@tanstack/react-query';
import { isApiError, isUnauthenticated } from '@/lib/api-client';

export interface QueryClientHooks {
  /** Uma query recebeu 401 (sessão expirou/foi encerrada em outro lugar). */
  onUnauthenticated?: () => void;
}

/**
 * QueryClient do app: não repete erros 4xx (inclui 401/429), repete até 2× falhas de rede/5xx.
 * Mutações nunca repetem sozinhas.
 */
export function createQueryClient(hooks: QueryClientHooks = {}): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (isUnauthenticated(error)) hooks.onUnauthenticated?.();
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        retry: (failureCount, error) =>
          !(isApiError(error) && error.status >= 400 && error.status < 500) && failureCount < 2,
      },
      mutations: { retry: false },
    },
  });
}
