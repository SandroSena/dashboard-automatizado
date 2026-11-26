import { useId } from 'react';
import type { WidgetSize } from '@repo/shared';
import { GRID_COLUMNS, type SizeColumns } from '@/lib/dashboard-layout/layout';
import { cn } from '@/lib/utils';

export interface SizePickerProps {
  blockTitle: string;
  sizes: readonly WidgetSize[];
  labels: Readonly<Record<WidgetSize, string>>;
  /** Colunas por largura (desktop), para o desenho de quanto ocupa. */
  columns: SizeColumns;
  value: WidgetSize;
  onChange: (size: WidgetSize) => void;
  disabled?: boolean;
  /** Aviso sob o seletor (ex.: no tablet, duas larguras ficam iguais). Descreve o grupo. */
  note?: string | undefined;
}

/** Miniatura de quanto o bloco ocupa da linha (3 partes; o casal usa 2). */
function SizeGlyph({ cols, parts }: { cols: number; parts: number }) {
  const filled = Math.round((cols / GRID_COLUMNS) * parts);
  return (
    <span aria-hidden="true" className="inline-flex gap-px">
      {Array.from({ length: parts }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-2.5 w-1.5 rounded-xs border border-current',
            i < filled ? 'bg-current' : 'bg-transparent opacity-60',
          )}
        />
      ))}
    </span>
  );
}

/**
 * "Largura": rádios nativos (setas trocam, Tab entra/sai). O escolhido muda preenchimento e
 * texto, não só a cor. Muda na hora (no rascunho).
 */
export function SizePicker({
  blockTitle,
  sizes,
  labels,
  columns,
  value,
  onChange,
  disabled = false,
  note,
}: SizePickerProps) {
  const id = useId();
  // Partes da linha: 3 no pessoal (P = 4 colunas), 2 no casal (Metade = 6).
  const smallest = Math.min(...sizes.map((s) => columns[s] ?? GRID_COLUMNS), GRID_COLUMNS);
  const parts = Math.max(2, Math.round(GRID_COLUMNS / Math.min(smallest, GRID_COLUMNS / 2)));
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span aria-hidden="true" className="text-label text-text-subtle">
        Largura
      </span>
      <div
        role="radiogroup"
        aria-label={`Largura de ${blockTitle}`}
        aria-describedby={note ? `${id}-note` : undefined}
        className="inline-flex gap-0.5 rounded-control border border-border-input p-0.5"
      >
        {sizes.map((size) => (
          <label
            key={size}
            className={cn(
              'transition-fast press relative inline-flex h-(--size-control-sm) cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-label text-text',
              'hover:bg-interaction-hover has-checked:bg-accent has-checked:text-accent-contrast',
              'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
            )}
          >
            <input
              type="radio"
              name={`${id}-size`}
              value={size}
              checked={value === size}
              disabled={disabled}
              onChange={() => {
                onChange(size);
              }}
              className="sr-only"
            />
            <SizeGlyph cols={columns[size] ?? GRID_COLUMNS} parts={parts} />
            {labels[size]}
          </label>
        ))}
      </div>
      {note ? (
        <p id={`${id}-note`} className="basis-full text-label text-text-subtle">
          {note}
        </p>
      ) : null}
    </div>
  );
}
