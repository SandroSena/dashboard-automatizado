import type { ComponentProps } from 'react';
import { formatMoney, type Cents, type SignMode } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MoneyTextProps extends Omit<ComponentProps<'span'>, 'children'> {
  /** Valor em **centavos** (inteiro). Negativo = despesa/saída. */
  cents: Cents;
  /** `auto`: "−" em negativos (U+2212) · `always`: também "+" · `none`: sem sinal. */
  sign?: SignMode;
  /** `semantic`: positivo em `positive`, negativo em `negative` (sempre junto do sinal). */
  tone?: 'neutral' | 'semantic';
  /** Formato abreviado ("R$ 1,2 mil"); o valor completo fica disponível ao leitor de tela. */
  compact?: boolean;
}

function toneClass(cents: Cents, tone: 'neutral' | 'semantic'): string | undefined {
  if (tone === 'neutral') return undefined;
  const value = typeof cents === 'bigint' ? cents : BigInt(cents);
  if (value > 0n) return 'text-positive';
  if (value < 0n) return 'text-negative';
  return undefined;
}

/** Valor monetário pt-BR com algarismos tabulares. Sem regra de negócio: só formata. */
export function MoneyText({
  cents,
  sign = 'auto',
  tone = 'neutral',
  compact = false,
  className,
  ...props
}: MoneyTextProps) {
  const full = formatMoney(cents, { sign });
  const classes = cn('font-sans tabular-nums whitespace-nowrap', toneClass(cents, tone), className);

  if (!compact) {
    return (
      <span className={classes} data-cents={String(cents)} {...props}>
        {full}
      </span>
    );
  }

  return (
    <span className={classes} data-cents={String(cents)} title={full} {...props}>
      <span aria-hidden="true">{formatMoney(cents, { sign, compact: true })}</span>
      <span className="sr-only">{full}</span>
    </span>
  );
}
