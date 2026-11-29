import { describe, expect, it } from 'vitest';
import { Category } from './category.js';
import { CivilDate } from './civil-date.js';
import { householdContext, personalContext } from './context.js';
import { ForbiddenError, ValidationError } from './errors.js';
import { Household } from './household.js';
import { Transaction, planInstallments, type NewTransactionInput } from './transaction.js';
import { Money } from './money.js';

const SANDRO = 'u-sandro';
const LAURA = 'u-laura';
const OUTSIDER = 'u-outsider';
const now = new Date('2026-11-24T12:00:00Z');

const casa = Household.create({ id: 'h1', name: 'Casa', ownerId: SANDRO, now }).addMember(
  LAURA,
  new Date('2026-11-24T13:00:00Z'),
);

const personalRestaurants = Category.create({
  id: 'c-rest',
  context: personalContext(SANDRO),
  kind: 'expense',
  systemKey: 'restaurants',
  name: 'Restaurantes e delivery',
  aliases: ['iFood'],
  colorIndex: 3,
});
const personalSalary = Category.create({
  id: 'c-sal',
  context: personalContext(SANDRO),
  kind: 'income',
  systemKey: 'salary',
  name: 'Salário',
  aliases: [],
  colorIndex: 1,
});
const householdGroceries = Category.create({
  id: 'c-hg',
  context: householdContext('h1'),
  kind: 'expense',
  systemKey: 'groceries',
  name: 'Mercado',
  aliases: [],
  colorIndex: 2,
});

const base = (overrides: Partial<NewTransactionInput> = {}): NewTransactionInput => ({
  id: 't1',
  type: 'expense',
  amountCents: 4500,
  occurredOn: CivilDate.parse('2026-11-23'),
  description: '  iFood ',
  bank: 'nubank' as const,
  category: personalRestaurants,
  createdByUserId: SANDRO,
  ...overrides,
});

describe('Transaction (pessoal)', () => {
  it('"gastei 45 no iFood ontem" → despesa pessoal de 4500', () => {
    const t = Transaction.create({ kind: 'personal', ownerId: SANDRO }, base());
    expect(t.props.context).toEqual({ kind: 'personal', ownerId: SANDRO });
    expect(t.props.amount.cents).toBe(4500);
    expect(t.props.description).toBe('iFood');
    expect(t.props.paidByUserId).toBeNull();
  });

  it('valor precisa ser positivo e inteiro', () => {
    const ctx = { kind: 'personal', ownerId: SANDRO } as const;
    expect(() => Transaction.create(ctx, base({ amountCents: 0 }))).toThrow(ValidationError);
    expect(() => Transaction.create(ctx, base({ amountCents: 45.5 }))).toThrow(ValidationError);
  });

  it('não lança no pessoal de outra pessoa', () => {
    expect(() =>
      Transaction.create({ kind: 'personal', ownerId: LAURA }, base({ createdByUserId: SANDRO })),
    ).toThrow(ForbiddenError);
  });

  it('categoria precisa ser do mesmo tipo e contexto', () => {
    const ctx = { kind: 'personal', ownerId: SANDRO } as const;
    expect(() => Transaction.create(ctx, base({ category: personalSalary }))).toThrow(
      ValidationError,
    );
    expect(() => Transaction.create(ctx, base({ category: householdGroceries }))).toThrow(
      ValidationError,
    );
  });

  it('categoria arquivada é recusada', () => {
    const archived = personalRestaurants.archive(now);
    expect(() =>
      Transaction.create({ kind: 'personal', ownerId: SANDRO }, base({ category: archived })),
    ).toThrow(ValidationError);
  });
});

describe('Transaction (casal)', () => {
  const ctx = (paidByUserId: string) =>
    ({ kind: 'household', household: casa, paidByUserId }) as const;

  it('"a Laura pagou 120 da luz do casal" → paid_by = Laura, lançado por Sandro', () => {
    const t = Transaction.create(
      ctx(LAURA),
      base({ bank: undefined, category: householdGroceries, amountCents: 12000 }),
    );
    expect(t.props.context).toEqual({ kind: 'household', householdId: 'h1' });
    expect(t.props.paidByUserId).toBe(LAURA);
    expect(t.props.createdByUserId).toBe(SANDRO);
  });

  it('casal só aceita despesa', () => {
    expect(() =>
      Transaction.create(ctx(SANDRO), base({ type: 'income', category: householdGroceries })),
    ).toThrow(ValidationError);
  });

  it('quem pagou precisa ser membro', () => {
    expect(() =>
      Transaction.create(ctx(OUTSIDER), base({ bank: undefined, category: householdGroceries })),
    ).toThrow(ValidationError);
  });

  it('quem não é membro não lança no casal', () => {
    expect(() =>
      Transaction.create(
        ctx(SANDRO),
        base({ bank: undefined, category: householdGroceries, createdByUserId: OUTSIDER }),
      ),
    ).toThrow(ForbiddenError);
  });

  it('parte de cada um: 50/50 com centavo ímpar para quem pagou', () => {
    const t = Transaction.create(
      ctx(LAURA),
      base({ bank: undefined, category: householdGroceries, amountCents: 1001 }),
    );
    expect(t.shareOf(LAURA).cents).toBe(501);
    expect(t.shareOf(SANDRO).cents).toBe(500);
  });
});

describe('parcelamento', () => {
  it('"TV de 3 mil em 10x" → 10 parcelas mensais de 300 vinculadas', () => {
    let n = 0;
    const list = Transaction.createInstallments(
      { kind: 'personal', ownerId: SANDRO },
      {
        ...base({ description: 'TV', paymentMethod: 'credit' }),
        amountCents: 300000,
        count: 10,
        occurredOn: CivilDate.parse('2026-11-24'),
      },
      { groupId: 'g1', next: () => `t${++n}` },
    );
    expect(list).toHaveLength(10);
    expect(list.map((t) => t.props.amount.cents)).toEqual(Array<number>(10).fill(30000));
    expect(list[0]?.props.installment).toEqual({ groupId: 'g1', number: 1, total: 10 });
    expect(list[9]?.props.occurredOn.toString()).toBe('2027-08-24');
    expect(new Set(list.map((t) => t.id)).size).toBe(10);
  });

  it('dia 31 cai no último dia dos meses curtos; resto na 1ª parcela', () => {
    const plan = planInstallments(Money.ofCents(1000), 3, CivilDate.parse('2026-12-31'));
    expect(plan.map((p) => p.occurredOn.toString())).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
    ]);
    expect(plan.map((p) => p.amount.cents)).toEqual([334, 333, 333]);
  });

  it('1x não é parcelamento', () => {
    expect(() => planInstallments(Money.ofCents(1000), 1, CivilDate.parse('2026-11-01'))).toThrow(
      ValidationError,
    );
  });
});

describe('banco', () => {
  const ctx = { kind: 'personal', ownerId: SANDRO } as const;

  it('obrigatório no lançamento novo; valor fora da lista é recusado', () => {
    expect(Transaction.create(ctx, base({ bank: 'itau' })).props.bank).toBe('itau');
    const missing = { ...base(), bank: undefined } as unknown as NewTransactionInput;
    expect(() => Transaction.create(ctx, missing)).toThrow(ValidationError);
    const unknown = base({ bank: 'santander' as unknown as 'itau' });
    expect(() => Transaction.create(ctx, unknown)).toThrow(ValidationError);
  });

  it('parcelamento: todas as parcelas com o mesmo banco', () => {
    let n = 0;
    const list = Transaction.createInstallments(
      ctx,
      { ...base({ bank: 'bradesco' }), count: 3 },
      { groupId: 'g1', next: () => `t${++n}` },
    );
    expect(list.map((t) => t.props.bank)).toEqual(['bradesco', 'bradesco', 'bradesco']);
  });

  it('casal nunca tem banco: sem banco → null; com banco → ValidationError (criar e editar)', () => {
    const hctx = { kind: 'household', household: casa, paidByUserId: LAURA } as const;
    const t = Transaction.create(hctx, base({ category: householdGroceries, bank: undefined }));
    expect(t.props.bank).toBeNull();
    expect(() =>
      Transaction.create(hctx, base({ category: householdGroceries, bank: 'nubank' })),
    ).toThrow(ValidationError);
    expect(() =>
      t.revise({ bank: 'itau' }, { category: householdGroceries, household: casa }),
    ).toThrow(ValidationError);
    expect(
      t.revise({ amountCents: 10 }, { category: householdGroceries, household: casa }).props.bank,
    ).toBeNull();
  });

  it('edição troca o banco; lançamento antigo sem banco continua sem banco se não mexer', () => {
    const t = Transaction.create(ctx, base({ bank: 'nubank' }));
    const deps = { category: personalRestaurants, household: null };
    expect(t.revise({ bank: 'other' }, deps).props.bank).toBe('other');
    const legacy = Transaction.restore({ ...t.props, bank: null });
    expect(legacy.revise({ amountCents: 100 }, deps).props.bank).toBeNull();
    expect(legacy.revise({ bank: 'itau' }, deps).props.bank).toBe('itau');
  });
});
