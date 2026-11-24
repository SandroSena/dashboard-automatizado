import { Menu as MenuIcon, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { AccountMenu, type AccountMenuProps } from './account-menu';
import { ScopeTabs, type Scope } from './scope-tabs';
import { SearchField, type SearchFieldProps } from './search-field';

export interface NavItem {
  label: string;
  href: string;
  current?: boolean;
}

export interface AppHeaderProps {
  /** `display_name` de quem está logado (vem da sessão). */
  displayName: string;
  email: string;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  /** id da região principal afetada pelo escopo. */
  scopeControls?: string;
  nav: readonly NavItem[];
  onLaunch: () => void;
  search: Omit<SearchFieldProps, 'layout' | 'onBack' | 'focusOnMount'>;
  account: Omit<AccountMenuProps, 'displayName' | 'email' | 'presentation' | 'compact'>;
  /** `auto` segue o breakpoint desktop (1024px); fixe para stories/testes. */
  layout?: 'auto' | 'desktop' | 'mobile';
  className?: string;
}

function Brand() {
  return (
    <a
      href="/"
      className="focus-ring shrink-0 rounded-sm font-display text-section font-semibold text-text italic opsz-section"
    >
      Finanças
    </a>
  );
}

function NavLinks({ nav, vertical = false }: { nav: readonly NavItem[]; vertical?: boolean }) {
  return (
    <ul className={cn('flex', vertical ? 'flex-col' : 'items-center gap-6')}>
      {nav.map((item) => (
        <li key={item.href}>
          <a
            href={item.href}
            aria-current={item.current ? 'page' : undefined}
            className={cn(
              'focus-ring transition-fast inline-flex items-center text-body text-text-subtle hover:text-text',
              'aria-[current=page]:font-medium aria-[current=page]:text-text',
              vertical
                ? 'h-11 w-full px-4 aria-[current=page]:bg-interaction-hover'
                : 'h-(--size-control-md) border-b-(length:--size-rule-width) border-transparent aria-[current=page]:border-rule',
            )}
          >
            {item.label}
          </a>
        </li>
      ))}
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
  nav,
  onLaunch,
  search,
  account,
  layout = 'auto',
  className,
}: AppHeaderProps) {
  const isDesktopQuery = useMediaQuery(DESKTOP_QUERY, true);
  const desktop = layout === 'auto' ? isDesktopQuery : layout === 'desktop';
  const [searchOpen, setSearchOpen] = useState(false);

  const shell = cn('hairline-b bg-bg dark:bg-surface', className);
  const inner =
    'mx-auto flex h-(--layout-masthead-height) max-w-(--layout-max-width) items-center px-(--layout-gutter)';

  if (desktop) {
    return (
      <header className={shell}>
        <div className={cn(inner, 'gap-8')}>
          <Brand />
          <nav aria-label="Principal">
            <NavLinks nav={nav} />
          </nav>
          <div className="ml-auto flex min-w-0 flex-1 justify-end">
            <SearchField {...search} layout="inline" />
          </div>
          <ScopeTabs value={scope} onValueChange={onScopeChange} controls={scopeControls} />
          <Button icon={<Plus aria-hidden="true" />} onClick={onLaunch}>
            Lançar
          </Button>
          <AccountMenu
            {...account}
            displayName={displayName}
            email={email}
            presentation="dropdown"
          />
        </div>
      </header>
    );
  }

  return (
    <>
      <header className={shell}>
        {searchOpen ? (
          <div className={cn(inner, 'gap-2')}>
            <SearchField
              {...search}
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
            <Brand />
            <div className="ml-auto flex items-center gap-2">
              <IconButton
                label="Buscar lançamentos"
                icon={<Search />}
                size="lg"
                onClick={() => {
                  setSearchOpen(true);
                }}
              />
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
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[2fr_3fr] items-center gap-2 hairline-t bg-surface px-(--layout-gutter) pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex h-(--layout-masthead-height) items-center">
          <Sheet>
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
              <SheetTitle className="px-4 pt-2 pb-3">Menu</SheetTitle>
              <nav aria-label="Principal" className="hairline-t pb-4">
                <NavLinks nav={nav} vertical />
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
