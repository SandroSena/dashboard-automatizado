import type { ComponentProps } from 'react';
import { formatMoney, moneyParts, type Cents, type SignMode } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Espaço não separável (U+00A0), o mesmo que o Intl põe entre "R$" e o número. */
const NBSP = String.fromCharCode(0xa0);

export interface MoneyFigureProps extends Omit<ComponentProps<'span'>, 'children'> {
  /** Valor em **centavos** (inteiro). */
  cents: Cents;
  /**
   * `hero`: número principal do topo do painel ("R$" a 0,3em e centavos a 0,4em, no alto);
   * `stat`: faixa de KPIs (só os centavos menores, na linha de base).
   */
  variant?: 'hero' | 'stat';
  sign?: SignMode;
  /** Pinta a parte inteira de `negative` quando o valor é negativo (sempre junto do "−"). */
  negativeTone?: boolean;
}

/**
 * Largura do número grande em `em` (estimativa pelos glifos do Inter tabular no peso do hero:
 * algarismo ~0,57em, ponto ~0,28em; "R$" e centavos menores ~1,5em; o "−" ~0,2em).
 */
function heroWidthEm(cents: Cents): number {
  const p = moneyParts(cents);
  const digits = p.integer.replace(/\D/g, '').length;
  const seps = p.integer.length - digits;
  return digits * 0.57 + seps * 0.28 + 1.5 + (p.sign ? 0.2 : 0);
}

/**
 * Tamanho do número grande (`variant="hero"`): o do token, mas nunca mais largo que a coluna —
 * `100cqi` do `@container` mais próximo, que precisa ser a caixa onde o número mora. Assim
 * R$ 1.234.567,89 cabe inteiro em 360px em vez de ser cortado (mesma técnica do Status
 * financeiro). Use em `style={{ fontSize }}` no elemento com `text-hero`.
 */
export function heroFontSize(cents: Cents): string {
  return `min(var(--text-hero), calc(100cqi / ${heroWidthEm(cents).toFixed(2)}))`;
}

/**
 * Número em destaque com "R$" e centavos menores em `text-subtle` (redesenho premium, Fase 2).
 * A parte visual é `aria-hidden`; o leitor de tela recebe o valor completo ("R$ 3.566,53"),
 * igual ao do `MoneyText`. Só formata: o valor vem pronto da API.
 */
export function MoneyFigure({
  cents,
  variant = 'stat',
  sign = 'auto',
  negativeTone = false,
  className,
  ...props
}: MoneyFigureProps) {
  const p = moneyParts(cents, sign);
  const negative = p.sign === '−';
  const hero = variant === 'hero';
  return (
    <span
      className={cn('font-sans whitespace-nowrap tabular-nums', hero && 'block', className)}
      data-cents={String(cents)}
      {...props}
    >
      <span
        aria-hidden="true"
        // No número grande a linha é a da fonte (0,86): `flex` sem a caixa de linha em volta.
        className={cn(hero ? 'flex items-start' : 'inline-flex items-baseline')}
      >
        {hero ? (
          // Número grande: o sinal cola no "R$", no mesmo tamanho pequeno ("−R$", 0,3em); no
          // negativo os dois vão em `negative`, como o inteiro.
          <span
            className={cn(
              'mt-[0.12em] mr-[0.18em] text-[0.3em] font-medium tracking-[-0.01em]',
              negative && negativeTone ? 'text-negative' : 'text-text-subtle',
            )}
          >
            {p.sign}
            {p.currency}
          </span>
        ) : (
          // Faixa de KPIs: o mesmo espaço (NBSP) do `formatMoney` entre "R$" e o número.
          <span>
            {p.sign ? (
              <span className={cn(negative && negativeTone && 'text-negative')}>{p.sign}</span>
            ) : null}
            {p.currency}
            {NBSP}
          </span>
        )}
        <span className={cn(negative && negativeTone && 'text-negative')}>{p.integer}</span>
        <span
          className={cn(
            'font-medium text-text-subtle',
            hero ? 'mt-[0.07em] text-[0.4em] tracking-[-0.02em]' : 'text-[0.55em]',
          )}
        >
          {p.decimal}
        </span>
      </span>
      <span className="sr-only">{formatMoney(cents, { sign })}</span>
    </span>
  );
}
