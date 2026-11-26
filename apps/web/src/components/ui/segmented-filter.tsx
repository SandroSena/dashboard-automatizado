import { useRef, type ReactNode } from 'react';
import { useSlidingIndicator } from '@/hooks/use-sliding-indicator';
import { cn } from '@/lib/utils';

export interface SegmentedFilterOption<T extends string> {
  value: T;
  label: ReactNode;
}

export interface SegmentedFilterProps<T extends string> {
  /** Nome do grupo (leitor de tela): "Mostrar". */
  label: string;
  options: readonly SegmentedFilterOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}

/**
 * Filtro segmentado com **pílula deslizante** (redesenho premium, Fase 3 — protótipo `.chips`):
 * botões de alternância (`aria-pressed`) num grupo; a pílula vai de um para o outro em 240ms
 * `in-out` (`useSlidingIndicator`, modo largura: os cantos não se deformam) e não anima ao
 * carregar. O ativo muda também a cor do texto e tem o contorno da pílula (`border-input`,
 * ≥ 3:1) — nunca só o fundo. Para escolha dentro de formulário, use `ChoiceGroup` (rádios).
 */
export function SegmentedFilter<T extends string>({
  label,
  options,
  value,
  onValueChange,
  className,
}: SegmentedFilterProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const pillRef = useSlidingIndicator(groupRef, '[aria-pressed="true"]', value, 'width');
  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={label}
      className={cn(
        'relative inline-flex min-w-0 gap-0.5 rounded-lg border border-border-input bg-surface p-0.5 dark:bg-surface-raised',
        className,
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        data-slide-indicator=""
        className="pointer-events-none absolute inset-y-0.5 left-0 rounded-control border border-border-input bg-surface-raised opacity-0 dark:bg-surface-overlay"
      />
      {options.map((o) => {
        const pressed = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => {
              if (!pressed) onValueChange(o.value);
            }}
            className={cn(
              'focus-ring transition-fast press relative inline-flex h-(--size-control-sm) flex-auto cursor-pointer items-center justify-center rounded-control px-2.5 text-label font-medium whitespace-nowrap tablet:px-3',
              pressed ? 'text-text' : 'text-text-subtle hover:text-text',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
