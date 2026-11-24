import { describe, expect, it } from 'vitest';
import { GetMe } from '../../src/application/use-cases/get-me.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { NotFoundError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { InMemoryStore } from '../support/in-memory.js';

function setup() {
  const store = new InMemoryStore();
  for (const [id, name] of [
    ['sandro', 'Sandro'],
    ['laura', 'Laura'],
    ['ana', 'Ana'],
  ] as const) {
    store.users.set(id, { id, email: `${id}@exemplo.com`, displayName: name });
  }
  const casa = Household.create({
    id: 'casa',
    name: 'Casa',
    ownerId: 'sandro',
    now: new Date('2026-08-01T12:00:00Z'),
  }).addMember('laura', new Date('2026-08-02T12:00:00Z'));
  store.households.set(casa.id, casa);
  return store;
}

describe('GetMe', () => {
  it('nome da sessão e membros com ordem de entrada, do ponto de vista de quem vê', async () => {
    const store = setup();
    const me = await new GetMe(store).execute({ userId: 'laura', householdIds: ['casa'] });
    expect(me.displayName).toBe('Laura');
    expect(me.households[0]?.role).toBe('member');
    expect(
      me.households[0]?.members.map((m) => [m.displayName, m.joinOrder, m.isCurrentUser]),
    ).toEqual([
      ['Sandro', 1, false],
      ['Laura', 2, true],
    ]);
  });

  it('scope forjado com casal alheio não revela o casal', async () => {
    const store = setup();
    const me = await new GetMe(store).execute({ userId: 'ana', householdIds: ['casa'] });
    expect(me.households).toEqual([]);
  });

  it('usuário inexistente → NotFound', async () => {
    await expect(
      new GetMe(setup()).execute({ userId: 'fantasma', householdIds: [] }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('SeedDefaultCategories', () => {
  it('pessoal recebe 19; casal só as 14 de despesa; idempotente', async () => {
    const store = setup();
    const seed = new SeedDefaultCategories(store);
    const sandro = { userId: 'sandro', householdIds: ['casa'] };
    expect(await seed.execute(sandro, { kind: 'personal', ownerId: 'sandro' })).toBe(19);
    expect(await seed.execute(sandro, { kind: 'personal', ownerId: 'sandro' })).toBe(0);
    expect(await seed.execute(sandro, { kind: 'household', householdId: 'casa' })).toBe(14);
    expect(
      store.categories
        .filter((c) => c.context.kind === 'household')
        .every((c) => c.kind === 'expense'),
    ).toBe(true);
  });

  it('contexto fora do scope → NotFound (não cria nada)', async () => {
    const store = setup();
    const seed = new SeedDefaultCategories(store);
    await expect(
      seed.execute({ userId: 'ana', householdIds: [] }, { kind: 'personal', ownerId: 'sandro' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      seed.execute({ userId: 'ana', householdIds: [] }, { kind: 'household', householdId: 'casa' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(store.categories).toHaveLength(0);
  });
});
