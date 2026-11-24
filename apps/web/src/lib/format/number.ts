import { MINUS } from './money';

const percent1 = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const decimal1 = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function withSign(formattedAbs: string, value: number, signed: boolean): string {
  if (value < 0) return `${MINUS}${formattedAbs}`;
  if (signed && value > 0) return `+${formattedAbs}`;
  return formattedAbs;
}

/** Arredonda para 1 casa antes de decidir o sinal (evita "−0,0%"). */
function round1(value: number): number {
  const r = Math.round(value * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

export interface FormatPercentOptions {
  /** Variação: inclui "+" em positivos ("+4,2%"). Negativos sempre com "−". */
  signed?: boolean;
}

/**
 * Formata uma razão (0.286) como percentual com 1 casa: "28,6%".
 * `null`/não finito → "—" (ex.: taxa de poupança sem receitas).
 */
export function formatPercent(
  ratio: number | null | undefined,
  options: FormatPercentOptions = {},
): string {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  const pct = round1(ratio * 100);
  return withSign(percent1.format(Math.abs(pct) / 100), pct, options.signed ?? false);
}

/** Pontos percentuais com sinal: −5.5 → "−5,5 p.p.". */
export function formatPoints(points: number | null | undefined): string {
  if (points == null || !Number.isFinite(points)) return '—';
  const r = round1(points);
  return `${withSign(decimal1.format(Math.abs(r)), r, true)} p.p.`;
}
