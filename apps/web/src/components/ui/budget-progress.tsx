import { useId, type ComponentProps } from 'react';
import { formatMoney, formatPercent, type Cents } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MoneyText } from './money-text';

export type BudgetStatus = 'ok' | 'warning' | 'over';

/** Faixas visuais da spec (dataviz §8): < 80% destaque · 80–100% atenção · > 100% estourado. */
export function budgetStatus(ratio: number): BudgetStatus {
  if (ratio > 1) return 'over';
  if (ratio >= 0.8) return 'warning';
  return 'ok';
}

const fillClass: Record<BudgetStatus, string> = {
  ok: 'bg-accent',
  warning: 'bg-warning',
  over: 'bg-negative',
};

export interface BudgetProgressProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** Nome da categoria. */
  label: string;
  /** Gasto no período (centavos, positivo). */
  spentCents: Cents;
  /** Orçamento (centavos). */
  budgetCents: Cents;
  /** Gasto ÷ orçamento, calculado pela API (1.303 = 130,3%). */
  ratio: number;
  /** Orçamento − gasto, calculado pela API; negativo quando passou do orçamento. */
  remainingCents: Cents;
  /** Faixa calculada pela API (`budget-vs-actual`); sem ela, deriva da razão. */
  status?: BudgetStatus;
}

function abs(c: Cents): Cents {
  return typeof c === 'bigint' ? (c < 0n ? -c : c) : Math.abs(c);
}

function isNegative(c: Cents): boolean {
  return typeof c === 'bigint' ? c < 0n : c < 0;
}

/** Orçamento x realizado. Só exibe — razão e saldo chegam prontos da API. */
export function BudgetProgress({
  label,
  spentCents,
  budgetCents,
  ratio,
  remainingCents,
  status: statusProp,
  className,
  ...props
}: BudgetProgressProps) {
  const labelId = useId();
  const status = statusProp ?? budgetStatus(ratio);
  const pct = formatPercent(ratio);
  const over = status === 'over' || isNegative(remainingCents);
  const restText = over
    ? `${formatMoney(abs(remainingCents))} acima do orçamento`
    : `restam ${formatMoney(remainingCents)}`;
  const statusText =
    status === 'over'
      ? 'passou do orçamento'
      : status === 'warning'
        ? 'perto do limite'
        : 'dentro do orçamento';
  const valueText = `${formatMoney(spentCents)} de ${formatMoney(budgetCents)} (${pct}), ${restText}; ${statusText}`;
  // Passou de 100%: a barra enche e uma marca mostra onde fica o limite (1 ÷ razão da API).
  const width = `${String(Math.min(Math.max(ratio, 0), 1) * 100)}%`;
  const limitAt = ratio > 1 ? `${String((1 / ratio) * 100)}%` : null;

  return (
    <div className={cn('flex flex-col gap-1.5', className)} data-status={status} {...props}>
      {/* Celular: o nome numa linha própria e "R$ X de R$ Y" embaixo (o nome não é cortado). */}
      <div className="flex flex-col gap-0.5 tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-3">
        <span
          id={labelId}
          className="min-w-0 leading-tight font-medium text-text tablet:line-clamp-2"
          title={label}
        >
          {label}
        </span>
        <span className="shrink-0 text-body-sm whitespace-nowrap text-text-subtle">
          <MoneyText cents={spentCents} className="font-medium text-text" /> de{' '}
          <MoneyText cents={budgetCents} />
        </span>
      </div>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(ratio, 1) * 1000) / 10}
        aria-valuetext={valueText}
        className="relative h-1.5 w-full rounded-xs bg-interaction-pressed"
      >
        <div
          data-slot="budget-fill"
          data-tone={status}
          className={cn('h-full rounded-xs transition-fast', fillClass[status])}
          style={{ width }}
        />
        {limitAt ? (
          <span
            data-slot="budget-limit"
            aria-hidden="true"
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-text"
            style={{ left: limitAt }}
          />
        ) : null}
      </div>
      <div className="flex items-baseline justify-between gap-3 text-body-sm" aria-hidden="true">
        <span
          className={cn(
            'font-semibold tabular-nums',
            status === 'over' ? 'text-negative' : 'text-text',
          )}
        >
          {status === 'over' ? '▲ ' : ''}
          {pct}
        </span>
        <span className="text-text-subtle">
          {over ? (
            <>
              <MoneyText cents={abs(remainingCents)} /> acima
            </>
          ) : (
            <>
              restam <MoneyText cents={remainingCents} />
            </>
          )}
        </span>
      </div>
    </div>
  );
}
