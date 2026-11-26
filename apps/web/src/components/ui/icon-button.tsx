import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Tooltip } from './tooltip';

export const iconButtonVariants = cva(
  [
    'focus-ring transition-fast press inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control text-text',
    'disabled:cursor-not-allowed disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        ghost: 'hover:bg-interaction-hover active:bg-interaction-pressed',
        secondary:
          'border border-border bg-surface hover:bg-interaction-hover active:bg-interaction-pressed dark:bg-surface-raised',
      },
      size: {
        /** 36px — desktop */
        md: 'size-(--size-control-md) [&_svg]:size-(--size-icon-md)',
        /** 40px — toque / cabeçalho mobile */
        lg: 'size-(--size-control-lg) [&_svg]:size-(--size-icon-lg)',
      },
      shape: {
        square: '',
        round: 'rounded-full',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'md', shape: 'square' },
  },
);

export interface IconButtonProps
  extends
    Omit<ComponentProps<'button'>, 'aria-label' | 'children'>,
    VariantProps<typeof iconButtonVariants> {
  /** Nome acessível obrigatório — também vira o texto do tooltip. */
  label: string;
  icon: ReactNode;
  /** Desliga o tooltip (ex.: quando o rótulo já está visível ao lado). */
  hideTooltip?: boolean;
}

export function IconButton({
  label,
  icon,
  variant,
  size,
  shape,
  className,
  hideTooltip = false,
  type,
  ...props
}: IconButtonProps) {
  const button = (
    <button
      type={type ?? 'button'}
      aria-label={label}
      className={cn(iconButtonVariants({ variant, size, shape }), className)}
      {...props}
    >
      {icon}
    </button>
  );
  if (hideTooltip) return button;
  return <Tooltip content={label}>{button}</Tooltip>;
}
