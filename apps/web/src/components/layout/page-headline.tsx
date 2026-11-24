import type { ReactNode } from 'react';
import { formatGreeting } from '@/lib/greeting';
import { cn } from '@/lib/utils';

export interface PageHeadlineProps {
  /** `display_name` de quem está logado. */
  displayName: string;
  /** Instante usado para a saudação (fuso America/Sao_Paulo). */
  now: Date;
  /** Sobretítulo: "Novembro de 2026 · Pessoal" (exibido em caixa alta). */
  overline: string;
  /** Frase-resposta abaixo da manchete. */
  lead?: ReactNode;
  /** À direita: seletor de mês e "atualizado hoje, 09:12". */
  aside?: ReactNode;
  className?: string;
}

/** Manchete com saudação personalizada ("Boa tarde, <nome>") + frase-resposta. */
export function PageHeadline({
  displayName,
  now,
  overline,
  lead,
  aside,
  className,
}: PageHeadlineProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 desktop:flex-row desktop:items-end desktop:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-overline text-text-subtle uppercase">{overline}</p>
        <h1 className="mt-1 font-display text-display text-text italic opsz-display desktop:not-italic">
          {formatGreeting(displayName, now)}
        </h1>
        {lead ? <p className="mt-2 text-lead text-text">{lead}</p> : null}
      </div>
      {aside ? (
        <div className="flex shrink-0 flex-col items-start gap-2 desktop:items-end">{aside}</div>
      ) : null}
    </div>
  );
}

/** Nota editorial em Fraunces itálico ("atualizado hoje, 09:12"). */
export function EditorialNote({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn('font-display text-body-sm text-text-subtle italic', className)}>{children}</p>
  );
}
