import {
  avatarResponseSchema,
  meResponseSchema,
  type AvatarResponse,
  type MeResponse,
  type SignInBody,
  type SignUpBody,
  type UpdateMeBody,
} from '@repo/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { apiRequest, isApiError } from './api-client';

/**
 * Sessão (Better Auth em `/api/auth/*`) e usuário logado (`GET /api/me`). O token vive só no
 * cookie httpOnly; o front nunca o vê. "Há sessão?" = `/api/me` respondeu 200.
 */

export const sessionKeys = {
  me: ['me'] as const,
};

export const meQueryOptions = queryOptions({
  queryKey: sessionKeys.me,
  queryFn: ({ signal }): Promise<MeResponse> =>
    apiRequest('/api/me', { schema: meResponseSchema, signal }),
  staleTime: 5 * 60 * 1000,
  // 401 = sem sessão: não adianta repetir.
  retry: (failureCount, error) =>
    !(isApiError(error) && error.status >= 400 && error.status < 500) && failureCount < 2,
});

/** Há sessão válida agora? (sempre pergunta ao servidor; sem repetir em caso de erro). */
export async function hasActiveSession(queryClient: QueryClient): Promise<boolean> {
  try {
    await queryClient.query({ ...meQueryOptions, staleTime: 0, retry: false });
    return true;
  } catch {
    return false;
  }
}

export async function signIn(body: SignInBody): Promise<void> {
  await apiRequest('/api/auth/sign-in/email', { method: 'POST', body });
}

export async function signUp(body: SignUpBody): Promise<void> {
  await apiRequest('/api/auth/sign-up/email', { method: 'POST', body });
}

/** `PATCH /api/me` (só sessão do navegador) — devolve o `/api/me` atualizado. */
export function updateMe(body: UpdateMeBody): Promise<MeResponse> {
  return apiRequest('/api/me', { method: 'PATCH', body, schema: meResponseSchema });
}

/** `PATCH /api/me { dashboardHintDismissed: true }`: a dica "Editar painel" não volta mais. */
export function dismissDashboardHint(): Promise<MeResponse> {
  return apiRequest('/api/me', {
    method: 'PATCH',
    body: { dashboardHintDismissed: true },
    schema: meResponseSchema,
  });
}

/** `PUT /api/me/avatar` (só sessão): a foto já preparada, em base64 puro. */
export function setAvatar(image: string): Promise<AvatarResponse> {
  return apiRequest('/api/me/avatar', {
    method: 'PUT',
    body: { image },
    schema: avatarResponseSchema,
  });
}

/** `DELETE /api/me/avatar` (só sessão): volta às iniciais. */
export async function removeAvatar(): Promise<void> {
  await apiRequest('/api/me/avatar', { method: 'DELETE' });
}

/** O `/api/me` com a foto de quem está na sessão trocada (topo e lista de membros do casal). */
export function withAvatarUrl(me: MeResponse, avatarUrl: string | null): MeResponse {
  return {
    ...me,
    avatarUrl,
    households: me.households.map((h) => ({
      ...h,
      members: h.members.map((m) => (m.isCurrentUser ? { ...m, avatarUrl } : m)),
    })),
  };
}

export async function signOut(): Promise<void> {
  await apiRequest('/api/auth/sign-out', { method: 'POST', body: {} });
}

/**
 * Destino pós-login vindo da URL (`?redirect=`): só caminhos internos (`/…`, nunca `//host` ou
 * `/\host`) — evita open redirect.
 */
export function safeRedirect(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  if (value.startsWith('/entrar') || value.startsWith('/criar-conta')) return undefined;
  return value;
}

/** Membro do casal (1 = primeiro a entrar) do usuário logado; fora de um casal, 1. */
export function memberOrderOf(me: MeResponse): 1 | 2 {
  const self = me.households[0]?.members.find((m) => m.isCurrentUser);
  return self?.joinOrder === 2 ? 2 : 1;
}

/** Nome do outro membro **atual** do casal ("com Laura"), se houver (ex-membros não contam). */
export function partnerNameOf(me: MeResponse): string | undefined {
  return me.households[0]?.members.find((m) => !m.isCurrentUser && !m.former)?.displayName;
}

export const hasHousehold = (me: MeResponse): boolean => me.households.length > 0;

/** `DELETE /api/me` (só sessão do navegador): confirma digitando o e-mail da conta. */
export async function deleteAccount(confirmEmail: string): Promise<void> {
  await apiRequest('/api/me', { method: 'DELETE', body: { confirmEmail } });
}
