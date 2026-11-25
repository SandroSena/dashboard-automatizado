import { describe, expect, it } from 'vitest';
import { CivilDate, Period, YearMonth } from './civil-date.js';
import { ValidationError } from './errors.js';

describe('CivilDate', () => {
  it('parse/format ISO', () => {
    expect(CivilDate.parse('2026-11-24').toString()).toBe('2026-11-24');
    expect(() => CivilDate.parse('24/11/2026')).toThrow(ValidationError);
    expect(() => CivilDate.parse('2026-02-30')).toThrow(ValidationError);
  });

  it('dia civil é o de São Paulo, não o de UTC', () => {
    // 24/11 01:30 UTC = 23/11 22:30 em São Paulo (UTC−3).
    const instant = new Date('2026-11-24T01:30:00Z');
    expect(CivilDate.fromInstant(instant).toString()).toBe('2026-11-23');
    expect(CivilDate.fromInstant(instant, 'UTC').toString()).toBe('2026-11-24');
  });

  it('"ontem" = dia civil anterior, inclusive na virada de mês e ano', () => {
    expect(CivilDate.parse('2026-12-01').addDays(-1).toString()).toBe('2026-11-30');
    expect(CivilDate.parse('2027-01-01').addDays(-1).toString()).toBe('2026-12-31');
  });

  it('addMonths usa o último dia quando o dia não existe no mês', () => {
    expect(CivilDate.parse('2026-01-31').addMonths(1).toString()).toBe('2026-02-28');
    expect(CivilDate.parse('2028-01-31').addMonths(1).toString()).toBe('2028-02-29');
    expect(CivilDate.parse('2026-11-15').addMonths(3).toString()).toBe('2027-02-15');
    expect(CivilDate.parse('2026-03-31').addMonths(-1).toString()).toBe('2026-02-28');
  });
});

describe('YearMonth', () => {
  it('primeiro/último dia e navegação', () => {
    const nov = YearMonth.parse('2026-11');
    expect(nov.firstDay.toString()).toBe('2026-11-01');
    expect(nov.lastDay.toString()).toBe('2026-11-30');
    expect(nov.previous().toString()).toBe('2026-10');
    expect(YearMonth.parse('2026-12').next().toString()).toBe('2027-01');
    expect(() => YearMonth.parse('2026-13')).toThrow(ValidationError);
  });
});

describe('Period', () => {
  const today = CivilDate.parse('2026-11-24');
  const nov = YearMonth.parse('2026-11');

  it('mês em andamento vai até hoje', () => {
    const p = Period.monthToDate(nov, today);
    expect(p.start.toString()).toBe('2026-11-01');
    expect(p.end.toString()).toBe('2026-11-24');
  });

  it('comparação com mês anterior usa o mesmo intervalo de dias', () => {
    const p = Period.previousComparable(nov, today);
    expect(p.start.toString()).toBe('2026-10-01');
    expect(p.end.toString()).toBe('2026-10-24');
  });

  it('dia 31 compara com o último dia de um mês menor', () => {
    const p = Period.previousComparable(YearMonth.parse('2026-03'), CivilDate.parse('2026-03-31'));
    expect(p.end.toString()).toBe('2026-02-28');
  });

  it('mês fechado compara com o mês anterior inteiro', () => {
    const p = Period.previousComparable(YearMonth.parse('2026-10'), today);
    expect(p.start.toString()).toBe('2026-09-01');
    expect(p.end.toString()).toBe('2026-09-30');
  });

  it('contains é inclusivo', () => {
    const p = Period.month(nov);
    expect(p.contains(CivilDate.parse('2026-11-30'))).toBe(true);
    expect(p.contains(CivilDate.parse('2026-12-01'))).toBe(false);
  });
});

describe('meses futuros (Fase 6)', () => {
  const today = CivilDate.parse('2026-11-24');
  const ym = (v: string) => YearMonth.parse(v);
  const iso = (ps: Period[]) => ps.map((p) => [p.start.toString(), p.end.toString()]);

  it('statusAt: passado, corrente e futuro (inclusive na virada do ano)', () => {
    expect(ym('2026-10').statusAt(today)).toBe('past');
    expect(ym('2026-11').statusAt(today)).toBe('current');
    expect(ym('2026-12').statusAt(today)).toBe('future');
    expect(ym('2027-01').statusAt(today)).toBe('future');
    expect(ym('2025-12').statusAt(today)).toBe('past');
  });

  it('spanTo conta os dois lados', () => {
    expect(ym('2026-11').spanTo(ym('2026-11'))).toBe(1);
    expect(ym('2026-11').spanTo(ym('2027-02'))).toBe(4);
  });

  it('counted: passado/corrente igual a antes; atravessando o corrente, ele vai só até hoje', () => {
    expect(iso(Period.counted(ym('2026-06'), ym('2026-10'), today))).toEqual([
      ['2026-06-01', '2026-10-31'],
    ]);
    expect(iso(Period.counted(ym('2026-06'), ym('2026-11'), today))).toEqual([
      ['2026-06-01', '2026-11-24'],
    ]);
    expect(iso(Period.counted(ym('2026-10'), ym('2027-01'), today))).toEqual([
      ['2026-10-01', '2026-11-24'],
      ['2026-12-01', '2027-01-31'],
    ]);
    expect(iso(Period.counted(ym('2026-12'), ym('2027-03'), today))).toEqual([
      ['2026-12-01', '2027-03-31'],
    ]);
    expect(() => Period.counted(ym('2027-01'), ym('2026-12'), today)).toThrow(ValidationError);
  });
});
