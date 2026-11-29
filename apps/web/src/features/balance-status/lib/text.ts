import type { PeriodDto } from '@repo/shared';
import { formatDateNumeric, formatMonthName, parseCivilDate } from '@/lib/format';

/**
 * Textos do Status financeiro (só formatação: os números e as datas vêm prontos da API).
 */

/** "2026-12-01" → "1º de dezembro"; "2026-12-08" → "8 de dezembro". */
export function dayMonthText(iso: string): string {
  const { day } = parseCivilDate(iso);
  return `${day === 1 ? '1º' : String(day)} de ${formatMonthName(iso)}`;
}

/** Período dentro do mês: "1 a 8 de dezembro"; um dia só: "8 de dezembro". */
export function periodText(period: PeriodDto): string {
  const a = parseCivilDate(period.from);
  const b = parseCivilDate(period.to);
  if (period.from === period.to) return dayMonthText(period.to);
  if (a.month === b.month && a.year === b.year) {
    return `${String(a.day)} a ${String(b.day)} de ${formatMonthName(period.to)}`;
  }
  return `${dayMonthText(period.from)} a ${dayMonthText(period.to)}`;
}

/** "nenhum lançamento" / "1 lançamento" / "9 lançamentos". */
export const plural = (n: number, one: string, many: string) =>
  n === 0 ? `nenhum ${one}` : `${String(n)} ${n === 1 ? one : many}`;

/**
 * Nomes de itens numa linha ("Aluguel 10/12, Academia 10/12, Netflix 12/12 e mais 3"): os
 * `max` primeiros e quantos faltam (o total vem da API, que pode mandar só os primeiros itens).
 */
export function itemsLine(
  items: readonly { label: string; date: string }[],
  total: number,
  max = 3,
): string {
  const shown = items.slice(0, max).map((i) => `${i.label} ${formatDateNumeric(i.date)}`);
  const rest = total - shown.length;
  if (shown.length === 0) return '';
  return rest > 0 ? `${shown.join(', ')} e mais ${String(rest)}` : shown.join(', ');
}

/** "novembro" → "Novembro". */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Apoio do "Resultado de <mês>" (o sinal nunca depende só da cor): sobra, falta, nada lançado
 * ou empata. `nothing` = o mês não tem nenhum lançamento nem recorrente (vem das contagens da API).
 */
export function resultHint(resultCents: number, nothing: boolean): string {
  if (resultCents > 0) return 'sobra no mês';
  if (resultCents < 0) return 'falta no mês';
  return nothing ? 'nada lançado ainda' : 'empata no mês';
}

/**
 * Tamanho de um número em KPI que nunca passa da largura da caixa (`100cqi` do `@container`
 * mais próximo): o do token `--text-kpi` ou menos. Estimativa pelos glifos do Inter tabular no
 * peso do KPI (algarismo ~0,6em, ponto/vírgula ~0,3em, "R$ " ~1,5em, sinal ~0,6em) — mesma
 * técnica do `heroFontSize`, para o texto inteiro do `MoneyText` (centavos no mesmo tamanho).
 */
export function kpiFontSize(cents: number, signed: boolean): string {
  const digits = String(Math.abs(Math.trunc(cents / 100))).length + 2;
  const seps = Math.floor((digits - 3) / 3) + 1;
  const em = digits * 0.6 + seps * 0.3 + 1.5 + (signed || cents < 0 ? 0.6 : 0);
  return `min(var(--text-kpi), calc(100cqi / ${em.toFixed(2)}))`;
}
