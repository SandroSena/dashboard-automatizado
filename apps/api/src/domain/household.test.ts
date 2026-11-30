import { describe, expect, it } from 'vitest';
import { Budget } from './budget.js';
import { Category } from './category.js';
import { CivilDate, YearMonth } from './civil-date.js';
import { householdContext, personalContext } from './context.js';
import { defaultCategoriesFor } from './default-categories.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import { Household } from './household.js';
import { INVITE_TTL_MS, Invite } from './invite.js';
import { Money } from './money.js';
import { Settlement } from './settlement.js';

const t0 = new Date('2026-11-01T12:00:00Z');
const t1 = new Date('2026-11-02T12:00:00Z');
const hash = 'a'.repeat(64);

describe('Household', () => {
  it('ordem de entrada define a cor (joinOrder) e o parceiro', () => {
    const h = Household.create({ id: 'h', name: ' Casa ', ownerId: 'sandro', now: t0 }).addMember(
      'laura',
      t1,
    );
    expect(h.name).toBe('Casa');
    expect(h.joinOrderOf('sandro')).toBe(1);
    expect(h.joinOrderOf('laura')).toBe(2);
    expect(h.partnerOf('sandro')?.userId).toBe('laura');
    expect(h.members[0]?.role).toBe('owner');
  });

  it('no máximo dois membros, sem duplicar', () => {
    const h = Household.create({ id: 'h', name: 'Casa', ownerId: 'a', now: t0 });
    expect(() => h.addMember('a', t1)).toThrow(ConflictError);
    expect(() => h.addMember('b', t1).addMember('c', t1)).toThrow(ConflictError);
  });

  it('acerto vigente: primeira entrada não reinicia; pessoa nova depois de uma saída sim', () => {
    const t2 = new Date('2026-11-03T12:00:00Z');
    const t3 = new Date('2026-11-04T12:00:00Z');
    const casal = Household.create({ id: 'h', name: 'Casa', ownerId: 'laura', now: t0 }).addMember(
      'sandro',
      t1,
    );
    expect(casal.balanceEpoch).toBeNull();
    const sozinha = casal.leave('sandro', t2);
    expect(sozinha.balanceEpoch).toEqual(t2);
    // Ana não herda o que Laura lançou sozinha entre t2 e t3.
    expect(sozinha.addMember('ana', t3).balanceEpoch).toEqual(t3);
  });
});

describe('Invite', () => {
  const invite = Invite.create({
    id: 'i',
    householdId: 'h',
    invitedByUserId: 'sandro',
    tokenHash: hash,
    email: 'Laura@Exemplo.com',
    now: t0,
  });

  it('expira em 7 dias', () => {
    expect(invite.props.expiresAt.getTime() - t0.getTime()).toBe(INVITE_TTL_MS);
    expect(invite.status(new Date(t0.getTime() + INVITE_TTL_MS - 1))).toBe('pending');
    expect(invite.status(new Date(t0.getTime() + INVITE_TTL_MS))).toBe('expired');
  });

  it('uso único e restrito ao e-mail (sem diferenciar maiúsculas)', () => {
    expect(invite.isUsableBy('laura@exemplo.com', t1)).toBe(true);
    expect(invite.isUsableBy('outra@exemplo.com', t1)).toBe(false);
    const accepted = invite.accept({ userId: 'laura', email: 'laura@exemplo.com', now: t1 });
    expect(accepted.status(t1)).toBe('accepted');
    expect(() => accepted.accept({ userId: 'x', email: 'laura@exemplo.com', now: t1 })).toThrow(
      ConflictError,
    );
    expect(() => invite.accept({ userId: 'x', email: 'outra@exemplo.com', now: t1 })).toThrow(
      ForbiddenError,
    );
  });

  it('convite revogado ou expirado não é aceito', () => {
    expect(() =>
      invite.revoke(t1).accept({ userId: 'm', email: 'laura@exemplo.com', now: t1 }),
    ).toThrow(ConflictError);
    const late = new Date(t0.getTime() + INVITE_TTL_MS + 1);
    expect(() => invite.accept({ userId: 'm', email: 'laura@exemplo.com', now: late })).toThrow(
      ConflictError,
    );
  });

  it('hash precisa ser sha256 hex', () => {
    expect(() =>
      Invite.create({ id: 'i', householdId: 'h', invitedByUserId: 's', tokenHash: 'x', now: t0 }),
    ).toThrow(ValidationError);
  });
});

describe('Settlement', () => {
  const h = Household.create({ id: 'h', name: 'Casa', ownerId: 'sandro', now: t0 }).addMember(
    'laura',
    t1,
  );
  const base = {
    id: 's',
    household: h,
    fromUserId: 'laura',
    toUserId: 'sandro',
    amountCents: 10000,
    settledOn: CivilDate.parse('2026-11-24'),
    createdByUserId: 'laura',
  };

  it('acerto entre membros', () => {
    const s = Settlement.create(base);
    expect(s.amount.cents).toBe(10000);
    expect(s.props.note).toBeNull();
  });

  it('regras: membros diferentes, valor positivo, criado por membro', () => {
    expect(() => Settlement.create({ ...base, toUserId: 'laura' })).toThrow(ValidationError);
    expect(() => Settlement.create({ ...base, toUserId: 'outsider' })).toThrow(ValidationError);
    expect(() => Settlement.create({ ...base, amountCents: 0 })).toThrow(ValidationError);
    expect(() => Settlement.create({ ...base, createdByUserId: 'outsider' })).toThrow(
      ForbiddenError,
    );
  });
});

describe('Category e Budget', () => {
  it('casal só tem categorias de despesa', () => {
    expect(() =>
      Category.create({
        id: 'c',
        context: householdContext('h'),
        kind: 'income',
        systemKey: null,
        name: 'Salário',
        aliases: [],
        colorIndex: 1,
      }),
    ).toThrow(ValidationError);
    expect(defaultCategoriesFor('household').every((c) => c.kind === 'expense')).toBe(true);
    expect(defaultCategoriesFor('personal')).toHaveLength(19);
  });

  it('casa por nome, apelido ou system_key', () => {
    const c = Category.create({
      id: 'c',
      context: personalContext('u'),
      kind: 'expense',
      systemKey: 'restaurants',
      name: 'Restaurantes e delivery',
      aliases: [' iFood ', 'ifood'],
      colorIndex: 3,
    });
    expect(c.props.aliases).toEqual(['ifood']);
    expect(c.matches('IFOOD')).toBe(true);
    expect(c.matches('restaurants')).toBe(true);
    expect(c.matches('mercado')).toBe(false);
  });

  it('orçamento: alertas em 80% e 100%', () => {
    const cat = Category.create({
      id: 'c',
      context: personalContext('u'),
      kind: 'expense',
      systemKey: 'restaurants',
      name: 'Restaurantes',
      aliases: [],
      colorIndex: 3,
    });
    const b = Budget.create({
      id: 'b',
      context: personalContext('u'),
      category: cat,
      month: YearMonth.parse('2026-11'),
      amountCents: 70000,
    });
    expect(b.statusFor(Money.ofCents(55999))).toBe('ok');
    expect(b.statusFor(Money.ofCents(56000))).toBe('warning');
    expect(b.statusFor(Money.ofCents(70000))).toBe('warning');
    expect(b.statusFor(Money.ofCents(91235))).toBe('over');
    expect(() =>
      Budget.create({
        id: 'b',
        context: personalContext('outro'),
        category: cat,
        month: YearMonth.parse('2026-11'),
        amountCents: 100,
      }),
    ).toThrow(ValidationError);
  });
});
