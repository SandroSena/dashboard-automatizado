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
