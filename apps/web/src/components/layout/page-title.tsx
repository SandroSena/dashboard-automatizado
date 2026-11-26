import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageTitleProps {
  /** Sobretítulo ("NOVEMBRO DE 2026 · PESSOAL"), exibido em caixa alta. */
  overline: string;
  title: string;
  /** Frase de apoio (pode ter `<strong>` para os números, que ficam na cor do texto). */
  lead?: ReactNode;
  /** À direita no desktop (seletor de mês, filtro segmentado, ações). */
  aside?: ReactNode;
  /** Só no celular, logo abaixo do título e antes do `aside` (abas Pessoal/Casal, como no Casal). */
  mobileBetween?: ReactNode;
  className?: string;
}

/**
 * Abertura das telas internas (redesenho premium, Fase 3 — protótipo `.tx-head`): sobretítulo,
 * título grande em Fraunces e uma frase de apoio; à direita, os controles da página, alinhados
 * pela base. No celular tudo empilha.
 */
export function PageTitle({
  overline,
  title,
  lead,
  aside,
  mobileBetween,
  className,
}: PageTitleProps) {
  return (
    <div
      data-page-title=""
      className={cn(
        'flex flex-col gap-5 desktop:flex-row desktop:items-end desktop:justify-between desktop:gap-6',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-overline text-text-subtle uppercase">{overline}</p>
        <h1 className="mt-1.5 font-display text-display text-balance text-text opsz-display">
          {title}
        </h1>
        {lead ? (
          // `div`: a frase pode ser um skeleton enquanto carrega.
          <div className="mt-2.5 max-w-prose text-body text-pretty text-text-subtle tabular-nums [&_strong]:font-semibold [&_strong]:text-text">
            {lead}
          </div>
        ) : null}
      </div>
      {mobileBetween ? <div className="desktop:hidden">{mobileBetween}</div> : null}
      {aside ? (
        <div className="flex min-w-0 shrink-0 flex-wrap items-end gap-3 desktop:justify-end">
          {aside}
        </div>
      ) : null}
    </div>
  );
}
