import type { BalanceStatusDto } from '@repo/shared';
import { ArrowDownToLine, Info, TrendingUp } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { MoneyFigure } from '@/components/ui/money-figure';
import { MoneyText } from '@/components/ui/money-text';
import { formatMonthName, moneyParts, monthRange, parseCivilDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dayMonthText } from '../lib/text';
import { BalanceText } from './balance-text';

type Current = NonNullable<BalanceStatusDto['current']>;

export interface BalanceHeroProps {
  today: string;
  current: Current;
  className?: string;
}

/**
 * Frase do ponto mais baixo (só texto; datas e valores da API). Some quando o mais baixo é o
 * próprio fim do mês (repetiria o número grande).
 */
function LowestNote({ today, current }: { today: string; current: Current }) {
  const { lowest, recoversOn } = current;
  const lastDay = monthRange(current.month).to;
  const day = (iso: string) => String(parseCivilDate(iso).day);
  const past = lowest.date <= today;

  if (lowest.balanceCents >= 0) {
    return (
      <Callout tone="positive">
        Seu saldo fica <strong>positivo o mês todo</strong>. O mais baixo {past ? 'foi' : 'é'}{' '}
        <MoneyText cents={lowest.balanceCents} className="font-semibold" />,{' '}
        {past ? 'no' : 'por volta do'} dia {day(lowest.date)}.
      </Callout>
    );
  }
  if (lowest.date === lastDay) return null;
  return (
    <Callout tone="negative">
      Seu saldo {past ? 'chegou a' : 'chega a'}{' '}
      <BalanceText cents={lowest.balanceCents} className="font-semibold" />{' '}
      {past ? 'no' : 'por volta do'} <strong>dia {day(lowest.date)}</strong>.{' '}
      {recoversOn
        ? `${recoversOn <= today ? 'Voltou' : 'Volta'} ao positivo no dia ${day(recoversOn)}.`
        : `Pelo que já está lançado, não volta ao positivo em ${formatMonthName(current.month)}.`}
    </Callout>
  );
}

function Callout({ tone, children }: { tone: 'positive' | 'negative'; children: ReactNode }) {
  const Icon = tone === 'positive' ? TrendingUp : ArrowDownToLine;
  return (
    <p
      data-testid="lowest-note"
      className={cn(
        'mt-2 flex max-w-prose gap-2.5 border-l-(length:--size-rule-width) py-1 pl-3 text-body text-pretty text-text tabular-nums [&_strong]:font-semibold',
        tone === 'positive' ? 'border-positive' : 'border-negative',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-(--size-icon-md) shrink-0',
          tone === 'positive' ? 'text-positive' : 'text-negative',
        )}
      />
      <span>{children}</span>
    </p>
  );
}

/**
 * Largura do número grande em `em` (estimativa pelos glifos do Inter tabular no peso do hero:
 * algarismo ~0,57em, ponto ~0,28em; "R$" e centavos menores ~1,5em; o "−" ~0,2em).
 */
function heroWidthEm(cents: number): number {
  const p = moneyParts(cents);
  const digits = p.integer.replace(/\D/g, '').length;
  const seps = p.integer.length - digits;
  return digits * 0.57 + seps * 0.28 + 1.5 + (p.sign ? 0.2 : 0);
}

/**
 * Tamanho do número grande: o do token, mas nunca mais largo que a coluna (`cqi` do
 * `@container` da seção) — −R$ 1.234.567,89 cabe inteiro em 360px em vez de ser cortado.
 */
function heroFontSize(cents: number): string {
  return `min(var(--text-hero), calc(100cqi / ${heroWidthEm(cents).toFixed(2)}))`;
}

/**
 * Topo do Status financeiro (layout A): o saldo previsto no último dia do mês em número grande,
 * "Hoje" logo abaixo, o aviso de mês sem receita e a frase do ponto mais baixo.
 */
export function BalanceHero({ today, current, className }: BalanceHeroProps) {
  const titleId = useId();
  const lastDay = monthRange(current.month).to;
  return (
    <section
      aria-labelledby={titleId}
      className={cn('@container flex min-w-0 flex-col gap-3 rule-t pt-3.5', className)}
    >
      <h2 id={titleId} className="text-overline text-text-subtle uppercase">
        Saldo previsto em {dayMonthText(lastDay)}
      </h2>
      <p
        data-testid="status-figure"
        className="text-hero text-text"
        style={{ fontSize: heroFontSize(current.closingCents) }}
      >
        <MoneyFigure cents={current.closingCents} variant="hero" negativeTone />
      </p>
      <p className="text-body text-text-subtle tabular-nums">
        Hoje, {dayMonthText(today)}:{' '}
        <BalanceText cents={current.todayBalanceCents} className="font-semibold text-text" />
      </p>
      {current.hasIncome ? null : (
        <p className="flex items-start gap-1.5 text-body-sm text-text-subtle">
          <Info aria-hidden="true" className="mt-0.5 size-(--size-icon-sm) shrink-0" />
          Nenhuma receita lançada em {formatMonthName(current.month)} ainda.
        </p>
      )}
      <LowestNote today={today} current={current} />
    </section>
  );
}
