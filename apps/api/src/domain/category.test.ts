import { describe, expect, it } from 'vitest';
import { CATEGORY_COLOR_COUNT, Category } from './category.js';
import { personalContext } from './context.js';
import {
  DEFAULT_CATEGORIES,
  LEGACY_DEFAULT_COLORS,
  OPTION_C_BACKFILL_COLORS,
  defaultCategoriesFor,
} from './default-categories.js';
import { ValidationError } from './errors.js';

const base = {
  id: 'c',
  context: personalContext('u'),
  kind: 'expense' as const,
  systemKey: null,
  name: 'Bike',
  aliases: [],
};

describe('cor da categoria (paleta 1..16, cor livre ou "Sem cor")', () => {
  it('paleta: aceita null (neutra) e 1..16; recusa fora da paleta', () => {
    expect(CATEGORY_COLOR_COUNT).toBe(16);
    const neutral = Category.create({ ...base, colorIndex: null });
    expect(neutral.color).toEqual({ colorIndex: null, customColor: null });
    expect(Category.create({ ...base, colorIndex: 16 }).props.colorIndex).toBe(16);
    for (const bad of [0, 17, 1.5]) {
      expect(() => Category.create({ ...base, colorIndex: bad })).toThrow(ValidationError);
    }
  });

  it('cor livre: normaliza #RRGGBB para minúsculo; recusa outros formatos', () => {
    const c = Category.create({ ...base, colorIndex: null, customColor: '#A1B2C3' });
    expect(c.color).toEqual({ colorIndex: null, customColor: '#a1b2c3' });
    for (const bad of ['#abc', 'a1b2c3', '#a1b2c3ff', 'rgb(1,2,3)', '#ggghhh', '']) {
      expect(() => Category.create({ ...base, colorIndex: null, customColor: bad }), bad).toThrow(
        ValidationError,
      );
    }
  });

  it('nunca paleta e cor livre ao mesmo tempo', () => {
    expect(() => Category.create({ ...base, colorIndex: 3, customColor: '#aabbcc' })).toThrow(
      ValidationError,
    );
    const c = Category.create({ ...base, colorIndex: 3 });
    expect(() => c.update({ colorIndex: 4, customColor: '#aabbcc' })).toThrow(ValidationError);
  });

  it('update: escolher uma zera a outra; null tira a cor; omitido mantém', () => {
    const c = Category.create({ ...base, colorIndex: 3 });
    const custom = c.update({ customColor: '#00FF88' });
    expect(custom.color).toEqual({ colorIndex: null, customColor: '#00ff88' });
    expect(custom.update({ name: 'Bicicleta' }).color).toEqual(custom.color);
    const palette = custom.update({ colorIndex: 12 });
    expect(palette.color).toEqual({ colorIndex: 12, customColor: null });
    expect(custom.update({ colorIndex: null }).color).toEqual({
      colorIndex: null,
      customColor: null,
    });
    expect(palette.update({ colorIndex: null, customColor: null }).color).toEqual({
      colorIndex: null,
      customColor: null,
    });
    expect(() => palette.update({ colorIndex: 17 })).toThrow(ValidationError);
  });
});

describe('cores das categorias padrão (Fase 5, opção C)', () => {
  const expenses = defaultCategoriesFor('household');
  const colors = (kind: 'expense' | 'income') =>
    Object.fromEntries(
      DEFAULT_CATEGORIES.filter((c) => c.kind === kind).map((c) => [c.systemKey, c.colorIndex]),
    );

  it('mapa aprovado das despesas: índices distintos, só "Outros" neutra', () => {
    expect(colors('expense')).toEqual({
      housing: 1,
      groceries: 2,
      restaurants: 3,
      transport: 4,
      health: 5,
      leisure: 6,
      subscriptions: 7,
      utilities: 8,
      pets: 10,
      shopping: 11,
      travel: 12,
      education: 14,
      gifts: 16,
      other: null,
    });
    const used = expenses.flatMap((c) => (c.colorIndex === null ? [] : [c.colorIndex]));
    expect(new Set(used).size).toBe(used.length);
    expect(LEGACY_DEFAULT_COLORS.other).toBe(8);
  });

  it('o preenchimento da 0010 é o mesmo mapa do padrão para as 5 chaves', () => {
    for (const [key, color] of Object.entries(OPTION_C_BACKFILL_COLORS)) {
      expect(colors('expense')[key], key).toBe(color);
    }
  });

  it('receitas mantêm 1..4; "Outras receitas" neutra como "Outros"', () => {
    expect(colors('income')).toEqual({
      salary: 1,
      freelance: 2,
      investment_income: 3,
      refund: 4,
      other_income: null,
    });
    expect(LEGACY_DEFAULT_COLORS.other_income).toBe(8);
  });
});
