import type { BalanceStatusDto } from '@repo/shared';
import { ArrowDownToLine, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { formatMonthName, monthRange, parseCivilDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BalanceText } from './balance-text';

type Current = NonNullable<BalanceStatusDto['current']>;

/**
 * Frase do ponto mais baixo (só texto; datas e valores da API). Some quando o mais baixo é o
 * próprio fim do mês (repetiria o número grande).
 */
export function LowestNote({ today, current }: { today: string; current: Current }) {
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
