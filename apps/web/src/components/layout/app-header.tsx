import { Menu as MenuIcon, Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useScrolled } from '@/hooks/use-scrolled';
import { useSlidingIndicator } from '@/hooks/use-sliding-indicator';
import { cn } from '@/lib/utils';
import { AccountMenu, type AccountMenuProps } from './account-menu';
import { ScopeTabs, type Scope } from './scope-tabs';
import { isEditableTarget, SearchField, type SearchFieldProps } from './search-field';

/**
 * Abaixo disto (1280px) o campo de busca do cabeçalho vira só a lupa: com o campo inteiro,
 * "Visão geral" quebrava em duas linhas e, em 1200px, o texto de exemplo aparecia cortado
 * (pareceres das Fases 2 e 3 premium). A lupa abre o mesmo campo, na hora (sem animação), e
 * `/`/Ctrl+K continuam.
 */
export const ROOMY_HEADER_QUERY = '(min-width: 80rem)';

export interface NavItem {
  label: string;
  href: string;
  current?: boolean;
}

/** Link do app (ex.: o do roteador); padrão `<a>`. */
export type HeaderLinkComponent = (props: ComponentProps<'a'> & { href: string }) => ReactNode;

const PlainLink: HeaderLinkComponent = ({ children, ...props }) => <a {...props}>{children}</a>;

export interface AppHeaderProps {
  /** `display_name` de quem está logado (vem da sessão). */
  displayName: string;
  email: string;
  /** `null` = abas neutras (Lançamentos em "Pessoal e casal"). */
  scope: Scope | null;
  onScopeChange: (scope: Scope) => void;
  /** id da região principal afetada pelo escopo. */
  scopeControls?: string;
  /** Motivo de "Casal" estar indisponível (sem casal) — ver `ScopeTabs`. */
  coupleDisabledReason?: string;
  nav: readonly NavItem[];
  onLaunch: () => void;
  /** Busca de lançamentos; ausente enquanto a busca não existe (some o campo e a lupa). */
  search?: Omit<SearchFieldProps, 'layout' | 'onBack' | 'focusOnMount'>;
  /** Componente de link para marca e navegação (roteador do app). */
  linkComponent?: HeaderLinkComponent;
  account: Omit<AccountMenuProps, 'displayName' | 'email' | 'presentation' | 'compact'>;
  /** `auto` segue o breakpoint desktop (1024px); fixe para stories/testes. */
  layout?: 'auto' | 'desktop' | 'mobile';
  className?: string;
}

function Brand({ Link }: { Link: HeaderLinkComponent }) {
  return (
    <Link
      href="/"
      className="focus-ring shrink-0 rounded-sm font-display text-section font-semibold text-text italic opsz-section"
    >
      Finanças
    </Link>
  );
}

function NavLinks({
  nav,
  Link,
  vertical = false,
  onNavigate,
  compact = false,
}: {
  nav: readonly NavItem[];
  Link: HeaderLinkComponent;
  vertical?: boolean;
  /** Chamado ao tocar num item (a folha "Menu" fecha ao navegar — auditoria A1). */
  onNavigate?: () => void;
  /** Desktop estreito (1024–1280px): itens mais juntos (16px) para os 5 itens caberem. */
  compact?: boolean;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const current = nav.find((item) => item.current)?.href ?? null;
  // Fio de 2px que desliza sob o item ativo (só no desktop; a folha do celular usa o fundo).
  const indicatorRef = useSlidingIndicator(listRef, '[aria-current="page"]', current);
  return (
    <ul
      ref={listRef}
      className={cn(
        'relative flex',
        vertical ? 'flex-col' : cn('items-center', compact ? 'gap-4' : 'gap-6'),
      )}
    >
      {nav.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={item.current ? 'page' : undefined}
            onClick={onNavigate}
            className={cn(
              'focus-ring transition-fast inline-flex items-center text-body whitespace-nowrap text-text-subtle hover:text-text',
              'aria-[current=page]:font-medium aria-[current=page]:text-text',
              vertical
                ? 'press-row h-11 w-full px-4 aria-[current=page]:bg-interaction-hover'
                : 'h-(--size-control-md)',
            )}
          >
            {item.label}
          </Link>
        </li>
      ))}
      {vertical ? null : (
        <span
          ref={indicatorRef}
          aria-hidden="true"
          data-slide-indicator=""
          data-testid="nav-indicator"
          className="pointer-events-none absolute bottom-0 left-0 h-(--size-rule-width) bg-rule opacity-0"
        />
      )}
    </ul>
  );
}

/**
 * Masthead (seção 11): marca · navegação · busca · Pessoal|Casal · Lançar · conta.
 * Abaixo de 1024px: marca + lupa + avatar no topo; barra inferior fixa "Menu | Lançar"
 * (navegação na folha "Menu"; Lançar sempre visível — revisão de design da Fase 1).
 */
export function AppHeader({
  displayName,
  email,
  scope,
  onScopeChange,
  scopeControls,
  coupleDisabledReason,
  nav,
  onLaunch,
  search,
  linkComponent: Link = PlainLink,
  account,
  layout = 'auto',
  className,
}: AppHeaderProps) {
  const isDesktopQuery = useMediaQuery(DESKTOP_QUERY, true);
  const desktop = layout === 'auto' ? isDesktopQuery : layout === 'desktop';
  const roomy = useMediaQuery(ROOMY_HEADER_QUERY, true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // A busca aberta no lugar do cabeçalho fecha ao escolher um resultado ou "ver todos" e quando a
  // página muda (ficava por cima do painel do lançamento e da folha do dia — auditoria B4).
  const currentHref = nav.find((item) => item.current)?.href ?? null;
  const [searchPage, setSearchPage] = useState(currentHref);
  if (searchPage !== currentHref) {
    setSearchPage(currentHref);
    setSearchOpen(false);
  }
  const openSearch = search
    ? {
        ...search,
        onSelect: (result: Parameters<SearchFieldProps['onSelect']>[0]) => {
          setSearchOpen(false);
          search.onSelect(result);
        },
        onSeeAll: (query: string) => {
          setSearchOpen(false);
          search.onSeeAll(query);
        },
      }
    : undefined;
  // Desktop estreito: a busca é só a lupa; `/` e Ctrl+K abrem o campo (como o inline faria).
  const compactSearch = desktop && !roomy && Boolean(search);
  useEffect(() => {
    if (!compactSearch || searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
      const cmdK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
      if ((!slash && !cmdK) || isEditableTarget(e.target)) return;
      e.preventDefault();
      setSearchOpen(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [compactSearch, searchOpen]);

  // Fio inferior só depois de rolar (protótipo `.mast.scrolled`); o cabeçalho fica preso no topo.
  const scrolled = useScrolled();
  const shell = cn(
    'sticky top-0 z-30 border-b-(length:--size-hairline-width) bg-bg pt-[env(safe-area-inset-top,0px)] transition-fast dark:bg-surface',
    scrolled ? 'border-border' : 'border-transparent',
    className,
  );
  const inner =
    'mx-auto flex h-(--layout-masthead-height) max-w-(--layout-max-width) items-center px-(--layout-gutter)';

  if (desktop && compactSearch && searchOpen && openSearch) {
    return (
      <header className={shell}>
        <div className={cn(inner, 'gap-8')}>
          <Brand Link={Link} />
          <div className="flex min-w-0 flex-1 items-center">
            <SearchField
              {...openSearch}
              enableShortcut={false}
              layout="expanded"
              focusOnMount
              onBack={() => {
                setSearchOpen(false);
              }}
            />
          </div>
        </div>
      </header>
    );
  }

  if (desktop) {
    return (
      <header className={shell}>
        {/* Entre 1024 e 1280px a calha encolhe (32 → 16px, igual à do menu, que também encolhe —
            5 itens desde o Status financeiro) e a conta vira só o avatar: nada é cortado. */}
        <div className={cn(inner, roomy ? 'gap-8' : 'gap-4')}>
          <Brand Link={Link} />
          <nav aria-label="Principal">
            <NavLinks nav={nav} Link={Link} compact={!roomy} />
          </nav>
          {search && compactSearch ? (
            // A lupa segue o menu, com o mesmo espaço entre itens (16px até o texto de
            // "Categorias": a calha de 16px, menos 8px, mais a folga de 9px do ícone ≈ 17px).
            <IconButton
              label="Buscar lançamentos"
              icon={<Search />}
              className="-ml-2"
              onClick={() => {
                setSearchOpen(true);
              }}
            />
          ) : null}
          <div className="ml-auto flex min-w-0 flex-1 justify-end">
            {search && !compactSearch ? <SearchField {...search} layout="inline" /> : null}
          </div>
          <ScopeTabs
            value={scope}
            onValueChange={onScopeChange}
            controls={scopeControls}
            coupleDisabledReason={coupleDisabledReason}
          />
          <Button icon={<Plus aria-hidden="true" />} onClick={onLaunch}>
            Lançar
          </Button>
          <AccountMenu
            {...account}
            displayName={displayName}
            email={email}
            presentation="dropdown"
            // Abaixo de 1280px só o avatar (o nome segue no topo do menu): o cabeçalho cabe em 1024.
            compact={!roomy}
          />
        </div>
      </header>
    );
  }

  return (
    <>
      <header className={shell}>
        {searchOpen && openSearch ? (
          // Altura mínima (não fixa) e alinhado ao topo: com `h-` fixa + `items-center`, a
          // lista de resultados transbordava para cima e escondia o campo no 360 (parecer Fase 6).
          <div className="mx-auto flex min-h-(--layout-masthead-height) max-w-(--layout-max-width) items-start px-(--layout-gutter) py-3">
            <SearchField
              {...openSearch}
              enableShortcut={false}
              layout="expanded"
              focusOnMount
              onBack={() => {
                setSearchOpen(false);
              }}
            />
          </div>
        ) : (
          <div className={cn(inner, 'gap-2')}>
            <Brand Link={Link} />
            <div className="ml-auto flex items-center gap-2">
              {search ? (
                <IconButton
                  label="Buscar lançamentos"
                  icon={<Search />}
                  size="lg"
                  onClick={() => {
                    setSearchOpen(true);
                  }}
                />
              ) : null}
              <AccountMenu
                {...account}
                displayName={displayName}
                email={email}
                presentation="sheet"
                compact
              />
            </div>
          </div>
        )}
      </header>
      {/* Barra inferior fixa (revisão de design, item 1): Menu (40%) | Lançar (60%). */}
      <div
        role="group"
        aria-label="Ações principais"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[2fr_3fr] items-center gap-2 hairline-t bg-surface pr-[calc(var(--layout-gutter)+env(safe-area-inset-right,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[calc(var(--layout-gutter)+env(safe-area-inset-left,0px))]"
      >
        <div className="flex h-(--layout-masthead-height) items-center">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="lg"
                icon={<MenuIcon aria-hidden="true" />}
                className="w-full"
              >
                Menu
              </Button>
            </SheetTrigger>
            <SheetContent aria-describedby={undefined}>
              <SheetTitle className="px-4 pt-1 pr-14 pb-3">Menu</SheetTitle>
              <nav aria-label="Principal" className="hairline-t pb-4">
                <NavLinks
                  nav={nav}
                  Link={Link}
                  vertical
                  onNavigate={() => {
                    setMenuOpen(false);
                  }}
                />
              </nav>
            </SheetContent>
          </Sheet>
        </div>
        <Button icon={<Plus aria-hidden="true" />} size="lg" className="w-full" onClick={onLaunch}>
          Lançar
        </Button>
      </div>
    </>
  );
}
