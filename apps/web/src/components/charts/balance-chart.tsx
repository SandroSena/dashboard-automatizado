import { useId, useRef, useState, type PointerEvent } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import {
  formatDateNumeric,
  formatDateShort,
  formatMoneyCompact,
  parseCivilDate,
} from '@/lib/format';
import { niceTicks } from '@/lib/series';
import { cn } from '@/lib/utils';
import { seriesColor } from './chart-theme';
import { ChartTooltipCard } from './chart-tooltip';
import { useElementWidth } from './use-element-width';

export interface BalanceChartPoint {
  /** Dia civil (ISO). */
  date: string;
  /** Saldo no fim do dia (centavos, da API). */
  balanceCents: number;
  /** `real` = já aconteceu (até hoje); `projected` = ainda vai acontecer. */
  kind: 'real' | 'projected';
}

export interface BalanceChartProps {
  /** Série do mês, um ponto por dia, em ordem (da API). */
  points: readonly BalanceChartPoint[];
  /** Hoje (marca "hoje"). */
  today: string;
  /** Menor saldo do mês (da API). */
  lowest: { date: string; balanceCents: number };
  /** Volta ao positivo (da API); `null` = não volta no mês (ou nunca ficou negativo). */
  recoversOn: string | null;
  className?: string;
}

const HEIGHT = 248;
const MARGIN = { top: 26, right: 12, bottom: 24, left: 64 } as const;
/** Abaixo disto os rótulos dentro do gráfico não cabem: a frase do rodapé dá os valores. */
const LABELS_MIN_WIDTH = 480;
/** Meia largura aproximada do tooltip (px), para não sair do bloco nas bordas. */
const TIP_HALF = 88;
/** Faixa mínima do eixo (R$ 100), para um mês todo em zero não virar uma reta sem escala. */
const MIN_SPAN = 10_000;

/**
 * Eixo do saldo **só para exibição**: sempre inclui o zero, de um múltiplo "redondo" abaixo do
 * menor valor até um acima do maior (R$ 2 mil, R$ 5 mil…).
 */
export function balanceAxis(values: readonly number[]): {
  ticks: number[];
  min: number;
  max: number;
} {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = Math.max(hi - lo, MIN_SPAN);
  const step = niceTicks(span, { count: 4 }).ticks[1] ?? span;
  let min = Math.floor(lo / step) * step || 0;
  // Mínimo negativo colado no piso do eixo: mais um passo abaixo, para o rótulo "Mais baixo"
  // caber embaixo do ponto (acima dele, cruzaria a própria linha).
  if (lo < 0 && lo - min < step * 0.25) min -= step;
  let max = Math.ceil(hi / step) * step || 0;
  if (max === min) max = min + step;
  const ticks: number[] = [];
  for (let v = min; v <= max; v += step) ticks.push(v || 0);
  return { ticks, min, max };
}

const DAY_TICKS = new Set([1, 5, 10, 15, 20, 25]);

/**
 * Saldo dia a dia do mês (Status financeiro, opção G1): linha cheia até hoje e tracejada depois
 * (o que ainda vai acontecer), linha do zero marcada, área clara acima (positivo) e abaixo
 * (negativo) do zero, linha "hoje" e marcadores "mais baixo do mês" e "volta ao positivo" — com
 * rótulo escrito (nunca só cor). No celular os rótulos internos somem (a frase do rodapé diz os
 * valores). SVG na largura real, como o Ritmo do mês. Os números vêm prontos da API.
 */
export function BalanceChart({ points, today, lowest, recoversOn, className }: BalanceChartProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(boxRef, 640);
  const [hover, setHover] = useState<number | null>(null);
  const clipBase = useId().replace(/[^a-zA-Z0-9]/g, '');

  const n = points.length;
  const axis = balanceAxis(points.map((p) => p.balanceCents));
  const plotW = Math.max(40, width - MARGIN.left - MARGIN.right);
  const plotBottom = HEIGHT - MARGIN.bottom;
  const x = (i: number) => MARGIN.left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const y = (v: number) =>
    MARGIN.top + (1 - (v - axis.min) / (axis.max - axis.min)) * (plotBottom - MARGIN.top);
  const zeroY = y(0);
  const showLabels = width >= LABELS_MIN_WIDTH;

  const indexOf = (date: string) => points.findIndex((p) => p.date === date);
  const lastReal = points.reduce((acc, p, i) => (p.kind === 'real' ? i : acc), -1);
  const seg = (from: number, to: number) =>
    points
      .slice(from, to + 1)
      .map((p, k) => `${k ? 'L' : 'M'}${x(from + k).toFixed(1)} ${y(p.balanceCents).toFixed(1)}`)
      .join(' ');
  const realPath = lastReal >= 0 ? seg(0, lastReal) : '';
  // O tracejado começa no último ponto real (a linha não fica com um buraco em "hoje").
  const projectedFrom = Math.max(lastReal, 0);
  const projectedPath = lastReal < n - 1 ? seg(projectedFrom, n - 1) : '';
  const fullPath = n > 0 ? seg(0, n - 1) : '';
  const area =
    n > 0
      ? `${fullPath} L${x(n - 1).toFixed(1)} ${zeroY.toFixed(1)} L${x(0).toFixed(1)} ${zeroY.toFixed(1)} Z`
      : '';

  const todayIndex = indexOf(today);
  const lowestIndex = indexOf(lowest.date);
  const recoverIndex = recoversOn ? indexOf(recoversOn) : -1;
  const lowestColor = lowest.balanceCents < 0 ? seriesColor.expense : seriesColor.balance;

  const ticks = points
    .map((p, i) => ({ i, day: parseCivilDate(p.date).day }))
    .filter(({ i, day }) => (DAY_TICKS.has(day) && i < n - 3) || i === n - 1 || i === 0)
    .filter((t, k, all) => k === 0 || t.i - (all[k - 1]?.i ?? 0) >= 3);

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    const px = e.clientX - box.left;
    const i = Math.round(((px - MARGIN.left) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const hovered = hover !== null ? points[hover] : undefined;

  /**
   * Rótulo de marcador: para dentro do gráfico (lado oposto à borda mais próxima). `prefer`:
   * acima (volta ao positivo, que fica sobre o zero) ou abaixo (mais baixo), se couber.
   */
  const markerLabel = (i: number, v: number, prefer: 'above' | 'below') => {
    const left = i > (n - 1) / 2;
    const roomAbove = y(v) - MARGIN.top > 16;
    const roomBelow = plotBottom - y(v) > 20;
    const below = prefer === 'below' ? roomBelow || !roomAbove : !roomAbove && roomBelow;
    return {
      x: x(i) + (left ? -10 : 10),
      y: y(v) + (below ? 18 : -10),
      anchor: left ? ('end' as const) : ('start' as const),
    };
  };
  const lowLabel = lowestIndex >= 0 ? markerLabel(lowestIndex, lowest.balanceCents, 'below') : null;
  const recoverPoint = recoverIndex >= 0 ? points[recoverIndex] : undefined;
  const recoverLabel = recoverPoint
    ? markerLabel(recoverIndex, recoverPoint.balanceCents, 'above')
    : null;

  return (
    <div
      ref={boxRef}
      // Toque longo não seleciona os rótulos do eixo (é controle, não texto para copiar).
      className={cn('relative w-full select-none', className)}
      data-testid="balance-chart"
      style={{ height: HEIGHT }}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true" className="block overflow-visible">
        <defs>
          <clipPath id={`${clipBase}-above`}>
            <rect x={0} y={0} width={width} height={Math.max(0, zeroY)} />
          </clipPath>
          <clipPath id={`${clipBase}-below`}>
            <rect x={0} y={zeroY} width={width} height={Math.max(0, HEIGHT - zeroY)} />
          </clipPath>
        </defs>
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
        {ticks.map((t) => (
          <text
            key={t.i}
            x={x(t.i)}
            y={HEIGHT - 6}
            textAnchor="middle"
            className="fill-text-subtle text-axis tabular-nums"
          >
            {t.day}
          </text>
        ))}

        {area ? (
          <>
            <path
              d={area}
              fill={seriesColor.income}
              fillOpacity={0.1}
              clipPath={`url(#${clipBase}-above)`}
            />
            <path
              d={area}
              fill={seriesColor.expense}
              fillOpacity={0.1}
              clipPath={`url(#${clipBase}-below)`}
            />
          </>
        ) : null}
        {/* Linha do zero: mais forte que a grade. */}
        <line
          data-series="zero"
          x1={MARGIN.left}
          x2={MARGIN.left + plotW}
          y1={zeroY}
          y2={zeroY}
          stroke="var(--color-text-subtle)"
          strokeWidth={1.5}
        />
        {todayIndex >= 0 ? (
          <g data-testid="balance-today">
            <line
              x1={x(todayIndex)}
              x2={x(todayIndex)}
              y1={MARGIN.top}
              y2={plotBottom}
              stroke="var(--color-text)"
              strokeOpacity={0.5}
              strokeDasharray="2 3"
            />
            <text
              x={x(todayIndex)}
              y={MARGIN.top - 8}
              textAnchor="middle"
              className="chart-label-halo fill-text text-axis font-semibold"
            >
              hoje
            </text>
          </g>
        ) : null}
        {realPath ? (
          <path
            data-series="real"
            d={realPath}
            fill="none"
            stroke={seriesColor.balance}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ) : null}
        {/* Um dia só (primeiro lançamento hoje, no último dia do mês): não há linha a
            desenhar — o ponto aparece cheio. */}
        {n === 1 && points[0] ? (
          <circle
            data-series="single"
            cx={x(0)}
            cy={y(points[0].balanceCents)}
            r={3}
            fill={seriesColor.balance}
          />
        ) : null}
        {projectedPath ? (
          <path
            data-series="projected"
            d={projectedPath}
            fill="none"
            stroke={seriesColor.balance}
            strokeWidth={1.75}
            strokeLinejoin="round"
            strokeDasharray="5 4"
          />
        ) : null}

        {recoverPoint && recoverLabel ? (
          <g data-testid="balance-recovers">
            <circle
              cx={x(recoverIndex)}
              cy={y(recoverPoint.balanceCents)}
              r={4.5}
              fill="var(--color-bg)"
              stroke={seriesColor.income}
              strokeWidth={2}
            />
            {showLabels ? (
              <text
                x={recoverLabel.x}
                y={recoverLabel.y}
                textAnchor={recoverLabel.anchor}
                className="chart-label-halo fill-text text-axis font-semibold"
              >
                Volta ao positivo: {formatDateNumeric(recoverPoint.date)}
              </text>
            ) : null}
          </g>
        ) : null}
        {lowestIndex >= 0 && lowLabel ? (
          <g data-testid="balance-lowest">
            <circle
              cx={x(lowestIndex)}
              cy={y(lowest.balanceCents)}
              r={4.5}
              fill="var(--color-bg)"
              stroke={lowestColor}
              strokeWidth={2}
            />
            {showLabels ? (
              <text
                x={lowLabel.x}
                y={lowLabel.y}
                textAnchor={lowLabel.anchor}
                className="chart-label-halo text-axis font-semibold tabular-nums"
                fill={lowestColor}
              >
                Mais baixo: {formatMoneyCompact(lowest.balanceCents)} ·{' '}
                {formatDateNumeric(lowest.date)}
              </text>
            ) : null}
          </g>
        ) : null}

        {hovered && hover !== null ? (
          <g>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={MARGIN.top}
              y2={plotBottom}
              stroke="var(--color-text)"
              strokeOpacity={0.35}
            />
            <circle
              cx={x(hover)}
              cy={y(hovered.balanceCents)}
              r={4.5}
              fill="var(--color-bg)"
              stroke={seriesColor.balance}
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
          // No toque, arrastar na horizontal percorre os dias; na vertical a página rola.
          style={{ touchAction: 'pan-y' }}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => {
            setHover(null);
          }}
          onPointerCancel={() => {
            setHover(null);
          }}
        />
      </svg>
      {hovered && hover !== null ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{
            left: Math.min(Math.max(x(hover), TIP_HALF), width - TIP_HALF),
            top: y(hovered.balanceCents) - 12,
          }}
        >
          <ChartTooltipCard
            title={formatDateShort(hovered.date)}
            rows={[
              {
                key: 'balance',
                label:
                  hovered.kind === 'real' ? 'Saldo (aconteceu)' : 'Saldo (ainda vai acontecer)',
                color: seriesColor.balance,
                value: <MoneyText cents={hovered.balanceCents} />,
              },
            ]}
            className="whitespace-nowrap"
          />
        </div>
      ) : null}
    </div>
  );
}
