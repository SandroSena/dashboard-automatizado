import { useCallback, useLayoutEffect, useState, type ReactNode } from 'react';
import { fn } from 'storybook/test';
import type { AppHeaderProps } from '@/components/layout/app-header';
import type { Scope } from '@/components/layout/scope-tabs';
import type { SearchResults, SearchStatus } from '@/components/layout/search-field';
import { useTheme } from '@/app/providers/theme-provider';
import { emptySearch, navItems, searchResults, sessionUser } from './fixtures';

/** Simula a busca: "ifood" encontra resultados; qualquer outro termo não encontra nada. */
export function useFakeSearch(): {
  status: SearchStatus;
  results?: SearchResults;
  onQueryChange: (q: string) => void;
} {
  const [state, setState] = useState<{ status: SearchStatus; results?: SearchResults }>({
    status: 'idle',
  });
  const onQueryChange = useCallback((q: string) => {
    if (!q) {
      setState({ status: 'idle' });
      return;
    }
    setState({
      status: 'success',
      results: q.toLowerCase().includes('ifood') ? searchResults : emptySearch,
    });
  }, []);
  return { ...state, onQueryChange };
}

/** Props completas de AppHeader para stories, ligadas ao tema e a uma busca fictícia. */
export function useStoryHeaderProps(initialScope: Scope = 'personal'): AppHeaderProps {
  const { theme, setTheme, accent, setAccent } = useTheme();
  const [scope, setScope] = useState<Scope>(initialScope);
  const search = useFakeSearch();
  return {
    displayName: sessionUser.displayName,
    email: sessionUser.email,
    scope,
    onScopeChange: setScope,
    scopeControls: 'conteudo',
    nav: navItems,
    onLaunch: fn(),
    search: { ...search, onSelect: fn(), onSeeAll: fn(), onRetry: fn() },
    account: {
      member: sessionUser.member,
      theme,
      onThemeChange: setTheme,
      accent,
      onAccentChange: setAccent,
      onOpenPreferences: fn(),
      onOpenConnectors: fn(),
      activeConnectors: 2,
      onOpenCouple: fn(),
      partnerName: sessionUser.partnerName,
      onSignOut: fn(),
    },
  };
}

const MOTION_TOKENS = [
  '--motion-duration-fast',
  '--motion-duration-medium',
  '--motion-duration-slow',
  '--motion-duration-pulse',
] as const;

/**
 * Emula `prefers-reduced-motion: reduce` no canvas: zera os mesmos tokens `--motion-*` que os
 * tokens zeram na media query (o Storybook não consegue ligar a media query do sistema).
 * Para conferir a media query real: DevTools → Rendering → "prefers-reduced-motion: reduce".
 */
export function ReducedMotion({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-reduced-motion', 'emulado');
    for (const token of MOTION_TOKENS) root.style.setProperty(token, '0s');
    return () => {
      root.removeAttribute('data-reduced-motion');
      for (const token of MOTION_TOKENS) root.style.removeProperty(token);
    };
  }, []);
  return children;
}
