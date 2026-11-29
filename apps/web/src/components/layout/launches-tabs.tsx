import { Link, useLocation } from '@tanstack/react-router';
import { useRef, type ReactNode } from 'react';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useSlidingIndicator } from '@/hooks/use-sliding-indicator';
import { cn } from '@/lib/utils';

/** Ativa só na rota exata (`/lancamentos` não acende em `/lancamentos/recorrentes`). */
const EXACT = { exact: true, includeSearch: false } as const;

export interface LaunchesTabsProps {
  /**
   * Onde esta instância aparece: abaixo de 1024px as abas ficam logo abaixo do título (dentro do
   * `mobileBetween` do `PageTitle`, antes dos controles da página); no desktop, depois dele.
   */
  placement: 'mobile' | 'desktop';
  className?: string;
}

/**
 * Abas "Lançamentos | Recorrentes" (recorrentes, opção N2): cada aba é uma rota, então são
 * links de verdade com `aria-current="page"` (não `tablist`). O escopo Pessoal/Casal segue junto
 * (`retainSearchParams`). O fio de 2px é o indicador deslizante do cabeçalho; o conteúdo troca
 * sem animação. No celular, as duas dividem a largura (alvo de 44px).
 */
export function LaunchesTabs({ placement, className }: LaunchesTabsProps) {
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const pathname = useLocation({ select: (l) => l.pathname });
  const boxRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useSlidingIndicator(boxRef, '[aria-current="page"]', pathname);
  if (desktop !== (placement === 'desktop')) return null;
  const item = cn(
    'focus-ring transition-fast flex h-11 items-center justify-center text-body whitespace-nowrap text-text-subtle hover:text-text',
    'aria-[current=page]:font-semibold aria-[current=page]:text-text',
    'tablet:h-(--size-control-lg) tablet:justify-start',
  );
  return (
    <nav aria-label="Lançamentos e recorrentes" className={className}>
      <div ref={boxRef} className="relative hairline-b">
        <ul className="grid grid-cols-2 tablet:flex tablet:gap-6">
          <li>
            <Link to="/lancamentos" activeOptions={EXACT} className={item}>
              Lançamentos
            </Link>
          </li>
          <li>
            <Link to="/lancamentos/recorrentes" activeOptions={EXACT} className={item}>
              Recorrentes
            </Link>
          </li>
        </ul>
        <span
          ref={indicatorRef}
          aria-hidden="true"
          data-slide-indicator=""
          className="pointer-events-none absolute bottom-0 left-0 h-(--size-rule-width) bg-rule opacity-0"
        />
      </div>
    </nav>
  );
}

/** Celular: Pessoal | Casal e, logo abaixo, Lançamentos | Recorrentes (antes dos controles). */
export function MobileLaunchesHeader({ scopeTabs }: { scopeTabs: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      {scopeTabs}
      <LaunchesTabs placement="mobile" />
    </div>
  );
}
