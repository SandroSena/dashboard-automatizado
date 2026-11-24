import { oauthRequestIdSchema, type OAuthDecisionBody } from '@repo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { browserNavigation, decideOAuthRequest, oauthRequestQueryOptions } from '@/lib/api/oauth';
import { errorMessage, isApiError, isRateLimited } from '@/lib/api-client';
import { meQueryOptions, partnerNameOf, signOut } from '@/lib/session';
import { ConsentScreen, EXPIRED_TEXT, type ConsentView } from '../components/consent-screen';

const route = getRouteApi('/autorizar');

const EXPIRED_CODES = new Set(['oauth_request_not_found', 'oauth_request_invalid']);

const isExpired = (error: unknown) =>
  isApiError(error) &&
  (EXPIRED_CODES.has(error.code) || error.status === 404 || error.status === 400);

/** Consentimento: busca o pedido, decide (Permitir/Cancelar) e volta ao Claude pela URL da API. */
export function AuthorizePage() {
  const { pedido } = route.useSearch();
  const router = useRouter();
  const queryClient = useQueryClient();
  const valid = pedido !== undefined && oauthRequestIdSchema.safeParse(pedido).success;
  const id = valid ? pedido : '';
  const request = useQuery({ ...oauthRequestQueryOptions(id), enabled: valid });
  // Escrita marcada por padrão só quando o cliente se identificou e responde ao Claude (§16);
  // "um aplicativo" sem nome e programas locais começam só consultando.
  const [allowWriteChoice, setAllowWrite] = useState<boolean | null>(null);
  const me = useQuery(meQueryOptions);
  const [redirecting, setRedirecting] = useState<boolean | null>(null);

  const decide = useMutation({
    mutationFn: (body: OAuthDecisionBody) => decideOAuthRequest(id, body),
    onSuccess: ({ redirectUrl }, body) => {
      setRedirecting(body.accept);
      // Página inteira (não o roteador): o Claude recebe o código ou `access_denied`.
      browserNavigation.assign(redirectUrl);
    },
  });

  const switchAccount = useMutation({
    mutationFn: signOut,
    onSuccess: async () => {
      queryClient.clear();
      // Volta para cá: a guarda leva ao login e o login traz de volta com o mesmo pedido.
      await router.navigate({ to: '/autorizar', search: { pedido: id }, replace: true });
    },
    onError: (error) => {
      toast({ tone: 'error', title: 'Não foi possível sair', description: errorMessage(error) });
    },
  });

  let view: ConsentView;
  if (!valid) view = { kind: 'expired' };
  else if (redirecting !== null) view = { kind: 'redirecting', accepted: redirecting };
  else if (request.isPending) view = { kind: 'loading' };
  else if (request.isError) {
    const error = request.error;
    if (isRateLimited(error)) view = { kind: 'rate-limited', message: errorMessage(error) };
    else if (isExpired(error)) view = { kind: 'expired' };
    else
      view = {
        kind: 'error',
        message: errorMessage(error),
        onRetry: () => void request.refetch(),
      };
  } else {
    const decideError = decide.isError
      ? isExpired(decide.error)
        ? EXPIRED_TEXT
        : errorMessage(decide.error)
      : undefined;
    const identified = request.data.client.name !== null && request.data.redirect.kind === 'claude';
    const allowWrite = allowWriteChoice ?? identified;
    const partnerName = me.data ? partnerNameOf(me.data) : undefined;
    view = {
      kind: 'ready',
      request: request.data,
      ...(partnerName ? { partnerName } : {}),
      allowWrite,
      onAllowWriteChange: setAllowWrite,
      deciding: decide.isPending ? (decide.variables.accept ? 'accept' : 'deny') : null,
      ...(decideError ? { decideError } : {}),
      onAccept: () => {
        const hasWrite = request.data.scopes.some((s) => s.scope === 'mcp:write');
        decide.mutate({ accept: true, ...(hasWrite ? { allowWrite } : {}) });
      },
      onDeny: () => {
        decide.mutate({ accept: false });
      },
      onSwitchAccount: () => {
        if (!switchAccount.isPending) switchAccount.mutate();
      },
    };
  }

  return <ConsentScreen view={view} />;
}
