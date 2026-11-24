import type { ComponentProps } from 'react';
import { initialsOf } from '@/lib/greeting';
import { cn } from '@/lib/utils';

export type MemberOrder = 1 | 2;

export interface AvatarProps extends Omit<ComponentProps<'span'>, 'children'> {
  displayName: string;
  /** Ordem de entrada no casal (1 = member-a, 2 = member-b). Fora de um casal: 1. */
  member?: MemberOrder;
  size?: 'sm' | 'md';
}

/** Círculo com iniciais na cor fixa do membro (texto `on-member`). Decorativo por padrão. */
export function Avatar({ displayName, member = 1, size = 'md', className, ...props }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-sans font-semibold text-on-member select-none',
        member === 1 ? 'bg-member-a' : 'bg-member-b',
        size === 'md' ? 'size-10 text-body' : 'size-8 text-label',
        className,
      )}
      {...props}
    >
      {initialsOf(displayName)}
    </span>
  );
}
