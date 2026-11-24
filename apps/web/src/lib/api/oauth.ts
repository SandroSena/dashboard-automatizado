import {
  listOAuthConnectionsResponseSchema,
  oauthDecisionResponseSchema,
  oauthRequestSchema,
  type OAuthConnectionDto,
  type OAuthDecisionBody,
  type OAuthRequestDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

/**
 * OAuth do conector do Claude (docs/mcp-oauth-contract.md). O front só conhece o id opaco do
 * pedido; PKCE, `client_id` e tokens ficam entre o Claude e a API.
 */
export const oauthKeys = {
  request: (id: string) => ['oauth', 'request', id] as const,
  connections: ['oauth', 'connections'] as const,
};

export const oauthRequestQueryOptions = (id: string) =>
  queryOptions({
    queryKey: oauthKeys.request(id),
    queryFn: ({ signal }): Promise<OAuthRequestDto> =>
      apiRequest(`/api/oauth/requests/${encodeURIComponent(id)}`, {
        schema: oauthRequestSchema,
        signal,
      }),
    // Pedido de uso único e com validade curta: nada de repetir/rebuscar sozinho.
    retry: false,
    staleTime: Infinity,
  });

export function decideOAuthRequest(id: string, body: OAuthDecisionBody) {
  return apiRequest(`/api/oauth/requests/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    body,
    schema: oauthDecisionResponseSchema,
  });
}

export const oauthConnectionsQueryOptions = queryOptions({
  queryKey: oauthKeys.connections,
  queryFn: ({ signal }): Promise<OAuthConnectionDto[]> =>
    apiRequest('/api/oauth/connections', {
      schema: listOAuthConnectionsResponseSchema,
      signal,
    }).then((r) => r.items),
});

export async function disconnectOAuth(id: string): Promise<void> {
  await apiRequest(`/api/oauth/connections/${id}`, { method: 'DELETE' });
}

/** Navegação de página inteira de volta ao Claude (isolada para os testes espionarem). */
export const browserNavigation = {
  assign: (url: string) => {
    window.location.assign(url);
  },
};
