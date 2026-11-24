import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Tecla de atalho ("/", "Ctrl", "K", "Esc"). */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-control border border-border bg-surface-raised px-1',
        'font-sans text-label leading-none font-medium text-text-subtle',
        className,
      )}
      {...props}
    />
  );
}
