import {
  createTokenResponseSchema,
  listTokensResponseSchema,
  type CreateTokenBody,
  type PersonalTokenDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { queryRoots } from './keys';

/** Tokens pessoais do Claude (só com sessão do navegador). */
export const tokensQueryOptions = queryOptions({
  queryKey: queryRoots.tokens,
  queryFn: ({ signal }): Promise<PersonalTokenDto[]> =>
    apiRequest('/api/tokens', { schema: listTokensResponseSchema, signal }).then((r) => r.items),
  staleTime: 60 * 1000,
});

export function createToken(body: CreateTokenBody) {
  return apiRequest('/api/tokens', { method: 'POST', body, schema: createTokenResponseSchema });
}

export async function revokeToken(id: string): Promise<void> {
  await apiRequest(`/api/tokens/${id}`, { method: 'DELETE' });
}
