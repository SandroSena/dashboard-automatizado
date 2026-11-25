import { ValidationError } from './errors.js';

/** Fuso de referência para datas civis (ADR 0010). */
export const APP_TIME_ZONE = 'America/Sao_Paulo';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const pad = (n: number, size = 2): string => String(n).padStart(size, '0');

/** Dia civil (sem fuso), ex.: `2026-11-24`. Imutável e comparável como string ISO. */
export class CivilDate {
  private constructor(
    readonly year: number,
    readonly month: number,
    readonly day: number,
  ) {}

  static of(year: number, month: number, day: number): CivilDate {
    if (
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 9999 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(day) ||
      day < 1 ||
      day > daysInMonth(year, month)
    ) {
      throw ValidationError.field('date', 'Data inválida');
    }
    return new CivilDate(year, month, day);
  }

  static parse(iso: string, field = 'date'): CivilDate {
    const m = ISO_DATE.exec(iso);
    if (!m) throw ValidationError.field(field, 'Data deve estar no formato AAAA-MM-DD');
    try {
      return CivilDate.of(Number(m[1]), Number(m[2]), Number(m[3]));
    } catch {
      throw ValidationError.field(field, 'Data inválida');
    }
  }

  /** Dia civil de um instante no fuso informado (padrão: São Paulo). */
  static fromInstant(instant: Date, timeZone = APP_TIME_ZONE): CivilDate {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant);
    const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
    return CivilDate.of(get('year'), get('month'), get('day'));
  }

  addDays(days: number): CivilDate {
    const d = new Date(Date.UTC(this.year, this.month - 1, this.day + days));
    return CivilDate.of(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  /** Soma meses mantendo o dia; se não existir no mês de destino, usa o último dia. */
  addMonths(months: number): CivilDate {
    const index = this.year * 12 + (this.month - 1) + months;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    return CivilDate.of(year, month, Math.min(this.day, daysInMonth(year, month)));
  }

  get yearMonth(): YearMonth {
    return YearMonth.of(this.year, this.month);
  }

  /** Dia da semana: 0 = domingo … 6 = sábado. */
  get dayOfWeek(): number {
    return new Date(Date.UTC(this.year, this.month - 1, this.day)).getUTCDay();
  }

  compare(other: CivilDate): -1 | 0 | 1 {
    const a = this.toString();
    const b = other.toString();
    return a === b ? 0 : a < b ? -1 : 1;
  }

  isAfter(other: CivilDate): boolean {
    return this.compare(other) > 0;
  }

  isBefore(other: CivilDate): boolean {
    return this.compare(other) < 0;
  }

  equals(other: CivilDate): boolean {
    return this.compare(other) === 0;
  }

  toString(): string {
    return `${pad(this.year, 4)}-${pad(this.month)}-${pad(this.day)}`;
  }

  toJSON(): string {
    return this.toString();
  }
}

/**
 * Posição de um mês em relação a "hoje": `past` (fechado), `current` (em andamento, contado
 * até hoje) ou `future` (conta só o que já está lançado — ex.: parcelas).
 */
export type MonthStatus = 'past' | 'current' | 'future';

/** Mês civil `YYYY-MM`. */
export class YearMonth {
  private constructor(
    readonly year: number,
    readonly month: number,
  ) {}

  static of(year: number, month: number): YearMonth {
    if (
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 9999 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
      throw ValidationError.field('month', 'Mês inválido');
    }
    return new YearMonth(year, month);
  }

  static parse(value: string, field = 'month'): YearMonth {
    const m = /^(\d{4})-(\d{2})$/.exec(value);
    if (!m) throw ValidationError.field(field, 'Mês deve estar no formato AAAA-MM');
    return YearMonth.of(Number(m[1]), Number(m[2]));
  }

  get firstDay(): CivilDate {
    return CivilDate.of(this.year, this.month, 1);
  }

  get lastDay(): CivilDate {
    return CivilDate.of(this.year, this.month, daysInMonth(this.year, this.month));
  }

  get daysInMonth(): number {
    return daysInMonth(this.year, this.month);
  }

  addMonths(months: number): YearMonth {
    return this.firstDay.addMonths(months).yearMonth;
  }

  previous(): YearMonth {
    return this.addMonths(-1);
  }

  next(): YearMonth {
    return this.addMonths(1);
  }

  contains(date: CivilDate): boolean {
    return date.year === this.year && date.month === this.month;
  }

  equals(other: YearMonth): boolean {
    return this.year === other.year && this.month === other.month;
  }

  compare(other: YearMonth): -1 | 0 | 1 {
    const a = this.year * 12 + this.month;
    const b = other.year * 12 + other.month;
    return a === b ? 0 : a < b ? -1 : 1;
  }

  /** Meses de `this` até `other` (inclusive dos dois lados: mesmo mês = 1). */
  spanTo(other: YearMonth): number {
    return (other.year - this.year) * 12 + (other.month - this.month) + 1;
  }

  statusAt(today: CivilDate): MonthStatus {
    const c = this.compare(today.yearMonth);
    return c < 0 ? 'past' : c === 0 ? 'current' : 'future';
  }

  toString(): string {
    return `${pad(this.year, 4)}-${pad(this.month)}`;
  }

  toJSON(): string {
    return this.toString();
  }
}

/** Intervalo fechado de dias civis `[start, end]`. */
export class Period {
  private constructor(
    readonly start: CivilDate,
    readonly end: CivilDate,
  ) {}

  static between(start: CivilDate, end: CivilDate): Period {
    if (start.isAfter(end)) throw ValidationError.field('period', 'Início deve ser antes do fim');
    return new Period(start, end);
  }

  static month(month: YearMonth): Period {
    return new Period(month.firstDay, month.lastDay);
  }

  /**
   * Mês selecionado, limitado a "hoje" quando é o mês corrente (mês em andamento).
   * Meses passados/futuros retornam o mês inteiro.
   */
  static monthToDate(month: YearMonth, today: CivilDate): Period {
    return month.contains(today) ? new Period(month.firstDay, today) : Period.month(month);
  }

  /**
   * Período de comparação no mês anterior: mesmo intervalo de dias quando o mês está em
   * andamento (dia 1..hoje → dia 1..mesmo dia, limitado ao fim do mês anterior).
   */
  static previousComparable(month: YearMonth, today: CivilDate): Period {
    const prev = month.previous();
    if (!month.contains(today)) return Period.month(prev);
    const endDay = Math.min(today.day, prev.daysInMonth);
    return new Period(prev.firstDay, CivilDate.of(prev.year, prev.month, endDay));
  }

  /**
   * Dias contados de `first` a `last` (meses inteiros), com o mês corrente **só até hoje**:
   * quando o intervalo atravessa o mês em andamento e chega a meses futuros, os dias depois de
   * hoje no mês corrente ficam de fora (mesma regra de quando ele é o mês selecionado). Volta 1
   * ou 2 períodos disjuntos, em ordem.
   */
  static counted(first: YearMonth, last: YearMonth, today: CivilDate): Period[] {
    if (first.compare(last) > 0)
      throw ValidationError.field('period', 'Início deve ser antes do fim');
    const current = today.yearMonth;
    if (current.compare(first) < 0 || current.compare(last) > 0) {
      return [new Period(first.firstDay, last.lastDay)];
    }
    const upToToday = new Period(first.firstDay, today);
    return current.equals(last)
      ? [upToToday]
      : [upToToday, new Period(current.next().firstDay, last.lastDay)];
  }

  contains(date: CivilDate): boolean {
    return !date.isBefore(this.start) && !date.isAfter(this.end);
  }
}
