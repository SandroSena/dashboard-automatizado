import { addDays, formatDateNumeric, formatDateShort } from '@/lib/format';

/**
 * Textos dos gastos recorrentes (ADR 0027). Só apresentação: as datas (`nextOccurrenceOn`,
 * `nextOccurrences`) e a contagem de lançamentos feitos vêm da API.
 */

const listFormat = new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' });

/** ["a", "b", "c"] → "a, b e c". */
export const listText = (items: readonly string[]): string => listFormat.format(items);

/** "Todo dia 12" · "Todo dia 31 (ou o último)" (dias 29–31 caem no último dia dos meses curtos). */
export function everyDayText(day: number, lower = false): string {
  const base = `${lower ? 'todo' : 'Todo'} dia ${String(day)}`;
  return day >= 29 ? `${base} (ou o último)` : base;
}

/** Sufixo de proximidade: "hoje, 29 nov" · "amanhã, 30 nov" · "12 dez" · "05/01/2027" (outro ano). */
export function nextDateText(next: string, today: string): string {
  const short =
    next.slice(0, 4) === today.slice(0, 4) ? formatDateShort(next) : formatDateNumeric(next, true);
  if (next === today) return `hoje, ${short}`;
  if (next === addDays(today, 1)) return `amanhã, ${short}`;
  return short;
}

/** Próximo é hoje ou amanhã (fica em destaque na lista). */
export const isSoon = (next: string, today: string): boolean =>
  next === today || next === addDays(today, 1);

/**
 * "Os 9 já feitos não mudam." · "O 1 já feito não muda." · "" (nenhum ainda) — frase do editar
 * quando algo muda.
 */
export function doneText(count: number): string {
  if (count <= 0) return '';
  if (count === 1) return 'O 1 já feito não muda.';
  return `Os ${String(count)} já feitos não mudam.`;
}

/** "nenhum lançamento feito ainda" · "1 lançamento feito" · "9 lançamentos feitos". */
export function generatedText(count: number): string {
  if (count <= 0) return 'nenhum lançamento feito ainda';
  return count === 1 ? '1 lançamento feito' : `${String(count)} lançamentos feitos`;
}
