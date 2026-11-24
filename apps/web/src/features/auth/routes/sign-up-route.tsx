import { lazy } from 'react';
import type { SignUpBody } from '@repo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createRoute, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { rootRoute } from '@/app/routes/root-route';
import { toast } from '@/components/ui/toast';
import { clearPendingInvite } from '@/lib/pending-invite';
import { hasActiveSession, signUp } from '@/lib/session';

/** A tela (formulários) baixa sob demanda; a rota fica leve no bundle inicial. */
const SignUpScreen = lazy(() =>
  import('../components/auth-screens').then((m) => ({ default: m.SignUpScreen })),
);

/**
 * Token de convite em `/criar-conta#convite=<token>`: no fragmento, como o link original
 * (`/convite#<token>`) — nunca na query string, que iria para logs de servidor.
 */
export function signUpInviteTokenFrom(hash: string): string | undefined {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('convite')?.trim();
  return value ? value : undefined;
}

function SignUpPage() {
  const convite = useLocation({ select: (l) => signUpInviteTokenFrom(l.hash) });
  const router = useRouter();
  const queryClient = useQueryClient();

  const onSubmit = async (values: SignUpBody) => {
    await signUp(values);
    // Cadastro já abre a sessão (autoSignIn) e, com convite, já entra no casal.
    queryClient.clear();
    if (values.inviteToken) {
      clearPendingInvite();
      toast({ tone: 'success', title: 'Conta criada — você entrou no casal' });
      await router.navigate({ to: '/', search: { escopo: 'casal' }, replace: true });
      return;
    }
    await router.navigate({ to: '/', replace: true });
  };

  return <SignUpScreen onSubmit={onSubmit} inviteToken={convite} />;
}

export const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/criar-conta',
  beforeLoad: async ({ context }) => {
    if (await hasActiveSession(context.queryClient)) throw redirect({ to: '/', replace: true });
  },
  component: SignUpPage,
});
