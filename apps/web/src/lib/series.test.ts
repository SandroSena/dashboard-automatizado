import { describe, expect, it } from 'vitest';
import { categoryMarks, ownMark } from './category-marks';
import { niceTicks, trimLeadingMonths } from './series';

describe('trimLeadingMonths', () => {
  const months = [
    { month: '2026-08', v: 0 },
    { month: '2026-09', v: 0 },
    { month: '2026-10', v: 5 },
    { month: '2026-11', v: 0 },
  ];
  it('começa no primeiro mês com dado e mantém zeros depois dele', () => {
    expect(trimLeadingMonths(months, (m) => m.v > 0).map((m) => m.month)).toEqual([
      '2026-10',
      '2026-11',
    ]);
  });
  it('respeita o início (criação do casal) e devolve vazio sem dados', () => {
    expect(trimLeadingMonths(months, (m) => m.v > 0, '2026-11')).toEqual([]);
    expect(trimLeadingMonths(months, () => false)).toEqual([]);
  });
});

describe('niceTicks', () => {
  it('passos redondos em centavos', () => {
    expect(niceTicks(1_248_000).ticks).toEqual([0, 500_000, 1_000_000, 1_500_000]);
    expect(niceTicks(90_000).ticks).toEqual([0, 50_000, 100_000]);
  });
  it('simétrico para fluxo de caixa', () => {
    expect(niceTicks(1_248_000, { symmetric: true, count: 2 }).ticks).toEqual([
      -2_000_000, -1_000_000, 0, 1_000_000, 2_000_000,
    ]);
    expect(niceTicks(1_248_000, { symmetric: true }).ticks).toEqual([
      -1_500_000, -1_000_000, -500_000, 0, 500_000, 1_000_000, 1_500_000,
    ]);
  });
});

describe('categoryMarks (§16: sem cor repetida no mesmo gráfico)', () => {
  it('a segunda categoria com a mesma cor fica vazada; receita usa positive', () => {
    const marks = categoryMarks([
      { id: 'moradia', colorIndex: 1, customColor: null },
      { id: 'contas', colorIndex: 1, customColor: null },
      { id: 'mercado', colorIndex: 2, customColor: null },
      { id: 'salario', colorIndex: 1, customColor: null, kind: 'income' },
      { id: 'sem-cor', colorIndex: null, customColor: null },
      { id: 'fora-da-paleta', colorIndex: 0, customColor: null },
      { id: 'moradia', colorIndex: 1, customColor: null },
    ]);
    expect(Object.fromEntries(marks)).toEqual({
      moradia: 1,
      contas: 'other',
      mercado: 2,
      salario: 'income',
      'sem-cor': 'other',
      'fora-da-paleta': 'other',
    });
  });

  it('a mesma categoria padrão no pessoal e no casal (mesma systemKey) mantém a cor', () => {
    const marks = categoryMarks([
      { id: 'mercado-pessoal', colorIndex: 2, customColor: null, systemKey: 'groceries' },
      { id: 'mercado-casal', colorIndex: 2, customColor: null, systemKey: 'groceries' },
      { id: 'feira', colorIndex: 2, customColor: null, systemKey: null },
    ]);
    expect(Object.fromEntries(marks)).toEqual({
      'mercado-pessoal': 2,
      'mercado-casal': 2,
      feira: 'other',
    });
  });

  it('ownMark: cor pronta (1–16), cor livre ou neutra ("Sem cor")', () => {
    expect(ownMark({ colorIndex: 8, customColor: null })).toBe(8);
    expect(ownMark({ colorIndex: 16, customColor: null })).toBe(16);
    expect(ownMark({ colorIndex: 17, customColor: null })).toBe('other');
    expect(ownMark({ colorIndex: null, customColor: '#C0FFEE' })).toEqual({ custom: '#c0ffee' });
    expect(ownMark({ colorIndex: null, customColor: 'vermelho' })).toBe('other');
    expect(ownMark({ colorIndex: null, customColor: null })).toBe('other');
  });

  it('cores 9–16 e cor livre: a mesma cor livre em outra categoria também fica vazada', () => {
    const marks = categoryMarks([
      { id: 'pets', colorIndex: 10, customColor: null },
      { id: 'presentes', colorIndex: 16, customColor: null },
      { id: 'jardim', colorIndex: null, customColor: '#2a9d8f' },
      { id: 'plantas', colorIndex: null, customColor: '#2A9D8F' },
      { id: 'hobby', colorIndex: null, customColor: '#e76f51' },
    ]);
    expect(Object.fromEntries(marks)).toEqual({
      pets: 10,
      presentes: 16,
      jardim: { custom: '#2a9d8f' },
      plantas: 'other',
      hobby: { custom: '#e76f51' },
    });
  });
});
