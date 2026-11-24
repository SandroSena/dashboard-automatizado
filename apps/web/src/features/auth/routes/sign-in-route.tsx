import { lazy } from 'react';
import type { SignInBody } from '@repo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createRoute, redirect, useRouter } from '@tanstack/react-router';
import { z } from 'zod';
import { rootRoute } from '@/app/routes/root-route';
import { hasActiveSession, safeRedirect, signIn } from '@/lib/session';

/** A tela (formulários) baixa sob demanda; a rota fica leve no bundle inicial. */
const SignInScreen = lazy(() =>
  import('../components/auth-screens').then((m) => ({ default: m.SignInScreen })),
);

export const signInSearchSchema = z.object({
  /** Destino depois de entrar (só caminhos internos — ver `safeRedirect`). */
  redirect: z.string().optional().catch(undefined),
});

function SignInPage() {
  const search = signInRoute.useSearch();
  const router = useRouter();
  const queryClient = useQueryClient();

  const onSubmit = async (values: SignInBody) => {
    await signIn(values);
    // Nada de cache de outra sessão; o layout autenticado busca /api/me de novo.
    queryClient.clear();
    await router.navigate({ href: safeRedirect(search.redirect) ?? '/', replace: true });
  };

  return <SignInScreen onSubmit={onSubmit} />;
}

export const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrar',
  validateSearch: signInSearchSchema,
  // Quem já tem sessão não vê o login: vai direto para o destino.
  beforeLoad: async ({ context, search }) => {
    if (await hasActiveSession(context.queryClient)) {
      throw redirect({ href: safeRedirect(search.redirect) ?? '/', replace: true });
    }
  },
  component: SignInPage,
});
