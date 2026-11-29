import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'focus-ring transition-fast press inline-flex shrink-0 cursor-pointer items-center justify-center gap-2',
    'rounded-control font-sans font-semibold whitespace-nowrap select-none',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-accent text-accent-contrast hover:bg-accent-hover active:bg-accent-hover disabled:hover:bg-accent',
        secondary:
          'border border-border bg-surface text-text hover:bg-interaction-hover active:bg-interaction-pressed dark:bg-surface-raised',
        ghost: 'text-text hover:bg-interaction-hover active:bg-interaction-pressed',
        danger:
          'bg-negative text-on-negative hover:bg-negative-hover active:bg-negative-hover disabled:hover:bg-negative',
      },
      size: {
        sm: 'h-(--size-control-sm) px-3 text-label [&_svg]:size-4',
        md: 'h-(--size-control-md) px-4 text-body-sm [&_svg]:size-4',
        lg: 'h-(--size-control-lg) px-4 text-body [&_svg]:size-5',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;

export interface ButtonProps extends ComponentProps<'button'>, ButtonVariantProps {
  /** Ícone à esquerda do rótulo (lucide). */
  icon?: ReactNode;
  /** Estado de envio: desabilita, mostra spinner e anuncia `aria-busy`. */
  loading?: boolean;
  /** Renderiza o filho (ex.: `<a>`) com o estilo do botão. */
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  icon,
  loading = false,
  asChild = false,
  disabled,
  children,
  type,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <LoaderCircle
          aria-hidden="true"
          className="motion-safe:animate-spin reduced-motion:animate-[spin_1.6s_linear_infinite]"
        />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
