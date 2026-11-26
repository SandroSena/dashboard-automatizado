import type { MonthStatus } from '@repo/shared';
import { useId } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
  type TooltipContentProps,
  type TooltipValueType,
} from 'recharts';
import { MoneyText } from '@/components/ui/money-text';
import { formatMonthAxis } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { cn } from '@/lib/utils';
import { gridProps, seriesColor, xAxisProps, yAxisProps } from './chart-theme';
import { ChartTooltipCard, type ChartTooltipRow } from './chart-tooltip';
import { HatchPattern, isFuture, monthAxisTick, MIN_HATCH_HEIGHT, svgId } from './future-months';
import { moneyTick } from './money-tooltip';

export interface EvolutionPoint {
  /** `YYYY-MM`. */
  month: string;
  incomeCents: number;
  expenseCents: number;
  /** Da API (Fase 6): meses futuros têm só o que já foi lançado. */
  monthStatus?: MonthStatus;
}

/**
 * Tom do mês em andamento: 72% da cor da série sobre o fundo — mais leve que os meses fechados e
 * ainda ≥ 3:1 contra o `bg` nos dois temas (claro 3,38/3,63; escuro 5,31/4,38 — recebido/gasto;
 * a 55% o claro ficava em 2,4/2,6, abaixo do WCAG 1.4.11).
 */
const CURRENT_MONTH_OPACITY = 0.72;

interface Row {
  month: string;
  status: MonthStatus | undefined;
  /** Recebido para em hoje: mês futuro sem receita lançada não é zero (null = sem barra). */
  income: number | null;
  expense: number;
}

/** Barra de gasto: sólida (mês fechado), mais leve + estimativa tracejada (mês em andamento) ou
 *  hachurada (mês futuro, só o já lançado). */
function expenseShape(hatchId: string, estimateCents: number | null) {
  return function ExpenseBar(props: BarShapeProps) {
    const row = props.payload as Row | undefined;
    const { x, y, width } = props;
    const height = Math.abs(props.height);
    if (row?.status === 'future') {
      const short = height > 0 && height < MIN_HATCH_HEIGHT;
      return (
        <Rectangle
          {...props}
          {...(short ? { height: MIN_HATCH_HEIGHT, y: y + height - MIN_HATCH_HEIGHT } : {})}
          fill={`url(#${hatchId})`}
          stroke={seriesColor.expense}
          strokeWidth={1}
        />
      );
    }
    if (row?.status === 'current') {
      // A estimativa (da API) é desenhada na mesma escala: altura proporcional ao gasto.
      const perCent = row.expense > 0 ? height / row.expense : 0;
      const extra =
        estimateCents !== null && estimateCents > row.expense
          ? (estimateCents - row.expense) * perCent
          : 0;
      return (
        <g data-current-month="">
          <Rectangle {...props} fill={seriesColor.expense} fillOpacity={CURRENT_MONTH_OPACITY} />
          {extra > 0 ? (
            <rect
              data-testid="evolution-estimate"
              x={x + 0.5}
              y={y - extra}
              width={Math.max(0, width - 1)}
              height={extra}
              fill="none"
              stroke={seriesColor.expense}
              strokeDasharray="3 3"
            />
          ) : null}
        </g>
      );
    }
    return <Rectangle {...props} fill={seriesColor.expense} />;
  };
}

/** Recebido: sólido; no mês em andamento, mais leve (ainda pode entrar mais). */
function IncomeBar(props: BarShapeProps) {
  const row = props.payload as Row | undefined;
  return (
    <Rectangle
      {...props}
      fill={seriesColor.income}
      fillOpacity={row?.status === 'current' ? CURRENT_MONTH_OPACITY : 1}
    />
  );
}

/**
 * Evolução mensal (redesenho premium, Fase 2 — protótipo `drawEvo`): barras agrupadas por mês,
 * Recebido × Gasto. O mês em andamento vem num tom mais leve, com a estimativa do fim do mês
 * (da API) tracejada em cima do gasto; meses futuros (Fase 6, G1) só com o gasto já lançado,
 * hachurado, e o rótulo do eixo em itálico. Valores em centavos vindos da API; só desenha.
 */
export function EvolutionChart({
  data,
  tickEvery,
  estimateCents = null,
}: {
  data: readonly EvolutionPoint[];
  /** Mostra 1 mês a cada N no eixo (bloco Pequeno); padrão: todos que couberem. */
  tickEvery?: number;
  /** Estimativa do fim do mês em andamento (`daily.projection`); `null` sem estimativa. */
  estimateCents?: number | null;
}) {
  const id = useId();
  const hatchId = svgId(id, 'hachura-gasto');
  const rows: Row[] = data.map((d) => ({
    month: d.month,
    status: d.monthStatus,
    income: isFuture(d) ? null : d.incomeCents,
    expense: d.expenseCents,
  }));
  const axis = niceTicks(
    Math.max(...data.flatMap((d) => [d.incomeCents, d.expenseCents]), estimateCents ?? 0, 0),
  );
  const current = rows.find((r) => r.status === 'current');

  function Tip({ active, payload, label }: TooltipContentProps<TooltipValueType, string | number>) {
    const row = payload[0]?.payload as Row | undefined;
    if (!active || !row) return null;
    const out: ChartTooltipRow[] = [];
    if (row.income !== null) {
      out.push({
        key: 'income',
        label: 'Recebido',
        color: seriesColor.income,
        value: <MoneyText cents={row.income} />,
      });
    }
    out.push({
      key: 'expense',
      label: row.status === 'future' ? 'Gasto lançado' : 'Gasto',
      color: seriesColor.expense,
      value: <MoneyText cents={row.expense} />,
    });
    if (row.status === 'current' && estimateCents !== null) {
      out.push({
        key: 'estimate',
        label: 'Estimativa',
        color: 'transparent',
        value: <MoneyText cents={estimateCents} />,
      });
    }
    return (
      <ChartTooltipCard
        title={`${formatMonthAxis(String(label))}${row.status === 'current' ? ' · em andamento' : ''}`}
        rows={out}
      />
    );
  }

  return (
    <div className={cn('h-60 w-full')} data-testid="evolution-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          barGap={2}
          barCategoryGap="28%"
          margin={{ top: 12, right: 4, bottom: 0, left: 0 }}
        >
          <defs>
            <HatchPattern id={hatchId} color={seriesColor.expense} />
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="month"
            {...xAxisProps}
            tick={monthAxisTick(
              new Set(rows.filter((r) => r.status === 'future').map((r) => r.month)),
            )}
            interval={tickEvery ? tickEvery - 1 : 'preserveStartEnd'}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            {...yAxisProps}
            width={64}
          />
          <Tooltip content={Tip} cursor={{ fill: 'var(--color-interaction-hover)' }} />
          <Bar
            dataKey="income"
            fill={seriesColor.income}
            maxBarSize={44}
            isAnimationActive={false}
            shape={IncomeBar}
          />
          <Bar
            dataKey="expense"
            fill={seriesColor.expense}
            maxBarSize={44}
            isAnimationActive={false}
            shape={expenseShape(hatchId, current ? estimateCents : null)}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
