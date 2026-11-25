import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoneyCompact, formatMonthAxis } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { gridProps, seriesColor, useChartAnimation, xAxisProps, yAxisProps } from './chart-theme';
import { makeMoneyTooltip, moneyTick } from './money-tooltip';

export interface EvolutionPoint {
  /** `YYYY-MM`. */
  month: string;
  incomeCents: number;
  expenseCents: number;
}

const Tip = makeMoneyTooltip({
  incomeCents: { label: 'Recebido', color: seriesColor.income },
  expenseCents: { label: 'Gasto', color: seriesColor.expense },
});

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

type LabelProps = { index?: number; x?: number | string; y?: number | string };

/**
 * Evolução mensal (dataviz: linha/área até 13 meses): "Recebido" em linha e "Gasto" em área,
 * rótulo direto no último ponto em vez de legenda. Valores em centavos vindos da API.
 */
export function EvolutionChart({
  data,
  tickEvery,
}: {
  data: readonly EvolutionPoint[];
  /** Mostra 1 mês a cada N no eixo (bloco Pequeno); padrão: todos que couberem. */
  tickEvery?: number;
}) {
  const animate = useChartAnimation();
  const lastIndex = data.length - 1;
  // Passos redondos (R$ 5 mil, R$ 10 mil…) a partir do maior valor exibido.
  const axis = niceTicks(Math.max(...data.flatMap((d) => [d.incomeCents, d.expenseCents]), 0));
  const last = data[lastIndex];
  const label =
    (title: string, key: 'incomeCents' | 'expenseCents', color: string) => (props: LabelProps) =>
      props.index === lastIndex && last ? (
        <EndLabel
          x={Number(props.x)}
          y={Number(props.y)}
          title={title}
          cents={last[key]}
          color={color}
        />
      ) : null;

  return (
    <div className="h-64 w-full" data-testid="evolution-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={[...data]} margin={{ top: 8, right: 88, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="month"
            tickFormatter={formatMonthAxis}
            {...xAxisProps}
            interval={tickEvery ? tickEvery - 1 : 'preserveStartEnd'}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            {...yAxisProps}
          />
          <Tooltip
            content={Tip}
            cursor={{ stroke: 'var(--color-text-subtle)', strokeDasharray: '3 3' }}
          />
          <Area
            type="linear"
            dataKey="expenseCents"
            stroke={seriesColor.expense}
            strokeWidth={2}
            fill={seriesColor.expense}
            fillOpacity={0.1}
            isAnimationActive={animate}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.expense, stroke: 'var(--color-surface)' }}
            label={label('Gasto', 'expenseCents', seriesColor.expense)}
          />
          <Line
            type="linear"
            dataKey="incomeCents"
            stroke={seriesColor.income}
            strokeWidth={2}
            isAnimationActive={animate}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.income, stroke: 'var(--color-surface)' }}
            label={label('Recebido', 'incomeCents', seriesColor.income)}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
