/** Sinal de menos tipográfico (U+2212) — usado em despesas e variações negativas. */
export const MINUS = '−';

export type Cents = number | bigint;

export type SignMode = 'auto' | 'always' | 'none';

const currency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactCurrency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Abaixo de R$ 1.000 o compacto não abrevia ("mil"/"mi"); uma casa decimal viraria "R$ 312,9",
 * que parece valor cortado. Arredonda para reais inteiros ("R$ 313"). Parecer de design, Fase 6.
 */
const compactSmallCurrency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function toBigInt(cents: Cents): bigint {
  if (typeof cents === 'bigint') return cents;
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Valor em centavos deve ser inteiro: ${String(cents)}`);
  }
  return BigInt(cents);
}

/** Converte centavos para string decimal exata ("1234.56"), sem passar por float. */
function toDecimalString(abs: bigint): `${number}` {
  const reais = abs / 100n;
  const rest = (abs % 100n).toString().padStart(2, '0');
  return `${reais.toString()}.${rest}` as `${number}`;
}

function signPrefix(negative: boolean, isZero: boolean, sign: SignMode): string {
  if (sign === 'none' || isZero) return '';
  if (negative) return MINUS;
  return sign === 'always' ? '+' : '';
}

export interface FormatMoneyOptions {
  /** `auto`: "−" só em negativos · `always`: também "+" em positivos · `none`: sem sinal. */
  sign?: SignMode;
  /** Formato compacto para eixos e resumos ("R$ 1,2 mil", "R$ 3,4 mi"). */
  compact?: boolean;
}

/**
 * Formata centavos em BRL pt-BR: `123456` → "R$ 1.234,56"; `-48632` → "−R$ 486,32".
 * O espaço entre "R$" e o número é o NBSP do Intl.
 */
export function formatMoney(cents: Cents, options: FormatMoneyOptions = {}): string {
  const { sign = 'auto', compact = false } = options;
  const value = toBigInt(cents);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const decimal = toDecimalString(abs);
  const body = compact
    ? (abs < 100_000n ? compactSmallCurrency : compactCurrency).format(decimal)
    : currency.format(decimal);
  return `${signPrefix(negative, abs === 0n, sign)}${body}`;
}

/** Atalho para eixos de gráfico: "R$ 15 mil", "R$ 1,2 mi". */
export function formatMoneyCompact(cents: Cents, sign: SignMode = 'auto'): string {
  return formatMoney(cents, { compact: true, sign });
}

export interface MoneyParts {
  /** "−" (U+2212), "+" ou vazio. */
  sign: string;
  /** "R$". */
  currency: string;
  /** Parte inteira com separador de milhar: "3.566". */
  integer: string;
  /** Centavos com a vírgula: ",53". */
  decimal: string;
}

/**
 * Partes do valor para o número em destaque (topo do painel, faixa de KPIs), onde "R$" e os
 * centavos aparecem menores: `356653` → `{ sign: '', currency: 'R$', integer: '3.566',
 * decimal: ',53' }`. Mesmo texto de `formatMoney`, só separado.
 */
export function moneyParts(cents: Cents, sign: SignMode = 'auto'): MoneyParts {
  const full = formatMoney(cents, { sign });
  const match = /^([−+]?)(R\$)\s(.+)(,\d{2})$/u.exec(full);
  if (!match) return { sign: '', currency: '', integer: full, decimal: '' };
  const [, s = '', currencySymbol = '', integer = '', decimal = ''] = match;
  return { sign: s, currency: currencySymbol, integer, decimal };
}
