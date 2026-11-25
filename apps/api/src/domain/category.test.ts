import { describe, expect, it } from 'vitest';
import { Category } from './category.js';
import { personalContext } from './context.js';
import {
  DEFAULT_CATEGORIES,
  LEGACY_DEFAULT_COLORS,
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

describe('cor da categoria (1..8 ou null = "Sem cor")', () => {
  it('aceita null (neutra) e 1..8; recusa fora da paleta', () => {
    expect(Category.create({ ...base, colorIndex: null }).props.colorIndex).toBeNull();
    expect(Category.create({ ...base, colorIndex: 8 }).props.colorIndex).toBe(8);
    for (const bad of [0, 9, 1.5]) {
      expect(() => Category.create({ ...base, colorIndex: bad })).toThrow(ValidationError);
    }
  });

  it('update: null tira a cor; número dá cor; omitido mantém', () => {
    const c = Category.create({ ...base, colorIndex: 3 });
    const neutral = c.update({ colorIndex: null });
    expect(neutral.props.colorIndex).toBeNull();
    expect(neutral.update({ name: 'Bicicleta' }).props.colorIndex).toBeNull();
    expect(neutral.update({ colorIndex: 5 }).props.colorIndex).toBe(5);
    expect(() => neutral.update({ colorIndex: 9 })).toThrow(ValidationError);
  });
});

describe('cores das categorias padrão (Fase 5, opção 3)', () => {
  const expenses = defaultCategoriesFor('household');
  const color = (key: string) => DEFAULT_CATEGORIES.find((c) => c.systemKey === key)?.colorIndex;

  it('só as 8 principais têm cor, cada uma com um índice diferente', () => {
    const colored = expenses.filter((c) => c.colorIndex !== null);
    expect(colored.map((c) => c.systemKey).sort()).toEqual(
      [
        'housing',
        'groceries',
        'restaurants',
        'transport',
        'health',
        'leisure',
        'subscriptions',
        'utilities',
      ].sort(),
    );
    expect(colored.map((c) => c.colorIndex).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('"Outros" e as demais são neutras; Contas da casa herda a cor antiga de Outros', () => {
    for (const key of ['other', 'education', 'shopping', 'pets', 'travel', 'gifts']) {
      expect(color(key), key).toBeNull();
    }
    expect(color('utilities')).toBe(LEGACY_DEFAULT_COLORS.other);
  });

  it('receitas mantêm as cores, exceto "Outras receitas", neutra como "Outros"', () => {
    const income = DEFAULT_CATEGORIES.filter((c) => c.kind === 'income');
    expect(Object.fromEntries(income.map((c) => [c.systemKey, c.colorIndex]))).toEqual({
      salary: 1,
      freelance: 2,
      investment_income: 3,
      refund: 4,
      other_income: null,
    });
    expect(LEGACY_DEFAULT_COLORS.other_income).toBe(8);
  });
});
