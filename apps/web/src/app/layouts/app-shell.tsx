import {
  useMutation,
  useQuery,
  useQueryClient,
  useQueryErrorResetBoundary,
  useSuspenseQuery,
} from '@tanstack/react-query';
import {
  getRouteApi,
  Outlet,
  useLocation,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { RotateCw } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type MouseEvent } from 'react';
import { AppHeader, type HeaderLinkComponent, type NavItem } from '@/components/layout/app-header';
import { ScopeTabs, type Scope } from '@/components/layout/scope-tabs';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { errorMessage } from '@/lib/api-client';
import { useAvatarUpload } from '@/hooks/use-avatar-upload';
import { hasHousehold, meQueryOptions, memberOrderOf, partnerNameOf, signOut } from '@/lib/session';
import { useTransactionSearch } from '@/features/search/api/search';
import { oauthConnectionsQueryOptions } from '@/lib/api/oauth';
import { tokensQueryOptions } from '@/lib/api/tokens';
import { openLaunch, useLaunchStore } from '@/stores/launch-store';

/** O formulário de lançar (React Hook Form + schemas) só baixa quando alguém abre o Lançar. */
const LaunchDialog = lazy(() =>
  import('@/features/transactions/components/launch-dialog').then((m) => ({
    default: m.LaunchDialog,
  })),
);
/** Editor de lançamento e "Compra parcelada" (Fase 6): só baixam quando a URL pede. */
const TransactionOverlays = lazy(() =>
  import('@/features/transactions/components/transaction-overlays').then((m) => ({
    default: m.TransactionOverlays,
  })),
);
/** Editar um recorrente por cima da tela (vindo do "Previsto do mês"): só baixa quando pedido. */
const RecurringOverlay = lazy(() =>
  import('@/features/recurring/components/recurring-overlay').then((m) => ({
    default: m.RecurringOverlay,
  })),
);
import { useTheme } from '../providers/theme-provider';
import { paramFromScope, scopeFromParam } from '../scope-search';

const route = getRouteApi('/_autenticado');

export const MAIN_ID = 'conteudo';

export const COUPLE_DISABLED_REASON = 'Disponível quando você fizer parte de um casal.';

/** Status financeiro (ADR 0028): só pessoal — o Casal fica indisponível nesta tela. */
export const STATUS_PATH = '/status-financeiro';
export const PERSONAL_ONLY_REASON = 'O status financeiro é só seu: o casal não entra.';

const NAV: readonly Omit<NavItem, 'current'>[] = [
  { label: 'Visão geral', href: '/' },
  { label: 'Lançamentos', href: '/lancamentos' },
  { label: 'Status financeiro', href: STATUS_PATH },
  { label: 'Orçamentos', href: '/orcamentos' },
  { label: 'Categorias', href: '/categorias' },
];

/** Link do cabeçalho ligado ao roteador (SPA), preservando Ctrl/⌘+clique e botão do meio. */
const RouterLink: HeaderLinkComponent = ({ href, onClick, children, ...props }) => {
  const router = useRouter();
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    void router.navigate({ href });
  };
  return (
    <a href={href} onClick={handle} {...props}>
      {children}
    </a>
  );
};

/** Sair: encerra a sessão no servidor, vai para /entrar e só então limpa o cache. */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    onSuccess: async () => {
      await router.navigate({ to: '/entrar', replace: true });
      queryClient.clear();
    },
    onError: (error) => {
      toast({ tone: 'error', title: 'Não foi possível sair', description: errorMessage(error) });
    },
  });
}

/** Escopo Pessoal/Casal da URL + troca (fica na página atual) + motivo de Casal indisponível. */
export function useScope() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const { escopo } = route.useSearch();
  // Lançamentos com o contexto "Pessoal e casal" (`?contexto=todos`): não é nenhum dos dois, então
  // as abas ficam neutras (nenhuma marcada).
  const allContexts = useLocation({
    select: (l) =>
      l.pathname === '/lancamentos' && 'contexto' in l.search && l.search.contexto === 'todos',
  });
  // Status financeiro: tela só pessoal — mesmo com `?escopo=casal` na URL ela mostra o pessoal;
  // as abas ficam em "Pessoal" e o "Casal" indisponível, com o motivo (padrão do "sem casal").
  const personalOnly = useLocation({ select: (l) => l.pathname === STATUS_PATH });
  const navigate = useNavigate();
  const scope = personalOnly ? 'personal' : scopeFromParam(escopo);
  return {
    scope,
    /** O que as abas mostram: `null` = neutro ("Pessoal e casal"). */
    tabsValue: allContexts ? null : scope,
    coupleDisabledReason: personalOnly
      ? PERSONAL_ONLY_REASON
      : hasHousehold(me)
        ? undefined
        : COUPLE_DISABLED_REASON,
    onScopeChange: (next: Scope) => {
      // `to: '.'` sem `from`: fica na página atual e só troca o escopo na URL (e sai do
      // "Pessoal e casal", se estava nele).
      void navigate({
        to: '.',
        search: (prev) => ({ ...prev, escopo: paramFromScope(next), contexto: undefined }),
      });
    },
  };
}

/**
 * Abas Pessoal/Casal segmentadas do mobile (< 1024px). A página as coloca logo abaixo da
 * manchete (ordem da v2: saudação → abas); no desktop as abas ficam no cabeçalho.
 */
export function MobileScopeTabs() {
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const { tabsValue, onScopeChange, coupleDisabledReason } = useScope();
  if (desktop) return null;
  return (
    <ScopeTabs
      variant="segmented"
      value={tabsValue}
      onValueChange={onScopeChange}
      controls={MAIN_ID}
      coupleDisabledReason={coupleDisabledReason}
    />
  );
}

/** Layout autenticado: cabeçalho com os dados de quem está logado + conteúdo da rota. */
export function AppShell() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { theme, setTheme, accent, setAccent } = useTheme();
  const signOutMutation = useSignOut();
  const photo = useAvatarUpload();
  const { scope, tabsValue, onScopeChange, coupleDisabledReason } = useScope();
  const search = useTransactionSearch(me);
  const tokens = useQuery({ ...tokensQueryOptions, retry: false });
  const connections = useQuery({ ...oauthConnectionsQueryOptions, retry: false });
  // "N ativos" no menu: tokens não revogados + conexões OAuth.
  const activeTokens =
    tokens.data && connections.data
      ? tokens.data.filter((t) => !t.revokedAt).length + connections.data.length
      : undefined;
  // Subpáginas acendem o item de cima (Lançamentos → Recorrentes).
  const nav = NAV.map((item) => ({
    ...item,
    current: item.href === pathname || (item.href !== '/' && pathname.startsWith(`${item.href}/`)),
  }));
  // Montado a partir da primeira abertura (e mantido, para a animação de saída).
  const launchRequested = useLaunchStore((s) => s.open || s.everOpened);
  const overlay = route.useSearch();
  const overlayRequested = Boolean(overlay.lancamento ?? overlay.compra ?? overlay.parcela);
  // Montado a partir do primeiro pedido (e mantido, para a animação de saída).
  const [recurringRequested, setRecurringRequested] = useState(false);
  if (overlay.editarRecorrente && !recurringRequested) setRecurringRequested(true);

  return (
    <div className="min-h-dvh bg-bg pb-[calc(var(--layout-masthead-height)+env(safe-area-inset-bottom,0px))] text-text desktop:pb-0">
      <a
        href={`#${MAIN_ID}`}
        className="focus-ring sr-only z-50 rounded-control bg-surface-overlay px-3 py-2 text-body font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Pular para o conteúdo
      </a>
      <AppHeader
        displayName={me.displayName}
        email={me.email}
        scope={tabsValue}
        onScopeChange={onScopeChange}
        scopeControls={MAIN_ID}
        coupleDisabledReason={coupleDisabledReason}
        nav={nav}
        linkComponent={RouterLink}
        search={{
          ...search,
          // Abre o lançamento na lista (no escopo dele) para ver/editar.
          // Compra parcelada (Fase 6): abre o painel "Compra parcelada".
          onSelect: (result) => {
            const escopo = result.scope === 'couple' ? 'casal' : 'pessoal';
            void navigate({
              to: '/lancamentos',
              search: result.purchase
                ? { compra: result.purchase.groupId, escopo }
                : { lancamento: result.id, escopo },
            });
          },
          onSeeAll: (q) => {
            void navigate({ to: '/lancamentos', search: { q, contexto: 'todos' } });
          },
        }}
        onLaunch={() => {
          openLaunch();
        }}
        account={{
          member: memberOrderOf(me),
          // Enquanto a foto escolhida pelo menu sobe, o cabeçalho já mostra a prévia (esmaecida).
          avatarUrl: photo.preview ?? me.avatarUrl,
          photo: {
            onFile: photo.upload,
            onRemove: photo.remove,
            uploading: photo.isUploading,
          },
          partnerName: partnerNameOf(me),
          theme,
          onThemeChange: setTheme,
          accent,
          onAccentChange: setAccent,
          onOpenPreferences: () => {
            void navigate({ to: '/preferencias' });
          },
          onOpenConnectors: () => {
            void navigate({ to: '/preferencias/claude' });
          },
          ...(activeTokens !== undefined ? { activeConnectors: activeTokens } : {}),
          onOpenCouple: () => {
            void navigate(
              hasHousehold(me) ? { to: '/', search: { escopo: 'casal' } } : { to: '/casal' },
            );
          },
          onSignOut: () => {
            if (!signOutMutation.isPending) signOutMutation.mutate();
          },
        }}
      />
      <main
        id={MAIN_ID}
        tabIndex={-1}
        className="mx-auto flex max-w-(--layout-max-width) flex-col gap-8 px-(--layout-gutter) py-6 outline-none desktop:gap-10 desktop:py-10"
      >
        <Outlet />
      </main>
      {launchRequested ? (
        <Suspense fallback={null}>
          <LaunchDialog me={me} scope={scope} />
        </Suspense>
      ) : null}
      {overlayRequested ? (
        <Suspense fallback={null}>
          <TransactionOverlays me={me} />
        </Suspense>
      ) : null}
      {recurringRequested ? (
        <Suspense fallback={null}>
          <RecurringOverlay me={me} />
        </Suspense>
      ) : null}
    </div>
  );
}

/** Enquanto a sessão é conferida: silhueta do cabeçalho e da manchete. */
export function ShellPending() {
  return (
    <div className="min-h-dvh bg-bg" aria-busy="true">
      <span className="sr-only" role="status">
        Carregando…
      </span>
      <div className="hairline-b dark:bg-surface">
        <div className="mx-auto flex h-(--layout-masthead-height) max-w-(--layout-max-width) items-center gap-6 px-(--layout-gutter)">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="ml-auto size-10 rounded-full" />
        </div>
      </div>
      <div className="mx-auto flex max-w-(--layout-max-width) flex-col gap-3 px-(--layout-gutter) py-10">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-9 w-72 max-w-full" />
      </div>
    </div>
  );
}

/** Falha ao carregar a sessão (rede/5xx): explica e oferece tentar de novo. */
export function ShellError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  // Skill tanstack-router-query: zera o boundary de erro do Query junto com o do router.
  const queryErrorResetBoundary = useQueryErrorResetBoundary();
  useEffect(() => {
    queryErrorResetBoundary.reset();
  }, [queryErrorResetBoundary]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-(--layout-max-width) flex-col items-start justify-center gap-4 px-(--layout-gutter)">
      <title>Erro · Finanças</title>
      <h1 className="font-display text-title text-text opsz-display">
        Não conseguimos abrir o painel
      </h1>
      <FormAlert tone="error" title="Algo deu errado" className="w-full max-w-md">
        {errorMessage(error)}
      </FormAlert>
      <Button
        variant="secondary"
        icon={<RotateCw aria-hidden="true" />}
        onClick={() => {
          reset();
          void router.invalidate();
        }}
      >
        Tentar de novo
      </Button>
    </main>
  );
}
