import type { MonthStatus } from '@repo/shared';
import { useId } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { niceTicks } from '@/lib/series';
import { gridProps, seriesColor, useChartAnimation, xAxisProps, yAxisProps } from './chart-theme';
import { hatchedBarShape, HatchPattern, isFuture, monthAxisTick, svgId } from './future-months';
import { makeMoneyTooltip, moneyTick } from './money-tooltip';

export interface CashFlowPoint {
  month: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Da API (Fase 6): meses futuros têm só o que já foi lançado. */
  monthStatus?: MonthStatus;
}

const Tip = makeMoneyTooltip(
  {
    incomeCents: { label: 'Recebido', color: seriesColor.income },
    outCents: { label: 'Gasto', color: seriesColor.expense },
    balanceCents: { label: 'Saldo', color: seriesColor.balance },
  },
  false,
);

/**
 * Fluxo de caixa (dataviz: barras divergentes — receita ↑, despesa ↓ — + linha de saldo).
 * O gasto é desenhado para baixo (sinal só de exibição); o saldo vem pronto da API.
 *
 * Meses futuros (Fase 6, G1): barras hachuradas (contorno + listras) e o saldo para em hoje —
 * mês sem receita lançada não tem saldo. A escala é a mesma para todos os meses, de propósito.
 */
export function CashFlowChart({ data }: { data: readonly CashFlowPoint[] }) {
  const animate = useChartAnimation();
  const id = useId();
  const hatchIn = svgId(id, 'hachura-recebido');
  const hatchOut = svgId(id, 'hachura-gasto');
  const rows = data.map((d) => ({
    ...d,
    outCents: -d.expenseCents,
    balanceCents: isFuture(d) ? null : d.balanceCents,
  }));
  const axis = niceTicks(
    Math.max(...data.flatMap((d) => [d.incomeCents, d.expenseCents, Math.abs(d.balanceCents)]), 0),
    { symmetric: true, count: 2 },
  );
  return (
    <div className="h-56 w-full" data-testid="cash-flow-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={rows}
          stackOffset="sign"
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        >
          <defs>
            <HatchPattern id={hatchIn} color={seriesColor.income} />
            <HatchPattern id={hatchOut} color={seriesColor.expense} />
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="month"
            {...xAxisProps}
            tick={monthAxisTick(new Set(data.filter(isFuture).map((d) => d.month)))}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            {...yAxisProps}
          />
          <ReferenceLine y={0} stroke="var(--color-text-subtle)" />
          <Tooltip content={Tip} cursor={{ fill: 'var(--color-interaction-hover)' }} />
          <Bar
            dataKey="incomeCents"
            stackId="flow"
            fill={seriesColor.income}
            maxBarSize={24}
            isAnimationActive={animate}
            shape={hatchedBarShape(seriesColor.income, hatchIn)}
          />
          <Bar
            dataKey="outCents"
            stackId="flow"
            fill={seriesColor.expense}
            maxBarSize={24}
            isAnimationActive={animate}
            shape={hatchedBarShape(seriesColor.expense, hatchOut, 'down')}
          />
          <Line
            type="linear"
            dataKey="balanceCents"
            stroke={seriesColor.balance}
            strokeWidth={2}
            connectNulls={false}
            dot={{
              r: 4,
              fill: 'var(--color-surface)',
              stroke: seriesColor.balance,
              strokeWidth: 2,
            }}
            isAnimationActive={animate}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
