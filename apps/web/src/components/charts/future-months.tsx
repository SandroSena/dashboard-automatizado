import type { MonthStatus } from '@repo/shared';
import { Rectangle, type BarShapeProps } from 'recharts';
import { formatMonthAxis, formatMonthTitle } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Meses futuros nos gráficos (Fase 6, opção G1): faixa de fundo, linha "hoje", gasto tracejado
 * e barras hachuradas — tudo com as cores de série que já existem (nenhuma cor nova).
 */

/** Variável local da faixa: `surface-sunken` no claro, superfície elevada no escuro. */
export const FUTURE_BAND_VARS =
  '[--future-band:var(--color-surface-sunken)] dark:[--future-band:var(--color-surface-raised)]';
export const FUTURE_BAND_FILL = 'var(--future-band)';

export const isFuture = (p: { monthStatus?: MonthStatus | undefined }) =>
  p.monthStatus === 'future';

/** Hachura (listras a 45°) para barras de meses futuros: contorno + listras na cor da série. */
export function HatchPattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern
      id={id}
      patternUnits="userSpaceOnUse"
      width={6}
      height={6}
      patternTransform="rotate(45)"
    >
      <line x1={0} y1={0} x2={0} y2={6} stroke={color} strokeWidth={2} />
    </pattern>
  );
}

/**
 * Forma de barra que sai hachurada (contorno + listras) quando o ponto é de um mês futuro;
 * nos outros meses, preenchimento sólido na cor da série.
 */
export function hatchedBarShape(
  color: string,
  hatchId: string,
  /** Para onde a barra cresce (gasto no Fluxo cresce para baixo). */
  grow: 'up' | 'down' = 'up',
) {
  return function HatchedBar(props: BarShapeProps) {
    const payload = props.payload as { monthStatus?: MonthStatus } | undefined;
    const future = payload?.monthStatus === 'future';
    const { y } = props;
    const height = Math.abs(props.height);
    // Barra futura com valor: no mínimo 4px de altura para a hachura aparecer (a escala não
    // muda; tooltip e "ver tabela" dão o valor exato).
    const short = future && height > 0 && height < MIN_HATCH_HEIGHT;
    const geometry = short
      ? {
          height: MIN_HATCH_HEIGHT,
          y: grow === 'up' ? y + height - MIN_HATCH_HEIGHT : y,
        }
      : {};
    return (
      <Rectangle
        {...props}
        {...geometry}
        fill={future ? `url(#${hatchId})` : color}
        stroke={future ? color : 'none'}
        strokeWidth={future ? 1 : 0}
      />
    );
  };
}

/** Altura mínima (px) de uma barra hachurada com valor. */
export const MIN_HATCH_HEIGHT = 4;

/**
 * Rótulo do eixo X por mês: meses futuros em itálico — um sinal a mais, além da faixa e da
 * hachura, que não depende de cor.
 */
export function monthAxisTick(futureMonths: ReadonlySet<string>) {
  return function MonthTick(props: {
    x?: number | string;
    y?: number | string;
    payload?: { value?: unknown };
  }) {
    const raw = props.payload?.value;
    const value = typeof raw === 'string' ? raw : '';
    return (
      <text
        x={Number(props.x)}
        y={Number(props.y)}
        dy="0.71em"
        textAnchor="middle"
        data-future={futureMonths.has(value) || undefined}
        fill="var(--color-text-subtle)"
        className={cn('fill-text-subtle text-axis', futureMonths.has(value) && 'italic')}
      >
        {formatMonthAxis(value)}
      </text>
    );
  };
}

/** Id válido para `url(#…)` a partir do `useId` do React (que traz ":"). */
export const svgId = (reactId: string, suffix: string) =>
  `${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}-${suffix}`;

/** "(já lançado)" na tabela alternativa. */
export const monthCell = (p: { month: string; monthStatus?: MonthStatus | undefined }) =>
  isFuture(p) ? `${formatMonthAxis(p.month)} (já lançado)` : formatMonthAxis(p.month);

const monthName = (ym: string) => formatMonthTitle(ym).replace(/ de \d{4}$/, '');

/**
 * Frase do resumo acessível: "Novembro é o mês atual; dezembro a março mostram só o que já foi
 * lançado." Vazio quando a série não chega ao futuro.
 */
export function futureSummary(
  points: readonly { month: string; monthStatus?: MonthStatus | undefined }[],
): string {
  const future = points.filter(isFuture);
  const first = future[0];
  const last = future[future.length - 1];
  if (!first || !last) return '';
  const current = points.find((p) => p.monthStatus === 'current');
  const range =
    first === last
      ? monthName(first.month)
      : `${monthName(first.month)} a ${monthName(last.month)}`;
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
  return `${current ? `${cap(monthName(current.month))} é o mês atual; ` : ''}${
    current ? range : cap(range)
  } ${first === last ? 'mostra' : 'mostram'} só o que já foi lançado.`;
}
