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
import { formatMonthAxis } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { gridProps, seriesColor, useChartAnimation, xAxisProps, yAxisProps } from './chart-theme';
import { makeMoneyTooltip, moneyTick } from './money-tooltip';

export interface CashFlowPoint {
  month: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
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
 */
export function CashFlowChart({ data }: { data: readonly CashFlowPoint[] }) {
  const animate = useChartAnimation();
  const rows = data.map((d) => ({ ...d, outCents: -d.expenseCents }));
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
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonthAxis} {...xAxisProps} />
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
          />
          <Bar
            dataKey="outCents"
            stackId="flow"
            fill={seriesColor.expense}
            maxBarSize={24}
            isAnimationActive={animate}
          />
          <Line
            type="linear"
            dataKey="balanceCents"
            stroke={seriesColor.balance}
            strokeWidth={2}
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
