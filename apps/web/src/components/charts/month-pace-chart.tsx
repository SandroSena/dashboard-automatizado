import { useRef, useState, type PointerEvent } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { formatMoneyCompact } from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { cn } from '@/lib/utils';
import { seriesColor } from './chart-theme';
import { ChartTooltipCard, type ChartTooltipRow } from './chart-tooltip';
import { useElementWidth } from './use-element-width';

/** Cor da linha do mês anterior (comparação): neutra, nunca a de uma série. */
export const PREVIOUS_MONTH_COLOR = 'var(--color-text-subtle)';

export interface PacePoint {
  /** Dia do mês (1–31). */
  day: number;
  /** Despesas somadas do dia 1 até este dia (centavos, da API). */
  cumulativeCents: number;
  /** Gasto só deste dia (centavos, da API) — aparece no tooltip. */
  dayCents?: number;
}

export interface MonthPaceChartProps {
  /** Dias contados (no mês corrente, até hoje). */
  points: readonly PacePoint[];
  daysInMonth: number;
  /** Dia de hoje no mês corrente (marca "hoje"); `null` nos outros meses. */
  todayDay: number | null;
  /** Estimativa do fim do mês (da API); `null` = sem estimativa. */
  projectionCents: number | null;
  /** A estimativa passa do que entrou (rótulo extra, sem cor de alerta). */
  exceedsIncome?: boolean | null;
  /** O que entrou no mês (linha horizontal); `null` = sem a linha (casal). */
  incomeCents: number | null;
  /** Mesmo mês anterior somado dia a dia (pontilhado), para comparar o mesmo dia. */
  previous?: { label: string; points: readonly PacePoint[] } | null;
  /** Rótulo do total na margem ("Gasto", "Gasto do casal"). */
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

const HEIGHT = 256;
const MARGIN = { top: 22, bottom: 24, left: 58 } as const;
/** Coluna de rótulos à direita ("Entrou", "Estimativa"): mais estreita no celular. */
const LABEL_COLUMN = { wide: 104, narrow: 84 } as const;
/** Distância mínima (px) entre os dois rótulos da margem (duas linhas de texto). */
const LABEL_GAP = 32;

/** Meia largura aproximada do tooltip (px), para não sair do bloco nas bordas. */
const TIP_HALF = 84;

const dayTitle = (day: number, monthShort: string) =>
  `${String(day).padStart(2, '0')} ${monthShort}`;

interface MarginLabel {
  key: string;
  y: number;
  title: string;
  value: string;
  color: string;
  note?: string;
}

/**
 * Empilha os rótulos da margem direita sem colisão: ordena por altura e empurra para baixo o
 * que ficaria a menos de `LABEL_GAP` do anterior; se passar do fundo, sobe o grupo.
 */
export function placeMarginLabels<T extends { y: number }>(
  labels: readonly T[],
  min: number,
  max: number,
  gap = LABEL_GAP,
): T[] {
  const sorted = [...labels].sort((a, b) => a.y - b.y).map((l) => ({ ...l }));
  for (let i = 0; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (!cur) continue;
    cur.y = Math.max(cur.y, min, prev ? prev.y + gap : min);
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    const next = sorted[i + 1];
    const cur = sorted[i];
    if (!cur) continue;
    cur.y = Math.min(cur.y, next ? next.y - gap : max);
  }
  return sorted;
}

/**
 * Ritmo do mês (redesenho premium, Fase 2 — protótipo `drawPace`): o gasto somado dia a dia
 * (área), a estimativa do fim do mês tracejada com ponto vazado, a linha do que entrou e, com
 * histórico, o mês anterior pontilhado. Rótulos "Entrou" e "Estimativa"/"Gasto" na margem
 * direita, sem colisão; marca "hoje"; tooltip que segue o ponteiro sem atraso. SVG desenhado na
 * largura real (texto no tamanho do token). Os números vêm prontos da API; aqui só desenha.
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
  const boxRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(boxRef, 640);
  const [hover, setHover] = useState<number | null>(null);

  const N = daysInMonth;
  const last = points[points.length - 1];
  const lastDay = last?.day ?? 0;
  const hasEstimate = projectionCents !== null && last !== undefined && lastDay < N;
  const income = incomeCents !== null && incomeCents > 0 ? incomeCents : null;
  const values = [
    ...points.map((p) => p.cumulativeCents),
    ...(previous?.points ?? []).map((p) => p.cumulativeCents),
    hasEstimate ? projectionCents : 0,
    income ?? 0,
  ];
  const axis = niceTicks(Math.max(...values, 0));
  const top = axis.domain[1] || 1;

  const R = width < 420 ? LABEL_COLUMN.narrow : LABEL_COLUMN.wide;
  const plotW = Math.max(40, width - MARGIN.left - R);
  const plotBottom = HEIGHT - MARGIN.bottom;
  const x = (d: number) => MARGIN.left + (N > 1 ? ((d - 1) / (N - 1)) * plotW : 0);
  const y = (v: number) => MARGIN.top + (1 - v / top) * (plotBottom - MARGIN.top);

  const path = (ps: readonly PacePoint[]) =>
    ps
      .map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.cumulativeCents).toFixed(1)}`)
      .join(' ');
  const line = path(points);
  const area =
    last && points.length > 0
      ? `${line} L${x(lastDay).toFixed(1)} ${String(plotBottom)} L${x(points[0]?.day ?? 1).toFixed(1)} ${String(plotBottom)} Z`
      : '';
  const ticks = [1, 5, 10, 15, 20, 25, N].filter(
    (d, i, all) => d <= N && all.indexOf(d) === i && !(d !== N && d > N - 3),
  );

  const labels: MarginLabel[] = [];
  if (income !== null) {
    labels.push({
      key: 'income',
      y: y(income),
      title: 'Entrou',
      value: formatMoneyCompact(income),
      color: seriesColor.income,
    });
  }
  if (hasEstimate) {
    labels.push({
      key: 'estimate',
      y: y(projectionCents),
      title: 'Estimativa',
      value: formatMoneyCompact(projectionCents),
      color: seriesColor.expense,
      ...(exceedsIncome ? { note: 'passa do que entrou' } : {}),
    });
  } else if (last) {
    labels.push({
      key: 'spent',
      y: y(last.cumulativeCents),
      title: future ? 'Já lançado' : seriesLabel,
      value: formatMoneyCompact(last.cumulativeCents),
      color: seriesColor.expense,
    });
  }
  const placed = placeMarginLabels(labels, MARGIN.top + 8, plotBottom - 14);

  const hovered = hover !== null ? points.find((p) => p.day === hover) : undefined;
  const prevHovered = hover !== null ? previous?.points.find((p) => p.day === hover) : undefined;

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || lastDay === 0) return;
    const px = e.clientX - box.left;
    const d = Math.round(((px - MARGIN.left) / plotW) * (N - 1) + 1);
    setHover(Math.max(points[0]?.day ?? 1, Math.min(lastDay, d)));
  };

  const tipRows: ChartTooltipRow[] = [];
  if (hovered) {
    tipRows.push({
      key: 'cumulative',
      label: 'Somado até o dia',
      color: seriesColor.expense,
      value: <MoneyText cents={hovered.cumulativeCents} />,
    });
    if (hovered.dayCents !== undefined) {
      tipRows.push({
        key: 'day',
        label: 'Nesse dia',
        color: 'transparent',
        value: <MoneyText cents={hovered.dayCents} />,
      });
    }
    if (prevHovered && previous) {
      tipRows.push({
        key: 'previous',
        label: previous.label,
        color: PREVIOUS_MONTH_COLOR,
        value: <MoneyText cents={prevHovered.cumulativeCents} />,
      });
    }
  }

  return (
    <div
      ref={boxRef}
      className={cn('relative w-full', className)}
      data-testid="month-pace-chart"
      style={{ height: HEIGHT }}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true" className="block overflow-visible">
        {axis.ticks.map((v) => (
          <g key={v}>
            <line
              x1={MARGIN.left}
              x2={MARGIN.left + plotW}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--color-border)"
            />
            <text
              x={MARGIN.left - 10}
              y={y(v) + 4}
              textAnchor="end"
              className="fill-text-subtle text-axis tabular-nums"
            >
              {formatMoneyCompact(v)}
            </text>
          </g>
        ))}
        {ticks.map((d) => (
          <text
            key={d}
            x={x(d)}
            y={HEIGHT - 6}
            textAnchor="middle"
            className="fill-text-subtle text-axis tabular-nums"
          >
            {d}
          </text>
        ))}

        {previous && previous.points.length > 1 ? (
          <path
            data-series="previous"
            d={path(previous.points.filter((p) => p.day <= N))}
            fill="none"
            stroke={PREVIOUS_MONTH_COLOR}
            strokeWidth={1.5}
            strokeDasharray="1 4"
            strokeLinecap="round"
          />
        ) : null}
        {income !== null ? (
          <line
            data-series="income"
            x1={MARGIN.left}
            x2={MARGIN.left + plotW}
            y1={y(income)}
            y2={y(income)}
            stroke={seriesColor.income}
            strokeWidth={1.5}
          />
        ) : null}
        {area ? (
          <path d={area} fill={seriesColor.expense} fillOpacity={future ? 0.04 : 0.09} />
        ) : null}
        {points.length > 0 ? (
          <path
            data-series="cumulative"
            d={line}
            fill="none"
            stroke={seriesColor.expense}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeDasharray={future ? '5 4' : undefined}
          />
        ) : null}
        {hasEstimate ? (
          <g data-testid="pace-estimate">
            <line
              x1={x(lastDay)}
              x2={x(N)}
              y1={y(last.cumulativeCents)}
              y2={y(projectionCents)}
              stroke={seriesColor.expense}
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <circle
              cx={x(N)}
              cy={y(projectionCents)}
              r={3.5}
              fill="var(--color-bg)"
              stroke={seriesColor.expense}
              strokeWidth={1.5}
            />
          </g>
        ) : null}
        {todayDay !== null ? (
          <g data-testid="pace-today">
            <line
              x1={x(todayDay)}
              x2={x(todayDay)}
              y1={MARGIN.top}
              y2={plotBottom}
              stroke="var(--color-text)"
              strokeOpacity={0.5}
              strokeDasharray="2 3"
            />
            <text
              x={x(todayDay)}
              y={MARGIN.top - 6}
              textAnchor="middle"
              className="chart-label-halo fill-text text-axis font-semibold"
            >
              hoje
            </text>
          </g>
        ) : null}
        {last ? (
          <circle
            cx={x(lastDay)}
            cy={y(last.cumulativeCents)}
            r={4}
            fill={future ? 'var(--color-bg)' : seriesColor.expense}
            stroke={seriesColor.expense}
            strokeWidth={future ? 2 : 0}
          />
        ) : null}
        {last && hasEstimate ? (
          <text
            x={x(lastDay) - 8}
            y={y(last.cumulativeCents) - 10}
            textAnchor="end"
            className="chart-label-halo text-axis font-semibold tabular-nums"
            fill={seriesColor.expense}
          >
            {formatMoneyCompact(last.cumulativeCents)}
          </text>
        ) : null}

        {placed.map((l) => (
          <g key={l.key} data-label={l.key}>
            <text x={MARGIN.left + plotW + 12} y={l.y - 3} className="fill-text-subtle text-axis">
              {l.title}
            </text>
            <text
              x={MARGIN.left + plotW + 12}
              y={l.y + 12}
              className="text-axis font-semibold tabular-nums"
              fill={l.color}
            >
              {l.value}
            </text>
            {l.note ? (
              <text
                x={MARGIN.left + plotW + 12}
                y={l.y + 26}
                className="fill-text-subtle text-axis italic"
              >
                {l.note}
              </text>
            ) : null}
          </g>
        ))}

        {hovered ? (
          <g>
            <line
              x1={x(hovered.day)}
              x2={x(hovered.day)}
              y1={MARGIN.top}
              y2={plotBottom}
              stroke="var(--color-text)"
              strokeOpacity={0.35}
            />
            <circle
              cx={x(hovered.day)}
              cy={y(hovered.cumulativeCents)}
              r={4.5}
              fill="var(--color-bg)"
              stroke={seriesColor.expense}
              strokeWidth={2}
            />
          </g>
        ) : null}
        <rect
          x={MARGIN.left}
          y={MARGIN.top}
          width={plotW}
          height={plotBottom - MARGIN.top}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => {
            setHover(null);
          }}
        />
      </svg>
      {hovered ? (
        // Segue o ponteiro na hora (sem transição de posição); não captura o ponteiro.
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{
            // Perto das bordas o cartão encosta no lado de dentro (não sai do bloco).
            left: Math.min(Math.max(x(hovered.day), TIP_HALF), width - TIP_HALF),
            top: y(hovered.cumulativeCents) - 12,
          }}
        >
          <ChartTooltipCard
            title={dayTitle(hovered.day, monthShort)}
            rows={tipRows}
            className="whitespace-nowrap"
          />
        </div>
      ) : null}
    </div>
  );
}
