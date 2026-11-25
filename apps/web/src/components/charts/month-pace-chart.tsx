import {
  Area,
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
import { MoneyText } from '@/components/ui/money-text';
import { formatMoneyCompact } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { cn } from '@/lib/utils';
import { gridProps, seriesColor, useChartAnimation, xAxisProps, yAxisProps } from './chart-theme';
import { ChartTooltipCard, type ChartTooltipRow } from './chart-tooltip';
import { moneyTick } from './money-tooltip';

/** Cor da linha do mês anterior (comparação): neutra, nunca a de uma série. */
export const PREVIOUS_MONTH_COLOR = 'var(--color-text-subtle)';

export interface PacePoint {
  /** Dia do mês (1–31). */
  day: number;
  /** Despesas somadas do dia 1 até este dia (centavos, da API). */
  cumulativeCents: number;
}

export interface MonthPaceChartProps {
  /** Dias contados (no mês corrente, até hoje). */
  points: readonly PacePoint[];
  daysInMonth: number;
  /** Dia de hoje no mês corrente (linha "hoje"); `null` nos outros meses. */
  todayDay: number | null;
  /** Estimativa do fim do mês (da API); `null` = sem estimativa. */
  projectionCents: number | null;
  /** A estimativa passa do que entrou (rótulo extra, sem cor de alerta). */
  exceedsIncome?: boolean | null;
  /** O que entrou no mês (linha horizontal); `null` = sem a linha (casal). */
  incomeCents: number | null;
  /** Mesmo mês anterior somado dia a dia (pontilhado), para comparar o mesmo dia. */
  previous?: { label: string; points: readonly PacePoint[] } | null;
  /** Rótulo do ponto final da linha cheia ("Gasto", "Gasto do casal"). */
  seriesLabel: string;
  /** "nov" (tooltip: "05 nov"). */
  monthShort: string;
  /**
   * Mês futuro: só o já lançado — linha tracejada e ponto vazado (regra G1 da Fase 6, como na
   * Evolução).
   */
  future?: boolean;
  className?: string;
}

interface Row {
  day: number;
  cumulative: number | null;
  estimate: number | null;
  previous: number | null;
}

const dayTitle = (day: number, monthShort: string) =>
  `${String(day).padStart(2, '0')} ${monthShort}`;

/**
 * Ritmo do mês (Fase 7, opção A): o gasto somado dia a dia (área), a estimativa do fim do mês
 * marcada três vezes (tracejado, ponto vazado e a palavra "estimativa"), a linha do que entrou
 * e, com histórico, o mês anterior pontilhado. Os números vêm prontos da API; aqui só desenha.
 */
export function MonthPaceChart({
  points,
  daysInMonth,
  todayDay,
  projectionCents,
  exceedsIncome = null,
  incomeCents,
  previous = null,
  seriesLabel,
  monthShort,
  future = false,
  className,
}: MonthPaceChartProps) {
  const animate = useChartAnimation();
  const byDay = new Map(points.map((p) => [p.day, p.cumulativeCents]));
  const prevByDay = new Map((previous?.points ?? []).map((p) => [p.day, p.cumulativeCents]));
  const last = points[points.length - 1];
  const lastDay = last?.day ?? 0;
  const hasEstimate = projectionCents !== null && last !== undefined && lastDay < daysInMonth;
  const lastCumulative = last ? last.cumulativeCents : null;
  const rows: Row[] = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    return {
      day,
      cumulative: byDay.get(day) ?? null,
      estimate: !hasEstimate
        ? null
        : day === lastDay
          ? lastCumulative
          : day === daysInMonth
            ? projectionCents
            : null,
      previous: prevByDay.get(day) ?? null,
    };
  });
  const values = [
    ...points.map((p) => p.cumulativeCents),
    ...(previous?.points ?? []).map((p) => p.cumulativeCents),
    hasEstimate ? projectionCents : 0,
    incomeCents ?? 0,
  ];
  const axis = niceTicks(Math.max(...values, 0));
  const ticks = [1, 5, 10, 15, 20, 25, daysInMonth].filter(
    (d, i, all) =>
      d <= daysInMonth && all.indexOf(d) === i && !(d !== daysInMonth && d > daysInMonth - 3),
  );

  function Tip({ active, payload }: TooltipContentProps<TooltipValueType, string | number>) {
    const row = payload[0]?.payload as Row | undefined;
    if (!active || !row) return null;
    const out: ChartTooltipRow[] = [];
    if (row.cumulative !== null) {
      out.push({
        key: 'cumulative',
        label: 'Somado até o dia',
        color: seriesColor.expense,
        value: <MoneyText cents={row.cumulative} />,
      });
    }
    if (row.estimate !== null && row.day === daysInMonth) {
      out.push({
        key: 'estimate',
        label: 'Estimativa',
        color: seriesColor.expense,
        value: <MoneyText cents={row.estimate} />,
      });
    }
    if (row.previous !== null && previous) {
      out.push({
        key: 'previous',
        label: previous.label,
        color: PREVIOUS_MONTH_COLOR,
        value: <MoneyText cents={row.previous} />,
      });
    }
    if (out.length === 0) return null;
    return <ChartTooltipCard title={dayTitle(row.day, monthShort)} rows={out} />;
  }

  type LabelProps = { index?: number; x?: number | string; y?: number | string };

  const SeriesEnd = (props: LabelProps) => {
    if (props.index !== lastDay - 1 || !last) return null;
    const x = Number(props.x);
    const y = Number(props.y);
    return (
      <g>
        <circle
          cx={x}
          cy={y}
          r={4}
          fill={future ? 'var(--color-surface)' : seriesColor.expense}
          stroke={seriesColor.expense}
          strokeWidth={future ? 2 : 0}
        />
        <text
          x={x - 8}
          y={y - 10}
          textAnchor="end"
          className="chart-label-halo text-axis font-semibold"
          fill={seriesColor.expense}
        >
          {seriesLabel} {formatMoneyCompact(last.cumulativeCents)}
        </text>
      </g>
    );
  };

  const EstimateEnd = (props: LabelProps) => {
    if (props.index !== daysInMonth - 1 || projectionCents === null) return null;
    const x = Number(props.x);
    const y = Number(props.y);
    return (
      <g data-testid="pace-estimate">
        <circle
          cx={x}
          cy={y}
          r={4}
          fill="var(--color-surface)"
          stroke={seriesColor.expense}
          strokeWidth={2}
        />
        <text x={x + 8} y={y - 14} className="chart-label-halo fill-text-subtle text-axis italic">
          estimativa
        </text>
        <text x={x + 8} y={y} className="chart-label-halo fill-text text-axis font-semibold">
          {formatMoneyCompact(projectionCents)}
        </text>
        {exceedsIncome ? (
          <text x={x + 8} y={y + 14} className="fill-text-subtle text-axis italic">
            passa do que entrou
          </text>
        ) : null}
      </g>
    );
  };

  return (
    <div className={cn('h-64 w-full', className)} data-testid="month-pace-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={rows}
          margin={{ top: 16, right: hasEstimate ? 96 : 24, bottom: 0, left: 0 }}
        >
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="day"
            type="number"
            domain={[1, daysInMonth]}
            ticks={ticks}
            {...xAxisProps}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            {...yAxisProps}
          />
          {/* "hoje" antes de "Entrou": a linha fica por baixo do rótulo (parecer Fase 7). */}
          {todayDay !== null ? (
            <ReferenceLine
              x={todayDay}
              stroke="var(--color-text-subtle)"
              strokeDasharray="2 3"
              label={{
                value: 'hoje',
                // Embaixo, à direita da linha: no alto ele batia no rótulo da estimativa (360).
                position: 'insideBottomRight',
                className: 'chart-label-halo fill-text-subtle text-axis',
              }}
            />
          ) : null}
          {incomeCents !== null && incomeCents > 0 ? (
            <ReferenceLine
              y={incomeCents}
              stroke={seriesColor.income}
              strokeWidth={1.5}
              label={{
                value: `Entrou ${formatMoneyCompact(incomeCents)}`,
                position: 'insideTopRight',
                className: 'chart-label-halo text-axis font-semibold',
                fill: seriesColor.income,
              }}
            />
          ) : null}
          <Tooltip
            content={Tip}
            cursor={{ stroke: 'var(--color-text-subtle)', strokeDasharray: '3 3' }}
          />
          {previous ? (
            <Line
              type="linear"
              dataKey="previous"
              stroke={PREVIOUS_MONTH_COLOR}
              strokeWidth={1.5}
              strokeDasharray="2 3"
              dot={false}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={animate}
            />
          ) : null}
          <Area
            type="linear"
            dataKey="cumulative"
            stroke={seriesColor.expense}
            strokeWidth={2}
            strokeDasharray={future ? '5 4' : undefined}
            fill={seriesColor.expense}
            fillOpacity={future ? 0.04 : 0.1}
            connectNulls={false}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.expense, stroke: 'var(--color-surface)' }}
            isAnimationActive={animate}
            label={SeriesEnd}
          />
          {hasEstimate ? (
            <Line
              type="linear"
              dataKey="estimate"
              stroke={seriesColor.expense}
              strokeWidth={2}
              strokeDasharray="5 4"
              connectNulls
              dot={false}
              activeDot={false}
              isAnimationActive={animate}
              label={EstimateEnd}
            />
          ) : null}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
