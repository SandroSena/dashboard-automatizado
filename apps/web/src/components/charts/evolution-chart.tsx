import type { MonthStatus } from '@repo/shared';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from 'recharts';
import { MoneyText } from '@/components/ui/money-text';
import { formatMoneyCompact, formatMonthAxis } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { cn } from '@/lib/utils';
import { gridProps, seriesColor, useChartAnimation, xAxisProps, yAxisProps } from './chart-theme';
import { ChartTooltipCard, type ChartTooltipRow } from './chart-tooltip';
import { FUTURE_BAND_FILL, FUTURE_BAND_VARS, isFuture, monthAxisTick } from './future-months';
import { moneyTick } from './money-tooltip';

export interface EvolutionPoint {
  /** `YYYY-MM`. */
  month: string;
  incomeCents: number;
  expenseCents: number;
  /** Da API (Fase 6): meses futuros têm só o que já foi lançado. */
  monthStatus?: MonthStatus;
}

interface Row {
  month: string;
  future: boolean;
  /** Recebido para em hoje: mês futuro sem receita lançada não é zero (null = sem ponto). */
  income: number | null;
  /** Gasto até o mês atual (área). */
  expense: number | null;
  /** Gasto lançado nos meses futuros (tracejado), ligado ao último mês não futuro. */
  expenseFuture: number | null;
}

function toRows(data: readonly EvolutionPoint[]): Row[] {
  return data.map((d, i) => {
    const future = isFuture(d);
    const next = data[i + 1];
    const bridge = !future && next !== undefined && isFuture(next);
    return {
      month: d.month,
      future,
      income: future ? null : d.incomeCents,
      expense: future ? null : d.expenseCents,
      expenseFuture: future || bridge ? d.expenseCents : null,
    };
  });
}

function Tip({ active, payload, label }: TooltipContentProps<TooltipValueType, string | number>) {
  const row = payload[0]?.payload as Row | undefined;
  if (!active || !row) return null;
  const rows: ChartTooltipRow[] = row.future
    ? [
        {
          key: 'expenseFuture',
          label: 'Gasto lançado',
          color: seriesColor.expense,
          value: <MoneyText cents={row.expenseFuture ?? 0} />,
        },
      ]
    : [
        {
          key: 'income',
          label: 'Recebido',
          color: seriesColor.income,
          value: <MoneyText cents={row.income ?? 0} />,
        },
        {
          key: 'expense',
          label: 'Gasto',
          color: seriesColor.expense,
          value: <MoneyText cents={row.expense ?? 0} />,
        },
      ];
  return <ChartTooltipCard title={formatMonthAxis(String(label))} rows={rows} />;
}

function EndLabel({
  x,
  y,
  title,
  cents,
  color,
  hollow = false,
}: {
  x: number;
  y: number;
  title: string;
  cents: number;
  color: string;
  hollow?: boolean;
}) {
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        r={4}
        fill={hollow ? 'var(--color-surface)' : color}
        stroke={color}
        strokeWidth={hollow ? 2 : 0}
      />
      <text x={x + 10} y={y - 2} className="text-axis font-semibold" fill={color}>
        {title}
      </text>
      <text x={x + 10} y={y + 12} className="fill-text text-axis font-semibold">
        {formatMoneyCompact(cents)}
      </text>
    </g>
  );
}

/** Largura mínima da faixa (px) para o texto caber sem cruzar a linha "hoje". */
const BAND_LABEL_MIN_WIDTH = 220;

/**
 * "meses futuros: só o que já foi lançado" no topo da faixa. Em faixas estreitas (celular,
 * poucos meses futuros) o texto some do gráfico; a legenda "Tracejado: …" abaixo já diz o mesmo.
 */
function BandLabel(props: { viewBox?: unknown }) {
  const box = props.viewBox as { x?: number; y?: number; width?: number } | undefined;
  const { x = 0, y = 0, width = 0 } = box ?? {};
  if (width < BAND_LABEL_MIN_WIDTH) return <g />;
  return (
    <text
      x={x + width / 2}
      y={y + 14}
      textAnchor="middle"
      className="fill-text-subtle text-axis italic"
    >
      meses futuros: só o que já foi lançado
    </text>
  );
}

type LabelProps = { index?: number; x?: number | string; y?: number | string };

/**
 * Evolução mensal (dataviz: linha/área até 13 meses): "Recebido" em linha e "Gasto" em área,
 * rótulo direto no último ponto em vez de legenda. Valores em centavos vindos da API.
 *
 * Meses futuros (Fase 6, G1): faixa de fundo com "meses futuros: só o que já foi lançado",
 * linha "hoje" no mês atual, gasto lançado em linha tracejada com ponto vazado e Recebido
 * parando em hoje.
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
  const rows = toRows(data);
  const lastIndex = rows.length - 1;
  const hasFuture = rows.some((r) => r.future);
  const firstFuture = rows.findIndex((r) => r.future);
  // Faixa a partir da linha "hoje" (mês atual); se a janela já começa no futuro, do 1º mês.
  const bandStart = firstFuture > 0 ? rows[firstFuture - 1]?.month : rows[0]?.month;
  const current = data.find((d) => d.monthStatus === 'current')?.month;
  const lastPresent = hasFuture ? firstFuture - 1 : lastIndex;
  // Passos redondos (R$ 5 mil, R$ 10 mil…) a partir do maior valor exibido.
  const axis = niceTicks(Math.max(...data.flatMap((d) => [d.incomeCents, d.expenseCents]), 0));
  const label =
    (title: string, at: number, value: (r: Row) => number | null, color: string, hollow = false) =>
    (props: LabelProps) => {
      const row = rows[at];
      const cents = row ? value(row) : null;
      return props.index === at && cents !== null ? (
        <EndLabel
          x={Number(props.x)}
          y={Number(props.y)}
          title={title}
          cents={cents}
          color={color}
          hollow={hollow}
        />
      ) : null;
    };

  return (
    <div className={cn('h-64 w-full', FUTURE_BAND_VARS)} data-testid="evolution-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 88, bottom: 0, left: 0 }}>
          {hasFuture && bandStart ? (
            <ReferenceArea
              x1={bandStart}
              x2={rows[lastIndex]?.month}
              fill={FUTURE_BAND_FILL}
              fillOpacity={1}
              ifOverflow="extendDomain"
              label={BandLabel}
            />
          ) : null}
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="month"
            {...xAxisProps}
            tick={monthAxisTick(new Set(rows.filter((r) => r.future).map((r) => r.month)))}
            interval={tickEvery ? tickEvery - 1 : 'preserveStartEnd'}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            {...yAxisProps}
          />
          {hasFuture && current ? (
            <ReferenceLine
              x={current}
              stroke="var(--color-text-subtle)"
              strokeDasharray="2 3"
              label={{
                value: 'hoje',
                position: 'insideBottomRight',
                className: 'fill-text-subtle text-axis',
              }}
            />
          ) : null}
          <Tooltip
            content={Tip}
            cursor={{ stroke: 'var(--color-text-subtle)', strokeDasharray: '3 3' }}
          />
          <Area
            type="linear"
            dataKey="expense"
            stroke={seriesColor.expense}
            strokeWidth={2}
            fill={seriesColor.expense}
            fillOpacity={0.1}
            isAnimationActive={animate}
            connectNulls={false}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.expense, stroke: 'var(--color-surface)' }}
            label={
              hasFuture
                ? undefined
                : label('Gasto', lastIndex, (r) => r.expense, seriesColor.expense)
            }
          />
          {hasFuture ? (
            <Line
              type="linear"
              dataKey="expenseFuture"
              stroke={seriesColor.expense}
              strokeWidth={2}
              strokeDasharray="5 4"
              isAnimationActive={animate}
              connectNulls={false}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--color-surface)', stroke: seriesColor.expense }}
              label={label(
                'Gasto lançado',
                lastIndex,
                (r) => r.expenseFuture,
                seriesColor.expense,
                true,
              )}
            />
          ) : null}
          <Line
            type="linear"
            dataKey="income"
            stroke={seriesColor.income}
            strokeWidth={2}
            isAnimationActive={animate}
            connectNulls={false}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor.income, stroke: 'var(--color-surface)' }}
            label={label('Recebido', lastPresent, (r) => r.income, seriesColor.income)}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
