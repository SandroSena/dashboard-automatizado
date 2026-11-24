/** Fuso do produto (CLAUDE.md, regra 5). */
export const APP_TIME_ZONE = 'America/Sao_Paulo';

const MONTHS_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const;

const monthTitle = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const timeOfDay = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: APP_TIME_ZONE,
});

export interface CivilDate {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

/**
 * Lê uma data civil ISO ("2026-11-24") ou ano-mês ("2026-11") sem conversão de fuso —
 * datas de transação são dia civil em America/Sao_Paulo.
 */
export function parseCivilDate(iso: string): CivilDate {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso);
  if (!match) throw new RangeError(`Data ISO inválida: ${iso}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = match[3] === undefined ? 1 : Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new RangeError(`Data ISO inválida: ${iso}`);
  }
  return { year, month, day };
}

function monthShort(month: number): string {
  const name = MONTHS_SHORT[month - 1];
  if (name === undefined) throw new RangeError(`Mês inválido: ${String(month)}`);
  return name;
}

/** "2026-11-24" → "24 nov" (listas e tabelas). */
export function formatDateShort(iso: string): string {
  const { day, month } = parseCivilDate(iso);
  return `${String(day).padStart(2, '0')} ${monthShort(month)}`;
}

/** "2026-11" ou "2026-11-24" → "novembro de 2026" (títulos). */
export function formatMonthTitle(iso: string): string {
  const { year, month } = parseCivilDate(iso);
  return monthTitle.format(new Date(Date.UTC(year, month - 1, 1)));
}

/** "2026-11" → "nov/26" (eixos e comparações: "vs out/26"). */
export function formatMonthAxis(iso: string): string {
  const { year, month } = parseCivilDate(iso);
  return `${monthShort(month)}/${String(year % 100).padStart(2, '0')}`;
}

/** Instante → "09:12" no fuso do produto. */
export function formatTime(instant: Date): string {
  return timeOfDay.format(instant);
}

const isoDay = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: APP_TIME_ZONE,
});

/** Instante → dia civil ISO ("2026-11-24") no fuso do produto. */
export function civilDateOf(instant: Date): string {
  return isoDay.format(instant);
}
