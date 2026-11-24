import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'accent' | 'positive' | 'negative' | 'warning';

const toneClass: Record<BadgeTone, string> = {
  neutral: 'bg-surface-sunken text-text-subtle dark:bg-surface-raised',
  accent: 'bg-accent-subtle text-text',
  positive: 'bg-surface-sunken text-positive dark:bg-surface-raised',
  negative: 'bg-surface-sunken text-negative dark:bg-surface-raised',
  warning: 'bg-surface-sunken text-text dark:bg-surface-raised',
};

/** Pílula 20px (texto 600) para rótulos curtos: "ex-membro", "arquivada", "3/10". */
export function Badge({
  tone = 'neutral',
  className,
  ...props
}: ComponentProps<'span'> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-label font-semibold whitespace-nowrap',
        toneClass[tone],
        className,
      )}
      {...props}
    />
  );
}
