import {
  acceptInviteResponseSchema,
  invitePreviewSchema,
  type InvitePreviewDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { readPendingInvite } from '@/lib/pending-invite';

/**
 * Convite do casal. O link é `<origem>/convite#<token>`: o token fica no fragmento (não vai em
 * logs de servidor) e segue para a API **só no corpo** (`POST /api/invites/*`).
 */

export const inviteQueryOptions = (token: string) =>
  queryOptions({
    queryKey: ['invite', 'preview', token] as const,
    queryFn: ({ signal }): Promise<InvitePreviewDto> =>
      apiRequest('/api/invites/preview', {
        method: 'POST',
        body: { token },
        schema: invitePreviewSchema,
        signal,
      }),
    // A prévia tem rate limit por IP: não repetir sozinho.
    retry: false,
    staleTime: 60 * 1000,
  });

export function acceptInvite(token: string) {
  return apiRequest('/api/invites/accept', {
    method: 'POST',
    body: { token },
    schema: acceptInviteResponseSchema,
  });
}

/** Token do fragmento de `/convite#<token>` (ou o guardado antes do login). */
export function inviteTokenFrom(hash: string): string | undefined {
  const raw = hash.replace(/^#/, '').trim();
  if (raw) {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return readPendingInvite();
}
