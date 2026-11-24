import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageTitleProps {
  /** Sobretítulo ("NOVEMBRO DE 2026 · PESSOAL"), exibido em caixa alta. */
  overline: string;
  title: string;
  lead?: ReactNode;
  /** À direita no desktop (seletor de mês, ações). */
  aside?: ReactNode;
  className?: string;
}

/** Abertura das telas internas: sobretítulo, título Fraunces e frase de apoio. */
export function PageTitle({ overline, title, lead, aside, className }: PageTitleProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 desktop:flex-row desktop:items-end desktop:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-overline text-text-subtle uppercase">{overline}</p>
        <h1 className="mt-1 font-display text-display text-text opsz-display">{title}</h1>
        {lead ? <div className="mt-2 max-w-prose text-body text-text-subtle">{lead}</div> : null}
      </div>
      {aside ? (
        <div className="flex shrink-0 flex-wrap items-end gap-3 desktop:justify-end">{aside}</div>
      ) : null}
    </div>
  );
}
