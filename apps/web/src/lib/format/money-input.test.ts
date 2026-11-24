import { describe, expect, it } from 'vitest';
import {
  addMonths,
  formatDateLong,
  formatDayHeading,
  formatMoneyInput,
  monthOf,
  monthRange,
  parseMoneyInput,
  recentMonths,
} from '.';

describe('parseMoneyInput (pt-BR → centavos)', () => {
  it.each([
    ['45', 4500],
    ['45,9', 4590],
    ['45,90', 4590],
    ['0,05', 5],
    [',5', 50],
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1.234', 123400],
    ['1.234.567,89', 123456789],
    ['R$ 2.400,00', 240000],
    ['  12,30 ', 1230],
    ['45.90', 4590],
    ['45.9', 4590],
    ['0,00', 0],
    ['45,', 4500],
  ])('"%s" → %i', (input, cents) => {
    expect(parseMoneyInput(input)).toBe(cents);
  });

  it.each(['', '   ', 'abc', '12,345', '1,2,3', '-45', '12.34.56', '1.23,00', '12a'])(
    'rejeita "%s"',
    (input) => {
      expect(parseMoneyInput(input)).toBeNull();
    },
  );

  it('nunca perde centavos por arredondamento de float', () => {
    expect(parseMoneyInput('0,29')).toBe(29);
    expect(parseMoneyInput('1.000.000,07')).toBe(100000007);
  });

  it('recusa valores além do inteiro seguro', () => {
    expect(parseMoneyInput('999.999.999.999.999,99')).toBeNull();
  });
});

describe('formatMoneyInput', () => {
  it('formata centavos para o campo', () => {
    expect(formatMoneyInput(123456)).toBe('1.234,56');
    expect(formatMoneyInput(5)).toBe('0,05');
    expect(formatMoneyInput(240000)).toBe('2.400,00');
  });

  it('é o inverso de parseMoneyInput', () => {
    for (const cents of [1, 99, 100, 4590, 123456, 987654321]) {
      expect(parseMoneyInput(formatMoneyInput(cents))).toBe(cents);
    }
  });
});

describe('meses civis', () => {
  it('soma meses atravessando o ano', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-11', 2)).toBe('2027-01');
    expect(addMonths('2026-11', -12)).toBe('2025-11');
  });

  it('mês de um dia e intervalo do mês', () => {
    expect(monthOf('2026-11-24')).toBe('2026-11');
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-11').to).toBe('2026-11-30');
  });

  it('lista meses recentes do mais novo ao mais antigo', () => {
    expect(recentMonths('2026-02', 3)).toEqual(['2026-02', '2026-01', '2025-12']);
  });

  it('cabeçalho de dia e data por extenso', () => {
    expect(formatDayHeading('2026-11-24')).toBe('terça, 24 de novembro');
    expect(formatDayHeading('2026-11-22')).toBe('domingo, 22 de novembro');
    expect(formatDayHeading('2027-06-08', 2026)).toBe('terça, 8 de junho de 2027');
    expect(formatDayHeading('2026-06-09', 2026)).toBe('terça, 9 de junho');
    expect(formatDateLong('2026-12-01')).toBe('1 de dezembro de 2026');
  });
});
