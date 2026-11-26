import { Switch as SwitchPrimitive } from 'radix-ui';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps {
  label: ReactNode;
  /** Texto de apoio abaixo do rótulo (associado por `aria-describedby`). */
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Interruptor liga/desliga (Radix Switch, `role="switch"`), trilha com `border-input`. */
export function Switch({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SwitchProps) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    // Só o rótulo (sem descrição): rótulo centrado com a trilha. Com descrição, alinhado ao topo.
    <div className={cn('flex gap-3', description ? 'items-start' : 'items-center', className)}>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={description ? descId : undefined}
        className={cn(
          description ? 'mt-0.5' : null,
          'focus-ring transition-fast relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-border-input bg-surface-sunken',
          'disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-accent data-[state=checked]:bg-accent dark:bg-surface-raised dark:data-[state=checked]:bg-accent',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'transition-move block size-4 translate-x-1 rounded-full bg-text-subtle',
            'data-[state=checked]:translate-x-5 data-[state=checked]:bg-accent-contrast',
          )}
        />
      </SwitchPrimitive.Root>
      <div className="flex min-w-0 flex-col">
        <label htmlFor={id} className="cursor-pointer text-body-sm font-medium text-text">
          {label}
        </label>
        {description ? (
          <p id={descId} className="text-body-sm text-text-subtle">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
