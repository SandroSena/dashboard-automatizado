import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';
import {
  formatChangeAsTimes,
  formatMoney,
  formatMonthAxis,
  formatMonthName,
  formatPercent,
  formatPoints,
  type Cents,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { MoneyFigure } from './money-figure';
import { MoneyText } from './money-text';
import { SkeletonKpi } from './skeleton';

export type KpiValue =
  | { kind: 'money'; cents: Cents }
  /** Razão (0.286 → "28,6%"); `null` vira "—" (ex.: sem receitas). */
  | { kind: 'percent'; ratio: number | null }
  | { kind: 'text'; text: string }
  /** Sem valor (ex.: mês futuro): "—" na tela, "sem valor" no leitor de tela. */
  | { kind: 'empty' };

export interface KpiDelta {
  /**
   * Variação vinda da API: razão (−0.194) para `percent`, pontos (−5.5) para `points`,
   * centavos (−86000) para `money`.
   */
  value: number;
  unit: 'percent' | 'points' | 'money';
  /** Rótulo da comparação: "vs out/26". */
  comparison: string;
  /**
   * Mês comparado (`YYYY-MM`). Com ele, variação `percent` de +100% para cima vira
   * "3,5 vezes o valor de out/26" (leitor de tela: "3,5 vezes o valor de outubro") — o mesmo
   * `formatChangeAsTimes` dos Destaques.
   */
  month?: string;
}

export interface KpiStatProps extends Omit<ComponentProps<'dl'>, 'children'> {
  /** Sobretítulo: "Saldo do mês" (renderizado em caixa alta). */
  label: string;
  value?: KpiValue;
  delta?: KpiDelta;
  /** Define a cor da variação: em gasto, subir é ruim (`down`). */
  goodWhen?: 'up' | 'down';
  /** Série curta opcional para a sparkline (valores na mesma unidade). */
  sparkline?: readonly number[];
  /**
   * `stat` (padrão — faixa de KPIs, Fase 2 premium): `text-stat` com centavos menores;
   * `lg`: o número grande de antes (`text-kpi`); `sm`: `text-kpi-sm`.
   */
  size?: 'stat' | 'lg' | 'sm';
  loading?: boolean;
  /** Linha de apoio abaixo do valor (ex.: "metade de cada um: R$ 2.118,40"). */
  hint?: ReactNode;
}

function renderValue(value: KpiValue, figure: boolean): ReactNode {
  switch (value.kind) {
    case 'money':
      // Faixa de KPIs (Fase 2 premium): centavos menores; o leitor de tela ouve o valor inteiro.
      return figure ? <MoneyFigure cents={value.cents} /> : <MoneyText cents={value.cents} />;
    case 'percent': {
      const text = formatPercent(value.ratio);
      if (!figure || !text.endsWith('%')) return <span className="tabular-nums">{text}</span>;
      return (
        <span className="tabular-nums">
          {text.slice(0, -1)}
          <span className="text-[0.55em] font-medium text-text-subtle">%</span>
        </span>
      );
    }
    case 'text':
      return value.text;
    case 'empty':
      return (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">sem valor</span>
        </>
      );
  }
}

/** Arredonda como o formatador, para que "0,0%" seja tratado como estável. */
export function deltaDirection(delta: KpiDelta): -1 | 0 | 1 {
  if (delta.unit === 'money') return delta.value > 0 ? 1 : delta.value < 0 ? -1 : 0;
  const scaled = delta.unit === 'percent' ? delta.value * 100 : delta.value;
  const r = Math.round(scaled * 10) / 10;
  return r > 0 ? 1 : r < 0 ? -1 : 0;
}

export interface DeltaTextProps {
  delta: KpiDelta;
  /** Define a cor da variação: em gasto, subir é ruim (`down`). */
  goodWhen?: 'up' | 'down';
  /**
   * Frase para o leitor de tela no lugar de "−4,8% vs out/26" (ex.: "4,8% a menos que a média
   * de outubro, R$ 275,81 por dia"). O "(favorável)/(desfavorável)" é acrescentado aqui.
   */
  srText?: string;
  /**
   * Texto visível no lugar do percentual (ex.: "9,6 vezes" quando a variação passa de +100%);
   * a direção, a seta e a cor continuam vindo de `delta.value`.
   */
  label?: string;
}

/**
 * Variação vs mês anterior (seta + sinal + cor semântica + sentido para o leitor de tela) — a
 * mesma dos KPIs, reutilizável em outras linhas (ex.: "Média por dia" dos Destaques).
 */
export function DeltaText({ delta, goodWhen = 'up', srText, label }: DeltaTextProps) {
  const dir = deltaDirection(delta);
  const good = dir === 0 ? null : (dir === 1) === (goodWhen === 'up');
  const Icon = dir === 1 ? ArrowUpRight : dir === -1 ? ArrowDownRight : ArrowRight;
  const text =
    label ??
    (delta.unit === 'percent'
      ? formatPercent(delta.value, { signed: true })
      : delta.unit === 'money'
        ? formatMoney(delta.value, { sign: 'always' })
        : formatPoints(delta.value));
  const verdict = good === null ? '' : good ? '(favorável)' : '(desfavorável)';
  return (
    <span className="inline-flex items-baseline gap-1.5 text-body-sm">
      <span
        data-tone={good === null ? 'neutral' : good ? 'positive' : 'negative'}
        aria-hidden={srText ? 'true' : undefined}
        className={cn(
          'inline-flex items-center gap-0.5 font-semibold tabular-nums',
          good === null ? 'text-text-subtle' : good ? 'text-positive' : 'text-negative',
        )}
      >
        <Icon aria-hidden="true" className="size-3.5 self-center" />
        {text}
      </span>
      <span className="text-text-subtle" aria-hidden={srText ? 'true' : undefined}>
        {delta.comparison}
      </span>
      {srText ? (
        <span className="sr-only">{verdict ? `${srText} ${verdict}` : srText}</span>
      ) : verdict ? (
        <span className="sr-only">{verdict}</span>
      ) : null}
    </span>
  );
}

/** Variação do KPI: percentual, ou "N vezes o valor de out/26" de +100% para cima. */
function KpiDeltaText({ delta, goodWhen }: { delta: KpiDelta; goodWhen: 'up' | 'down' }) {
  const times = delta.unit === 'percent' && delta.month ? formatChangeAsTimes(delta.value) : null;
  if (!times || !delta.month) return <DeltaText delta={delta} goodWhen={goodWhen} />;
  return (
    <DeltaText
      delta={{ ...delta, comparison: `o valor de ${formatMonthAxis(delta.month)}` }}
      goodWhen={goodWhen}
      label={times}
      srText={`${times} o valor de ${formatMonthName(delta.month)}`}
    />
  );
}

function Sparkline({ points }: { points: readonly number[] }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * 100;
      const y = 28 - ((p - min) / span) * 24;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className="mt-2 h-8 w-full max-w-40 overflow-visible"
    >
      <path
        d={d}
        fill="none"
        className="stroke-text-subtle"
        style={{ strokeWidth: 'calc(var(--size-hairline-width) * 1.5)' }}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Número-manchete com sobretítulo e variação (seta + sinal + cor semântica). */
export function KpiStat({
  label,
  value,
  delta,
  goodWhen = 'up',
  sparkline,
  size = 'stat',
  loading = false,
  hint,
  className,
  ...props
}: KpiStatProps) {
  const labelId = useId();
  if (loading || value === undefined) {
    return <SkeletonKpi label={`Carregando ${label}`} className={cn('py-1', className)} />;
  }
  return (
    <dl className={cn('flex min-w-0 flex-col gap-1', className)} {...props}>
      <dt id={labelId} className="text-overline text-text-subtle uppercase">
        {label}
      </dt>
      <dd
        className={cn(
          'font-sans text-text tabular-nums opsz-kpi',
          size === 'stat' ? 'mt-1.5 mb-1 text-stat' : size === 'lg' ? 'text-kpi' : 'text-kpi-sm',
        )}
      >
        {renderValue(value, size === 'stat')}
      </dd>
      {delta ? (
        <dd>
          <KpiDeltaText delta={delta} goodWhen={goodWhen} />
        </dd>
      ) : null}
      {hint ? <dd className="text-body-sm text-text-subtle">{hint}</dd> : null}
      {sparkline ? (
        <dd>
          <Sparkline points={sparkline} />
        </dd>
      ) : null}
    </dl>
  );
}

/**
 * Faixa de KPIs (redesenho premium, Fase 2): régua de 2px em cima, fio embaixo e fios
 * verticais entre os itens — sem fundo, nos dois temas. Celular e tablet: 2 colunas (fio
 * horizontal a partir da 2ª linha); desktop: 4 em linha (ou o que `className` pedir).
 */
export function KpiStrip({ className, children, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 rule-t hairline-b desktop:grid-cols-4',
        '*:min-w-0 *:border-border *:py-3.5 *:pl-3.5 desktop:*:px-5 desktop:*:pt-4 desktop:*:pb-4.5',
        // 2 colunas (só abaixo do desktop): fio vertical à esquerda dos pares e fio em cima da 2ª
        // linha em diante. Limitado com `max-desktop` para não disputar com o padding do desktop.
        'max-desktop:[&>*:nth-child(odd)]:pl-0 [&>*:nth-child(even)]:border-l',
        'max-desktop:[&>*:nth-child(n+3)]:border-t',
        // Desktop: uma linha só, fio entre todos.
        'desktop:[&>*:first-child]:pl-0 desktop:[&>*:nth-child(n+2)]:border-l',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
