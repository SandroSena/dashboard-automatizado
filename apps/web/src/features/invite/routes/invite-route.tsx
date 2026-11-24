import { inviteTokenBodySchema } from '@repo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createRoute, useLocation, useRouter } from '@tanstack/react-router';
import { rootRoute } from '@/app/routes/root-route';
import { toast } from '@/components/ui/toast';
import { errorMessage, isApiError, isRateLimited } from '@/lib/api-client';
import { clearPendingInvite, savePendingInvite } from '@/lib/pending-invite';
import { meQueryOptions, sessionKeys } from '@/lib/session';
import { acceptInvite, inviteQueryOptions, inviteTokenFrom } from '../api/invite';
import { InviteScreen, type InviteView } from '../components/invite-screen';

/** Token com o formato do contrato (o servidor valida de novo). */
const isWellFormed = (token: string | undefined): token is string =>
  token !== undefined && inviteTokenBodySchema.safeParse({ token }).success;

function InvitePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const hash = useLocation({ select: (l) => l.hash });
  const token = inviteTokenFrom(hash);
  const valid = isWellFormed(token);

  const preview = useQuery({ ...inviteQueryOptions(token ?? ''), enabled: valid });
  // Sessão opcional: 401 aqui só significa "sem login" (a rota é pública).
  const me = useQuery({ ...meQueryOptions, retry: false });

  const accept = useMutation({
    mutationFn: () => acceptInvite(token ?? ''),
    onSuccess: async () => {
      clearPendingInvite();
      await queryClient.invalidateQueries({ queryKey: sessionKeys.me });
      toast({ tone: 'success', title: 'Você entrou no casal' });
      await router.navigate({ to: '/', search: { escopo: 'casal' }, replace: true });
    },
  });

  let view: InviteView;
  if (!valid) view = { kind: 'missing' };
  else if (preview.isPending || (me.isPending && preview.data?.status === 'pending')) {
    view = { kind: 'loading' };
  } else if (preview.isError) {
    const error = preview.error;
    if (isRateLimited(error)) view = { kind: 'rate-limited', message: errorMessage(error) };
    else if (isApiError(error) && (error.status === 404 || error.status === 400)) {
      view = { kind: 'not-found' };
    } else {
      view = {
        kind: 'error',
        message: errorMessage(error),
        onRetry: () => {
          void preview.refetch();
        },
      };
    }
  } else if (preview.data.status !== 'pending') {
    view = { kind: 'closed', status: preview.data.status };
  } else {
    view = {
      kind: 'pending',
      preview: preview.data,
      ...(me.data ? { viewer: { displayName: me.data.displayName, email: me.data.email } } : {}),
      accepting: accept.isPending,
      ...(accept.isError ? { acceptError: errorMessage(accept.error) } : {}),
      onAccept: () => {
        accept.mutate();
      },
      onSignUp: () => {
        void router.navigate({
          to: '/criar-conta',
          hash: `convite=${encodeURIComponent(token)}`,
        });
      },
      onSignIn: () => {
        // O token não vai na URL do login: fica na aba até voltar para /convite.
        savePendingInvite(token);
        void router.navigate({ to: '/entrar', search: { redirect: '/convite' } });
      },
    };
  }

  return <InviteScreen view={view} />;
}

export const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/convite',
  component: InvitePage,
});
