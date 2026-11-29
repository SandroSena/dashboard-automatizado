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

/** "2026-11" (mês civil, `YYYY-MM`). */
export type YearMonth = string;

/** Mês civil de um dia ISO ("2026-11-24" → "2026-11"). */
export function monthOf(isoDate: string): YearMonth {
  const { year, month } = parseCivilDate(isoDate);
  return `${String(year)}-${String(month).padStart(2, '0')}`;
}

/** Soma `delta` meses a um mês civil ("2026-01", −1 → "2025-12"). */
export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const { year, month } = parseCivilDate(ym);
  const index = year * 12 + (month - 1) + delta;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${String(y)}-${String(m).padStart(2, '0')}`;
}

/** Primeiro e último dia civil do mês ("2026-02" → 2026-02-01 … 2026-02-28). */
export function monthRange(ym: YearMonth): { from: string; to: string } {
  const { year, month } = parseCivilDate(ym);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    from: `${String(year)}-${mm}-01`,
    to: `${String(year)}-${mm}-${String(last).padStart(2, '0')}`,
  };
}

/** Os `count` meses que terminam em `end`, do mais recente para o mais antigo. */
export function recentMonths(end: YearMonth, count: number): YearMonth[] {
  return Array.from({ length: count }, (_, i) => addMonths(end, -i));
}

const weekdayLong = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });

/**
 * "2026-11-24" → "terça, 24 de novembro" (cabeçalho de dia nas listas); fora de
 * `currentYear`, acrescenta o ano ("terça, 8 de junho de 2027").
 */
export function formatDayHeading(iso: string, currentYear?: number): string {
  const { year, month, day } = parseCivilDate(iso);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = weekdayLong.format(date).replace('-feira', '');
  const monthName = formatMonthTitle(iso).replace(/ de \d{4}$/, '');
  const yearPart = currentYear !== undefined && year !== currentYear ? ` de ${String(year)}` : '';
  return `${weekday}, ${String(day)} de ${monthName}${yearPart}`;
}

/** "2026-11-24" → "24 de novembro de 2026" (frases e confirmações). */
export function formatDateLong(iso: string): string {
  const { day } = parseCivilDate(iso);
  return `${String(day)} de ${formatMonthTitle(iso)}`;
}

/** "2026-11-05" → "5 de novembro" (leitor de tela do calendário, frases). */
export function formatDayMonth(iso: string): string {
  const { day } = parseCivilDate(iso);
  return `${String(day)} de ${formatMonthTitle(iso).replace(/ de \d{4}$/, '')}`;
}

/** Semana dentro do mês: "1–7 nov"; um dia só: "30 nov" (eixos das semanas do mês). */
export function formatDayRange(from: string, to: string): string {
  const a = parseCivilDate(from);
  const b = parseCivilDate(to);
  if (a.month !== b.month) return `${formatDateShort(from)}–${formatDateShort(to)}`;
  if (a.day === b.day) return `${String(a.day)} ${monthShort(a.month)}`;
  return `${String(a.day)}–${String(b.day)} ${monthShort(a.month)}`;
}

/** Dia da semana de uma data civil (0 = domingo … 6 = sábado), sem fuso. */
export function weekdayOf(iso: string): number {
  const { year, month, day } = parseCivilDate(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Mês por extenso sem o ano: "2026-11" → "novembro". */
export function formatMonthName(iso: string): string {
  return formatMonthTitle(iso).replace(/ de \d{4}$/, '');
}

const editionDate = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: APP_TIME_ZONE,
});

/**
 * Linha de edição das telas de entrada (Fase 3 premium): "Edição de quinta-feira, 26 de
 * novembro de 2026" — o dia de hoje em São Paulo.
 */
export function formatEditionDate(instant: Date): string {
  return `Edição de ${editionDate.format(instant)}`;
}

/**
 * "2026-12-12" → "12/12" (listas: "Próximo: 12/12"); com `withYear`, "12/12/2026" (formulários,
 * confirmações e datas fora deste ano).
 */
export function formatDateNumeric(iso: string, withYear = false): string {
  const { year, month, day } = parseCivilDate(iso);
  const dm = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
  return withYear ? `${dm}/${String(year)}` : dm;
}

/** Soma `delta` dias a uma data civil ISO, sem fuso ("2026-11-30", +1 → "2026-12-01"). */
export function addDays(iso: string, delta: number): string {
  const { year, month, day } = parseCivilDate(iso);
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return d.toISOString().slice(0, 10);
}
