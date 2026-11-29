import { describe, expect, it } from 'vitest';
import {
  addDays,
  civilDateOf,
  formatDateNumeric,
  formatDateShort,
  formatDayMonth,
  formatDayRange,
  formatMoney,
  formatMoneyCompact,
  formatMonthAxis,
  formatMonthName,
  formatMonthTitle,
  formatPercent,
  formatChangeAsTimes,
  formatPoints,
  formatTime,
  MINUS,
  moneyParts,
  parseCivilDate,
  weekdayOf,
} from '.';
import { plain as n } from '@/test/text';

describe('formatMoney', () => {
  it('formata centavos em BRL pt-BR', () => {
    expect(n(formatMoney(123456))).toBe('R$ 1.234,56');
    expect(n(formatMoney(5))).toBe('R$ 0,05');
    expect(n(formatMoney(0))).toBe('R$ 0,00');
  });

  it('usa o sinal de menos U+2212 em negativos', () => {
    expect(n(formatMoney(-48632))).toBe(`${MINUS}R$ 486,32`);
    expect(formatMoney(-1).startsWith('−')).toBe(true);
  });

  it('aceita bigint sem perder precisão', () => {
    expect(n(formatMoney(900719925474099312n))).toBe('R$ 9.007.199.254.740.993,12');
  });

  it('respeita o modo de sinal', () => {
    expect(n(formatMoney(1000, { sign: 'always' }))).toBe('+R$ 10,00');
    expect(n(formatMoney(-1000, { sign: 'none' }))).toBe('R$ 10,00');
    expect(n(formatMoney(0, { sign: 'always' }))).toBe('R$ 0,00');
  });

  it('rejeita centavos não inteiros', () => {
    expect(() => formatMoney(10.5)).toThrow(RangeError);
  });

  it('formata de forma compacta para eixos', () => {
    expect(n(formatMoneyCompact(1_500_000))).toBe('R$ 15 mil');
    expect(n(formatMoneyCompact(125_000))).toBe('R$ 1,3 mil');
    expect(n(formatMoneyCompact(340_000_000))).toBe('R$ 3,4 mi');
    expect(n(formatMoneyCompact(-750_000))).toBe(`${MINUS}R$ 7,5 mil`);
    // Abaixo de R$ 1.000: reais inteiros, nunca "R$ 312,9".
    expect(n(formatMoneyCompact(31_290))).toBe('R$ 313');
    expect(n(formatMoneyCompact(50_000))).toBe('R$ 500');
    expect(n(formatMoneyCompact(99_990))).toBe('R$ 1.000');
  });
});

describe('formatPercent / formatPoints', () => {
  it('usa 1 casa decimal', () => {
    expect(formatPercent(0.286)).toBe('28,6%');
    expect(formatPercent(1.303)).toBe('130,3%');
    expect(formatPercent(0)).toBe('0,0%');
  });

  it('inclui sinal em variações', () => {
    expect(formatPercent(0.042, { signed: true })).toBe('+4,2%');
    expect(formatPercent(-0.194, { signed: true })).toBe(`${MINUS}19,4%`);
    expect(formatPercent(-0.0001, { signed: true })).toBe('0,0%');
  });

  it('mostra travessão quando não há valor', () => {
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(Number.NaN)).toBe('—');
  });

  it('formata pontos percentuais', () => {
    expect(formatPoints(-5.5)).toBe(`${MINUS}5,5 p.p.`);
    expect(formatPoints(2)).toBe('+2,0 p.p.');
  });
});

describe('datas pt-BR', () => {
  it('formata data curta sem deslocar o dia civil', () => {
    expect(formatDateShort('2026-11-24')).toBe('24 nov');
    expect(formatDateShort('2026-03-05')).toBe('05 mar');
    expect(formatDateShort('2027-01-01')).toBe('01 jan');
  });

  it('formata título de mês', () => {
    expect(formatMonthTitle('2026-11')).toBe('novembro de 2026');
    expect(formatMonthTitle('2026-03-31')).toBe('março de 2026');
  });

  it('formata mês de eixo', () => {
    expect(formatMonthAxis('2026-10')).toBe('out/26');
    expect(formatMonthAxis('2025-12-01')).toBe('dez/25');
  });

  it('formata hora no fuso America/Sao_Paulo', () => {
    // 12:12 UTC = 09:12 em São Paulo (UTC−3, sem horário de verão)
    expect(formatTime(new Date('2026-11-24T12:12:00Z'))).toBe('09:12');
  });

  it('dia civil do instante no fuso America/Sao_Paulo', () => {
    // 01:30 UTC de 1º/dez = 22:30 de 30/nov em São Paulo
    expect(civilDateOf(new Date('2026-12-01T01:30:00Z'))).toBe('2026-11-30');
    expect(civilDateOf(new Date('2026-11-24T15:00:00-03:00'))).toBe('2026-11-24');
  });

  it('rejeita datas inválidas', () => {
    expect(() => parseCivilDate('24/11/2026')).toThrow(RangeError);
    expect(() => parseCivilDate('2026-13-01')).toThrow(RangeError);
  });
});

describe('datas do mês em foco (Fase 7)', () => {
  it('dia e mês por extenso, semana do mês e dia da semana', () => {
    expect(formatDayMonth('2026-11-05')).toBe('5 de novembro');
    expect(formatMonthName('2026-11')).toBe('novembro');
    expect(formatDayRange('2026-11-01', '2026-11-07')).toBe('1–7 nov');
    expect(formatDayRange('2026-11-30', '2026-11-30')).toBe('30 nov');
    expect(weekdayOf('2026-11-01')).toBe(0);
    expect(weekdayOf('2026-11-28')).toBe(6);
  });
});

describe('formatChangeAsTimes', () => {
  it('de +100% para cima: "N vezes" (fator = 1 + razão, 1 casa)', () => {
    expect(formatChangeAsTimes(1)).toBe('2 vezes');
    expect(formatChangeAsTimes(2.5)).toBe('3,5 vezes');
    expect(formatChangeAsTimes(8.607)).toBe('9,6 vezes');
    // "+100,0%" no formatador de percentual também conta como 100%.
    expect(formatChangeAsTimes(0.9996)).toBe('2 vezes');
  });

  it('abaixo de +100% (ou sem valor): null', () => {
    expect(formatChangeAsTimes(0.994)).toBeNull();
    expect(formatChangeAsTimes(-0.5)).toBeNull();
    expect(formatChangeAsTimes(null)).toBeNull();
    expect(formatChangeAsTimes(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('moneyParts', () => {
  it('separa "R$", parte inteira e centavos do mesmo texto de formatMoney', () => {
    expect(moneyParts(356653)).toEqual({
      sign: '',
      currency: 'R$',
      integer: '3.566',
      decimal: ',53',
    });
    expect(moneyParts(-218097)).toEqual({
      sign: MINUS,
      currency: 'R$',
      integer: '2.180',
      decimal: ',97',
    });
    expect(moneyParts(4590, 'always').sign).toBe('+');
    expect(moneyParts(0)).toEqual({ sign: '', currency: 'R$', integer: '0', decimal: ',00' });
  });
});

describe('datas dos recorrentes', () => {
  it('formatDateNumeric: DD/MM e DD/MM/AAAA', () => {
    expect(formatDateNumeric('2026-12-05')).toBe('05/12');
    expect(formatDateNumeric('2027-01-05', true)).toBe('05/01/2027');
  });
  it('addDays atravessa mês e ano', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});
