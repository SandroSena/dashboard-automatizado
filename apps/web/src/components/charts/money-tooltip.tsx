import type { TooltipContentProps, TooltipValueType } from 'recharts';
import { MoneyText } from '@/components/ui/money-text';
import { formatMonthAxis, formatMoneyCompact } from '@/lib/format';
import { ChartTooltipCard } from './chart-tooltip';

export interface SeriesMeta {
  label: string;
  /** `var(--color-*)`. */
  color: string;
}

/** Tooltip de séries mensais em centavos: título "nov/26" + uma linha por série. */
export function makeMoneyTooltip(series: Record<string, SeriesMeta>, absolute = false) {
  return function MoneyTooltip({
    active,
    payload,
    label,
  }: TooltipContentProps<TooltipValueType, string | number>) {
    if (!active || payload.length === 0) return null;
    const rows = payload
      .filter((p) => typeof p.value === 'number' && typeof p.dataKey === 'string')
      .filter((p, i, all) => all.findIndex((q) => q.dataKey === p.dataKey) === i)
      .map((p) => {
        const key = String(p.dataKey);
        const meta = series[key];
        const cents = Math.round(Number(p.value));
        return {
          key,
          label: meta?.label ?? key,
          color: meta?.color ?? 'var(--color-text)',
          value: <MoneyText cents={absolute ? Math.abs(cents) : cents} />,
        };
      });
    return <ChartTooltipCard title={formatMonthAxis(String(label))} rows={rows} />;
  };
}

export const moneyTick = (v: number) => formatMoneyCompact(Math.round(v));
