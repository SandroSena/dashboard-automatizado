import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface ChartTooltipRow {
  key: string;
  label: string;
  /** `var(--color-*)` da série. */
  color: string;
  value: ReactNode;
  /** "% do total" opcional, já formatado. */
  share?: string;
}

export interface ChartTooltipCardProps {
  title: ReactNode;
  rows: readonly ChartTooltipRow[];
  className?: string;
}

/**
 * Tooltip padrão de gráfico (dataviz §8): `surface-overlay`, raio 6, título + valor (+ % do
 * total). No claro com a sombra de overlay; no escuro só tom + borda (token `none`).
 */
export function ChartTooltipCard({ title, rows, className }: ChartTooltipCardProps) {
  return (
    <div
      className={cn(
        'min-w-36 rounded-overlay border border-border bg-surface-overlay px-3 py-2 text-body-sm text-text shadow-overlay',
        className,
      )}
    >
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: r.color }}
            />
            <span className="text-text-subtle">{r.label}</span>
            <span className="ml-auto pl-3 font-semibold tabular-nums">{r.value}</span>
            {r.share ? <span className="text-text-subtle tabular-nums">{r.share}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
