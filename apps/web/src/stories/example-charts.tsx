/**
 * Gráficos de exemplo (Recharts) só para provar a moldura `ChartFrame` nas stories.
 * Cores exclusivamente por `var(--color-*)`; valores em centavos, formatados no eixo/tooltip.
 */
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from 'recharts';
import {
  gridProps,
  seriesColor,
  useChartAnimation,
  xAxisProps,
  yAxisProps,
} from '@/components/charts/chart-theme';
import { ChartTooltipCard } from '@/components/charts/chart-tooltip';
import { MoneyText } from '@/components/ui/money-text';
import { formatMoneyCompact, formatMonthAxis } from '@/lib/format';
import { cashFlow, monthlyEvolution } from './fixtures';

const seriesLabel: Record<string, string> = {
  received: 'Recebido',
  spent: 'Gasto',
  balance: 'Saldo',
};

const seriesVar: Record<string, string> = {
  received: seriesColor.income,
  spent: seriesColor.expense,
  balance: seriesColor.balance,
};

function MoneyTooltip({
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
      return {
        key,
        label: seriesLabel[key] ?? key,
        color: seriesVar[key] ?? seriesColor.balance,
        value: <MoneyText cents={Math.round(Number(p.value))} compact />,
      };
    });
  return <ChartTooltipCard title={formatMonthAxis(String(label))} rows={rows} />;
}

const moneyTick = (v: number) => formatMoneyCompact(Math.round(v));

/** Linha "Recebido" + área "Gasto", 12 meses, rótulo direto no último ponto. */
export function MonthlyEvolutionChart() {
  const animate = useChartAnimation();
  const last = monthlyEvolution[monthlyEvolution.length - 1];
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={monthlyEvolution} margin={{ top: 8, right: 88, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonthAxis} {...xAxisProps} />
          <YAxis
            tickFormatter={moneyTick}
            ticks={[0, 500_000, 1_000_000, 1_500_000]}
            domain={[0, 1_500_000]}
            {...yAxisProps}
          />
          <Tooltip
            content={MoneyTooltip}
            cursor={{ stroke: 'var(--color-text-subtle)', strokeDasharray: '3 3' }}
          />
          <Area
            type="linear"
            dataKey="spent"
            stroke={seriesColor.expense}
            strokeWidth={2}
            fill={seriesColor.expense}
            fillOpacity={0.1}
            isAnimationActive={animate}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.expense, stroke: 'var(--color-surface)' }}
            label={(props: { index?: number; x?: number | string; y?: number | string }) =>
              props.index === monthlyEvolution.length - 1 && last ? (
                <EndLabel
                  x={Number(props.x)}
                  y={Number(props.y)}
                  title="Gasto"
                  cents={last.spent}
                  color={seriesColor.expense}
                />
              ) : null
            }
          />
          <Line
            type="linear"
            dataKey="received"
            stroke={seriesColor.income}
            strokeWidth={2}
            isAnimationActive={animate}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.income, stroke: 'var(--color-surface)' }}
            label={(props: { index?: number; x?: number | string; y?: number | string }) =>
              props.index === monthlyEvolution.length - 1 && last ? (
                <EndLabel
                  x={Number(props.x)}
                  y={Number(props.y)}
                  title="Recebido"
                  cents={last.received}
                  color={seriesColor.income}
                />
              ) : null
            }
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function EndLabel({
  x,
  y,
  title,
  cents,
  color,
}: {
  x: number;
  y: number;
  title: string;
  cents: number;
  color: string;
}) {
  return (
    <g>
      <circle cx={x} cy={y} r={4} fill={color} />
      <text x={x + 10} y={y - 2} className="text-axis font-semibold" fill={color}>
        {title}
      </text>
      <text x={x + 10} y={y + 12} className="fill-text text-axis font-semibold">
        {formatMoneyCompact(cents)}
      </text>
    </g>
  );
}

/** Barras divergentes (recebido ↑, gasto ↓) + linha de saldo. */
export function CashFlowChart() {
  const animate = useChartAnimation();
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={cashFlow}
          stackOffset="sign"
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        >
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonthAxis} {...xAxisProps} />
          <YAxis
            tickFormatter={moneyTick}
            ticks={[-1_500_000, -750_000, 0, 750_000, 1_500_000]}
            domain={[-1_500_000, 1_500_000]}
            {...yAxisProps}
          />
          <ReferenceLine y={0} stroke="var(--color-text-subtle)" />
          <Tooltip content={MoneyTooltip} cursor={{ fill: 'var(--color-interaction-hover)' }} />
          <Bar
            dataKey="received"
            stackId="flow"
            fill={seriesColor.income}
            barSize={22}
            isAnimationActive={animate}
          />
          <Bar
            dataKey="spent"
            stackId="flow"
            fill={seriesColor.expense}
            barSize={22}
            isAnimationActive={animate}
          />
          <Line
            type="linear"
            dataKey="balance"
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
