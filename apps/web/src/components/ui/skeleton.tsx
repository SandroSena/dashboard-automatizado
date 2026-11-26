import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Bloco de carregamento: `surface-sunken` no claro, `surface-raised` no escuro (nada mais
 * escuro que o fundo). Pulso de opacidade, parado com "menos movimento" (globals.css).
 */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        'rounded-sm bg-surface-sunken animate-skeleton dark:bg-surface-raised',
        className,
      )}
      {...props}
    />
  );
}

interface SkeletonGroupProps extends ComponentProps<'div'> {
  /** Texto anunciado ao leitor de tela enquanto carrega. */
  label?: string;
}

function SkeletonGroup({
  label = 'Carregando…',
  className,
  children,
  ...props
}: SkeletonGroupProps) {
  return (
    <div role="status" aria-live="polite" className={className} {...props}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Linhas de texto. */
export function SkeletonLines({
  lines = 3,
  className,
  ...props
}: SkeletonGroupProps & { lines?: number }) {
  return (
    <SkeletonGroup className={cn('flex flex-col gap-2', className)} {...props}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-4', i === lines - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </SkeletonGroup>
  );
}

/** Forma de um KPI: sobretítulo, valor e variação. */
export function SkeletonKpi({ className, ...props }: SkeletonGroupProps) {
  return (
    <SkeletonGroup className={cn('flex flex-col gap-3', className)} {...props}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-3 w-28" />
    </SkeletonGroup>
  );
}

/** Barras verticais (fluxo, comparativos). */
export function SkeletonBars({
  bars = 6,
  className,
  ...props
}: SkeletonGroupProps & { bars?: number }) {
  const heights = ['h-3/5', 'h-4/5', 'h-2/3', 'h-full', 'h-1/2', 'h-3/4'];
  return (
    <SkeletonGroup
      className={cn('flex h-48 items-end justify-around gap-3 hairline-b', className)}
      {...props}
    >
      {Array.from({ length: bars }, (_, i) => (
        <Skeleton key={i} className={cn('w-8 rounded-none', heights[i % heights.length])} />
      ))}
    </SkeletonGroup>
  );
}

/** Barras horizontais (categorias, orçamento). */
export function SkeletonHBars({
  rows = 5,
  className,
  ...props
}: SkeletonGroupProps & { rows?: number }) {
  const widths = ['w-full', 'w-3/5', 'w-1/2', 'w-1/3', 'w-1/4', 'w-1/5'];
  return (
    <SkeletonGroup className={cn('flex flex-col gap-4', className)} {...props}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-[6rem_1fr_5rem] items-center gap-3">
          <Skeleton className="h-3" />
          <Skeleton className={cn('h-2', widths[i % widths.length])} />
          <Skeleton className="h-3" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Gráfico de linha: grade horizontal + faixa ondulada. */
export function SkeletonLineChart({ className, ...props }: SkeletonGroupProps) {
  return (
    <SkeletonGroup
      className={cn('relative flex h-48 flex-col justify-between', className)}
      {...props}
    >
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-3 w-12" />
          <div className="h-px flex-1 bg-border" />
        </div>
      ))}
      <Skeleton className="absolute inset-x-16 top-1/3 h-1/3 rounded-none opacity-70" />
    </SkeletonGroup>
  );
}

/** Calendário do mês (Dias do mês): 5 semanas de 7 dias. */
export function SkeletonCalendar({ className, ...props }: SkeletonGroupProps) {
  return (
    <SkeletonGroup className={cn('grid grid-cols-7 gap-1', className)} {...props}>
      {Array.from({ length: 35 }, (_, i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </SkeletonGroup>
  );
}
