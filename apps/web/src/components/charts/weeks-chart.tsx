import type { MonthStatus } from '@repo/shared';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from 'recharts';
import { MoneyText } from '@/components/ui/money-text';
import { formatDayRange, formatMoneyCompact } from '@/lib/format';
import { useRef } from 'react';
import { niceTicks } from '@/lib/series';
import { gridProps, seriesColor, xAxisProps, yAxisProps } from './chart-theme';
import { ChartTooltipCard, type ChartTooltipRow } from './chart-tooltip';
import { moneyTick } from './money-tooltip';
import { useElementWidth } from './use-element-width';

/** Semana do mês como vem da API (`daily.weeks`). */
export interface WeekPoint {
  index: number;
  from: string;
  to: string;
  status: MonthStatus;
}

export interface WeekSeries {
  /** Chave no ponto (`incomeCents`, `expenseCents`, `userId`…). */
  key: string;
  label: string;
  /** `var(--color-*)`. */
  color: string;
}

/** Barra "cortada no topo" só quando a mais alta passa deste tanto da 2ª série mais alta. */
const CLIP_RATIO = 2.5;
/**
 * Margem de cima da área do gráfico: cabe o rótulo da barra cortada ("R$ 11 mil ↑") **acima** do
 * corte, sem encostar no rótulo do topo do eixo (parecer da Fase 4).
 */
const PLOT_TOP = 32;
/** Distância entre o rótulo da barra cortada e o corte. */
const CLIP_LABEL_GAP = 12;
/** Abaixo disto (px por semana), o eixo mostra só os dias ("1–7"), sem o mês. */
const COMPACT_WEEK_PX = 64;

/**
 * Rótulo do eixo X de uma semana: "1–7 nov"; embaixo, em itálico (sinal que não depende de cor),
 * "hoje" na semana de hoje e "a vir" nas que ainda não chegaram — curtos para caber num bloco de
 * 1/3 sem se sobrepor (parecer da Fase 4). A tabela e o leitor de tela dizem por extenso.
 */
function weekTick(weeks: readonly WeekPoint[], compact: boolean) {
  return function WeekTick(props: {
    x?: number | string;
    y?: number | string;
    payload?: { value?: unknown };
  }) {
    const week = weeks.find((w) => w.index === Number(props.payload?.value));
    if (!week) return <g />;
    const note = week.status === 'current' ? 'hoje' : week.status === 'future' ? 'a vir' : '';
    // Estreito (celular ou bloco pequeno): só os dias ("1–7"); o mês está no título e na tabela.
    const range = formatDayRange(week.from, week.to);
    const label = compact ? range.replace(/\s\S+$/, '') : range;
    return (
      <text
        x={Number(props.x)}
        y={Number(props.y)}
        dy="0.71em"
        textAnchor="middle"
        fill="var(--color-text-subtle)"
        className="fill-text-subtle text-axis"
      >
        <tspan x={Number(props.x)}>{label}</tspan>
        {note ? (
          <tspan x={Number(props.x)} dy="1.2em" className="italic">
            {note}
          </tspan>
        ) : null}
      </text>
    );
  };
}

/**
 * Semanas do mês em barras agrupadas (Fase 7): é o que a Evolução, o Fluxo de caixa e "Quem
 * pagou" mostram enquanto não há um mês anterior. Semana que ainda não chegou fica sem barra
 * (só o rótulo). Uma barra muito mais alta que as outras (o salário) é cortada no topo com o
 * valor escrito e uma seta, para não achatar o resto — o valor exato fica no tooltip e na tabela.
 */
export function WeeksChart({
  weeks,
  data,
  series,
}: {
  weeks: readonly WeekPoint[];
  /** Um ponto por semana: `index` + valores (centavos) por `series[].key`. */
  data: readonly ({ index: number } & Record<string, number>)[];
  series: readonly WeekSeries[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(boxRef, 640);
  const compact = width / Math.max(weeks.length, 1) < COMPACT_WEEK_PX;
  const future = new Set(weeks.filter((w) => w.status === 'future').map((w) => w.index));
  const rows = weeks.map((w) => {
    const point = data.find((d) => d.index === w.index);
    return {
      index: w.index,
      ...Object.fromEntries(
        series.map((s) => [s.key, future.has(w.index) ? null : (point?.[s.key] ?? 0)]),
      ),
    };
  });
  // Todas as barras: se só a mais alta passa muito da 2ª mais alta, o eixo vai até a 2ª e a
  // mais alta é cortada no topo (ex.: o salário). Entre pessoas/séries parecidas, nada corta.
  const peaks = data
    .flatMap((d) => series.map((s) => d[s.key] ?? 0))
    .filter((v) => v > 0)
    .sort((a, b) => b - a);
  const [highest = 0, second = 0] = peaks;
  const clip = second > 0 && highest > second * CLIP_RATIO;
  const axis = niceTicks(clip ? second * 1.25 : highest);
  const cap = axis.domain[1];

  function Tip({ active, payload, label }: TooltipContentProps<TooltipValueType, string | number>) {
    const week = weeks.find((w) => w.index === Number(label));
    if (!active || !week) return null;
    const rowsOut: ChartTooltipRow[] = series.map((s) => {
      const p = payload.find((x) => x.dataKey === s.key);
      return {
        key: s.key,
        label: s.label,
        color: s.color,
        value: <MoneyText cents={Number(p?.value ?? 0)} />,
      };
    });
    return <ChartTooltipCard title={formatDayRange(week.from, week.to)} rows={rowsOut} />;
  }

  const clippedLabel = (props: {
    x?: number | string;
    y?: number | string;
    width?: number | string;
    value?: unknown;
  }) => {
    const value = Number(props.value ?? 0);
    if (!clip || value <= cap) return null;
    return (
      <text
        x={Number(props.x) + Number(props.width) / 2}
        // A barra cortada encosta no topo da área do gráfico; o rótulo fica acima do corte.
        y={Math.max(Number(props.y), PLOT_TOP) - CLIP_LABEL_GAP}
        textAnchor="middle"
        className="fill-text text-axis font-semibold"
      >
        {formatMoneyCompact(value)} ↑
      </text>
    );
  };

  return (
    <div ref={boxRef} className="h-60 w-full" data-testid="weeks-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: PLOT_TOP, right: 8, bottom: 8, left: 0 }} barGap={2}>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="index"
            {...xAxisProps}
            tick={weekTick(weeks, compact)}
            interval={0}
            height={40}
          />
          <YAxis
            tickFormatter={moneyTick}
            ticks={axis.ticks}
            domain={axis.domain}
            allowDataOverflow={clip}
            {...yAxisProps}
          />
          <Tooltip content={Tip} cursor={{ fill: 'var(--color-interaction-hover)' }} />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              maxBarSize={20}
              isAnimationActive={false}
            >
              <LabelList dataKey={s.key} content={clippedLabel} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Entrou (+) e Saiu (−) por semana: as cores e nomes de sempre, com o sinal no nome. */
export const INCOME_EXPENSE_SERIES: readonly WeekSeries[] = [
  { key: 'incomeCents', label: 'Entrou (+)', color: seriesColor.income },
  { key: 'expenseCents', label: 'Saiu (−)', color: seriesColor.expense },
];
