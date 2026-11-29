import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { DeleteAccount } from '../../src/application/use-cases/account/delete-account.js';
import { UpdateProfile } from '../../src/application/use-cases/account/update-profile.js';
import { SetBudget } from '../../src/application/use-cases/budgets/set-budget.js';
import { DeleteCategory } from '../../src/application/use-cases/categories/delete-category.js';
import { UpdateCategory } from '../../src/application/use-cases/categories/update-category.js';
import { GetBudgetVsActual } from '../../src/application/use-cases/dashboard/get-budget-vs-actual.js';
import { GetConsolidatedPersonal } from '../../src/application/use-cases/dashboard/get-consolidated-personal.js';
import { GetMonthlySummary } from '../../src/application/use-cases/dashboard/get-monthly-summary.js';
import { GetUpcomingInstallments } from '../../src/application/use-cases/dashboard/get-upcoming-installments.js';
import { AcceptInvite } from '../../src/application/use-cases/households/accept-invite.js';
import { CreateHousehold } from '../../src/application/use-cases/households/create-household.js';
import { GetHouseholdBalance } from '../../src/application/use-cases/households/get-household-balance.js';
import { GetInvite } from '../../src/application/use-cases/households/get-invite.js';
import { InviteToHousehold } from '../../src/application/use-cases/households/invite-to-household.js';
import { LeaveHousehold } from '../../src/application/use-cases/households/leave-household.js';
import { RegisterSettlement } from '../../src/application/use-cases/households/register-settlement.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { AuthenticatePersonalToken } from '../../src/application/use-cases/tokens/authenticate-personal-token.js';
import { CreatePersonalToken } from '../../src/application/use-cases/tokens/create-personal-token.js';
import { RevokePersonalToken } from '../../src/application/use-cases/tokens/revoke-personal-token.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { DeleteTransaction } from '../../src/application/use-cases/transactions/delete-transaction.js';
import { ListTransactions } from '../../src/application/use-cases/transactions/list-transactions.js';
import { SearchTransactions } from '../../src/application/use-cases/transactions/search-transactions.js';
import { UpdateTransaction } from '../../src/application/use-cases/transactions/update-transaction.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { parsePersonalToken } from '../../src/domain/personal-token.js';
import { cryptoSecrets } from '../../src/infra/system.js';
import { InMemoryStore } from '../support/in-memory.js';

const clock = { now: () => new Date('2026-11-24T15:00:00Z') };
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

async function setup() {
  const store = new InMemoryStore();
  const ids = { next: store.nextId };
  for (const [id, name] of [
    ['sandro', 'Sandro'],
    ['laura', 'Laura'],
    ['ana', 'Ana'],
  ] as const) {
    store.users.set(id, { id, email: `${id}@exemplo.com`, displayName: name });
  }
  store.households.set(
    'casa',
    Household.create({
      id: 'casa',
      name: 'Casa',
      ownerId: 'sandro',
      now: new Date('2026-08-01'),
    }).addMember('laura', new Date('2026-08-02')),
  );
  const seed = new SeedDefaultCategories(store);
  for (const s of [sandro, laura, ana])
    await seed.execute(s, { kind: 'personal', ownerId: s.userId });
  await seed.execute(sandro, { kind: 'household', householdId: 'casa' });
  const cat = (owner: string, key: string) => {
    const c = store.categories.find(
      (x) =>
        x.systemKey === key &&
        (owner === 'casa'
          ? x.context.kind === 'household'
          : x.context.kind === 'personal' && x.context.ownerId === owner),
    );
    if (!c) throw new Error(key);
    return c.id;
  };
  const create = new CreateTransaction(store, ids);
  return { store, ids, cat, create };
}

const expense = (categoryId: string, amountCents: number, occurredOn = '2026-11-10') => ({
  context: 'personal' as const,
  type: 'expense' as const,
  amountCents,
  categoryId,
  occurredOn,
  description: 'x',
  bank: 'nubank' as const,
});

describe('CreateTransaction', () => {
  it('parcelado: N vinculados, resto na 1ª, último dia do mês', async () => {
    const { create, cat } = await setup();
    const out = await create.execute(sandro, {
      ...expense(cat('sandro', 'shopping'), 1_001, '2026-01-31'),
      installments: 3,
    });
    expect(out.map((v) => v.transaction.amount.cents)).toEqual([335, 333, 333]);
    expect(out.map((v) => v.transaction.props.occurredOn.toString())).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });

  it('casal: paidBy precisa ser membro; não-membro do casal → 404', async () => {
    const { create, cat } = await setup();
    const base = {
      context: 'household' as const,
      householdId: 'casa',
      type: 'expense' as const,
      amountCents: 100,
      categoryId: cat('casa', 'groceries'),
      occurredOn: '2026-11-10',
      description: 'Feira',
    };
    await expect(create.execute(sandro, { ...base, paidByUserId: 'ana' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      create.execute({ userId: 'ana', householdIds: ['casa'] }, { ...base, paidByUserId: 'ana' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    const [v] = await create.execute(sandro, { ...base, paidByUserId: 'laura' });
    expect(v?.transaction.props.paidByUserId).toBe('laura');
  });

  it('categoria de outra pessoa não existe para quem lança', async () => {
    const { create, cat } = await setup();
    await expect(
      create.execute(ana, expense(cat('sandro', 'groceries'), 100)),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('Update/Delete/List/Search', () => {
  it('editar com categoria arquivada inalterada é permitido; trocar para arquivada não', async () => {
    const { store, create, cat } = await setup();
    const [v] = await create.execute(sandro, expense(cat('sandro', 'groceries'), 100));
    const id = v?.transaction.id ?? '';
    const groceries = store.categories.find((c) => c.id === cat('sandro', 'groceries'));
    if (!groceries) throw new Error();
    await store.run(sandro, (r) => r.categories.save(sandro, groceries.archive(clock.now())));
    const update = new UpdateTransaction(store);
    expect((await update.execute(sandro, id, { amountCents: 200 })).transaction.amount.cents).toBe(
      200,
    );
    const [other] = await create.execute(sandro, expense(cat('sandro', 'health'), 100));
    await expect(
      update.execute(sandro, other?.transaction.id ?? '', { categoryId: groceries.id }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(update.execute(laura, id, { amountCents: 1 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('excluir "esta e as próximas" de um parcelamento', async () => {
    const { create, cat, store } = await setup();
    const items = await create.execute(sandro, {
      ...expense(cat('sandro', 'shopping'), 400),
      installments: 4,
    });
    const deleted = await new DeleteTransaction(store).execute(
      sandro,
      items[1]?.transaction.id ?? '',
      'following',
    );
    expect(deleted).toHaveLength(3);
    expect(store.transactions).toHaveLength(1);
  });

  it('lista com cursor e busca agrupada só do que o usuário vê', async () => {
    const { create, cat, store } = await setup();
    for (let d = 1; d <= 5; d++) {
      await create.execute(sandro, {
        ...expense(cat('sandro', 'restaurants'), 100 * d, `2026-11-0${String(d)}`),
        description: `iFood ${String(d)}`,
      });
    }
    await create.execute(laura, {
      ...expense(cat('laura', 'restaurants'), 1),
      description: 'iFood M',
    });
    const list = new ListTransactions(store);
    const p1 = await list.execute(sandro, { context: 'all', limit: 3 });
    expect(p1.items.map((v) => v.transaction.props.occurredOn.toString())).toEqual([
      '2026-11-05',
      '2026-11-04',
      '2026-11-03',
    ]);
    const p2 = await list.execute(sandro, {
      context: 'all',
      limit: 3,
      cursor: p1.nextCursor ?? undefined,
    });
    expect(p2.items).toHaveLength(2);
    expect(p2.nextCursor).toBeNull();
    const s = await new SearchTransactions(store, clock).execute(sandro, {
      query: 'ifood',
      limit: 2,
    });
    expect(s.personal.total).toBe(5);
    expect(s.personal.items).toHaveLength(2);
    expect(s.total).toBe(5);
  });
});

describe('Categorias e orçamentos', () => {
  it('renomear mantém system_key; padrão não é apagada; com lançamentos → 409', async () => {
    const { store, cat, create } = await setup();
    const renamed = await new UpdateCategory(store).execute(sandro, cat('sandro', 'groceries'), {
      name: 'Supermercado',
    });
    expect(renamed.systemKey).toBe('groceries');
    const del = new DeleteCategory(store);
    await expect(del.execute(sandro, cat('sandro', 'groceries'))).rejects.toBeInstanceOf(
      ConflictError,
    );
    const { CreateCategory } =
      await import('../../src/application/use-cases/categories/create-category.js');
    const custom = await new CreateCategory(store, { next: store.nextId }).execute(sandro, {
      context: 'personal',
      kind: 'expense',
      name: 'Bike',
      colorIndex: 2,
    });
    await create.execute(sandro, expense(custom.id, 1));
    await expect(del.execute(sandro, custom.id)).rejects.toBeInstanceOf(ConflictError);
    await expect(del.execute(laura, custom.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('CreateCategory sem cor nasce neutra (null); por pessoa (Laura e Sandro coexistem)', async () => {
    const { store } = await setup();
    const { CreateCategory } =
      await import('../../src/application/use-cases/categories/create-category.js');
    const create = new CreateCategory(store, { next: store.nextId });
    const a = await create.execute(laura, {
      context: 'personal',
      kind: 'expense',
      name: 'Card Games',
    });
    expect(a.props.colorIndex).toBeNull();
    const b = await create.execute(sandro, {
      context: 'personal',
      kind: 'expense',
      name: 'Card Games',
    });
    expect(b.context).toEqual({ kind: 'personal', ownerId: 'sandro' });
    await expect(
      create.execute(laura, { context: 'personal', kind: 'expense', name: 'card games' }),
    ).rejects.toMatchObject({ problemCode: 'category_name_taken' });
  });

  it('cor (opção C): livre normalizada; exclusiva com a paleta; trocar uma zera a outra', async () => {
    const { store } = await setup();
    const { CreateCategory } =
      await import('../../src/application/use-cases/categories/create-category.js');
    const create = new CreateCategory(store, { next: store.nextId });
    const custom = await create.execute(sandro, {
      context: 'personal',
      kind: 'expense',
      name: 'Bike',
      customColor: '#AA00FF',
    });
    expect(custom.color).toEqual({ colorIndex: null, customColor: '#aa00ff' });
    await expect(
      create.execute(sandro, {
        context: 'personal',
        kind: 'expense',
        name: 'Skate',
        colorIndex: 2,
        customColor: '#aa00ff',
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const update = new UpdateCategory(store);
    const palette = await update.execute(sandro, custom.id, { colorIndex: 15 });
    expect(palette.color).toEqual({ colorIndex: 15, customColor: null });
    const back = await update.execute(sandro, custom.id, { customColor: '#123abc' });
    expect(back.color).toEqual({ colorIndex: null, customColor: '#123abc' });
    const renamed = await update.execute(sandro, custom.id, { name: 'Bicicleta' });
    expect(renamed.color).toEqual(back.color);
    const neutral = await update.execute(sandro, custom.id, { colorIndex: null });
    expect(neutral.color).toEqual({ colorIndex: null, customColor: null });
    // Escopo: categoria de outra pessoa → não encontrada, mesmo só trocando a cor.
    await expect(
      update.execute(laura, custom.id, { customColor: '#000000' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('personalOnly: categoria do casal é recusada em renomear/apagar (canal MCP)', async () => {
    const { store, cat } = await setup();
    const casaMercado = cat('casa', 'groceries');
    await expect(
      new UpdateCategory(store).execute(sandro, casaMercado, { name: 'X' }, { personalOnly: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      new DeleteCategory(store).execute(sandro, casaMercado, { personalOnly: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // Sem a opção (tela Categorias), o membro continua podendo renomear a do casal.
    const renamed = await new UpdateCategory(store).execute(sandro, casaMercado, { name: 'Feira' });
    expect(renamed.name).toBe('Feira');
  });

  it('orçamento: upsert mantém o id; categoria de receita → 422', async () => {
    const { store, ids, cat } = await setup();
    const set = new SetBudget(store, ids);
    const a = await set.execute(sandro, {
      context: 'personal',
      categoryId: cat('sandro', 'restaurants'),
      month: '2026-11',
      amountCents: 70_000,
    });
    const b = await set.execute(sandro, {
      context: 'personal',
      categoryId: cat('sandro', 'restaurants'),
      month: '2026-11',
      amountCents: 80_000,
    });
    expect(b.budget.props.id).toBe(a.budget.props.id);
    expect(store.budgets).toHaveLength(1);
    await expect(
      set.execute(sandro, {
        context: 'personal',
        categoryId: cat('sandro', 'salary'),
        month: '2026-11',
        amountCents: 1,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('Resumos', () => {
  it('resumo: poupança null sem receita; comparação no mesmo intervalo de dias', async () => {
    const { store, create, cat } = await setup();
    await create.execute(sandro, expense(cat('sandro', 'groceries'), 1_000, '2026-11-10'));
    await create.execute(sandro, expense(cat('sandro', 'groceries'), 500, '2026-10-10'));
    await create.execute(sandro, expense(cat('sandro', 'groceries'), 9_999, '2026-10-30'));
    const s = await new GetMonthlySummary(store, clock).execute(sandro, { context: 'personal' });
    expect(s.expenseCents).toBe(1_000);
    expect(s.savingsRate).toBeNull();
    expect(s.previous.expenseCents).toBe(500);
    expect(s.change.expenseRatio).toBe(1);
    expect(s.isPartialMonth).toBe(true);
  });

  it('orçado × realizado com faixas', async () => {
    const { store, ids, create, cat } = await setup();
    await new SetBudget(store, ids).execute(sandro, {
      context: 'personal',
      categoryId: cat('sandro', 'restaurants'),
      month: '2026-11',
      amountCents: 1_000,
    });
    await create.execute(sandro, expense(cat('sandro', 'restaurants'), 850));
    const r = await new GetBudgetVsActual(store, clock).execute(sandro, { context: 'personal' });
    expect(r.items[0]).toMatchObject({ spentCents: 850, remainingCents: 150, status: 'warning' });
  });

  it('consolidado: pessoal + parte do casal (ímpar com quem pagou), agrupado por system_key', async () => {
    const { store, create, cat } = await setup();
    await create.execute(sandro, expense(cat('sandro', 'groceries'), 1_000));
    await create.execute(laura, expense(cat('laura', 'groceries'), 7_777));
    const household = {
      context: 'household' as const,
      householdId: 'casa',
      type: 'expense' as const,
      categoryId: cat('casa', 'groceries'),
      occurredOn: '2026-11-10',
      description: 'Mercado',
    };
    await create.execute(sandro, { ...household, amountCents: 1_001, paidByUserId: 'sandro' });
    await create.execute(sandro, { ...household, amountCents: 301, paidByUserId: 'laura' });
    const r = await new GetConsolidatedPersonal(store, clock).execute(sandro, {});
    expect(r.personalExpenseCents).toBe(1_000);
    expect(r.householdShareCents).toBe(501 + 150);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ key: 'groceries', totalCents: 1_651, name: 'Mercado' });
  });
});

describe('Casal: saldo, acertos, convite, sair', () => {
  async function owed() {
    const ctx = await setup();
    await ctx.create.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents: 30_001,
      categoryId: ctx.cat('casa', 'groceries'),
      occurredOn: '2026-11-10',
      description: 'Mercado',
      paidByUserId: 'sandro',
    });
    return ctx;
  }

  it('saldo do ponto de vista de quem vê; acerto zera', async () => {
    const { store, ids } = await owed();
    const balance = new GetHouseholdBalance(store, clock);
    expect(await balance.execute(laura, 'casa')).toMatchObject({
      status: 'owed',
      debtorUserId: 'laura',
      amountCents: 15_000,
      viewerRole: 'debtor',
    });
    await new RegisterSettlement(store, ids).execute(laura, 'casa', {
      fromUserId: 'laura',
      toUserId: 'sandro',
      amountCents: 15_000,
      settledOn: '2026-11-24',
    });
    expect((await balance.execute(sandro, 'casa')).status).toBe('settled');
    await expect(balance.execute(ana, 'casa')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sair com saldo pendente → 409 com valor/direção; zerado → arquiva participação', async () => {
    const { store, ids } = await owed();
    const leave = new LeaveHousehold(store, clock);
    const err = await leave.execute(laura, 'casa').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).meta).toMatchObject({
      amountCents: 15_000,
      direction: 'you_owe',
    });
    await new RegisterSettlement(store, ids).execute(laura, 'casa', {
      fromUserId: 'laura',
      toUserId: 'sandro',
      amountCents: 15_000,
      settledOn: '2026-11-24',
    });
    expect(await leave.execute(laura, 'casa')).toEqual({ archived: false });
    const h = store.households.get('casa');
    expect(h?.isMember('laura')).toBe(false);
    expect(h?.isFormerMember('laura')).toBe(true);
    expect(h?.joinOrderOf('laura')).toBe(2);
    expect(await leave.execute(sandro, 'casa')).toEqual({ archived: true });
  });

  it('convite: token só uma vez, hash guardado, uso único; ex-membro não volta', async () => {
    const { store, ids } = await setup();
    const created = await new CreateHousehold(store, ids, clock).execute(ana, { name: 'Solo' });
    const anaScope = { userId: 'ana', householdIds: [created.household.id] };
    const inv = await new InviteToHousehold(store, ids, clock, cryptoSecrets).execute(
      anaScope,
      created.household.id,
      {},
    );
    expect(inv.invite.props.tokenHash).toBe(cryptoSecrets.sha256Hex(inv.token));
    const preview = await new GetInvite(store, clock, cryptoSecrets).execute(inv.token);
    expect(preview).toMatchObject({
      status: 'pending',
      householdName: 'Solo',
      invitedByName: 'Ana',
    });
    store.users.set('bia', { id: 'bia', email: 'bia@exemplo.com', displayName: 'Bia' });
    const accept = new AcceptInvite(store, clock, cryptoSecrets);
    await accept.execute({ userId: 'bia', householdIds: [] }, { token: inv.token });
    await expect(
      accept.execute({ userId: 'sandro', householdIds: [] }, { token: inv.token }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      new GetInvite(store, clock, cryptoSecrets).execute('inexistente'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('GetUpcomingInstallments', () => {
  it('só parcelas depois de hoje: 6 itens por data, até 12 meses, total de todas', async () => {
    const { create, cat, store } = await setup();
    // 20x a partir de 24/10 (hoje = 24/11): futuras = 25/12/2026 … 24/05/2028 → parcelas 3..20.
    await create.execute(sandro, {
      ...expense(cat('sandro', 'shopping'), 20_005, '2026-10-24'),
      description: 'Notebook',
      installments: 20,
    });
    // Outro parcelamento intercalado + despesa avulsa futura (não é parcela) + receita.
    await create.execute(sandro, {
      ...expense(cat('sandro', 'health'), 300, '2026-12-01'),
      description: 'Dentista',
      installments: 3,
    });
    await create.execute(sandro, expense(cat('sandro', 'health'), 999, '2026-12-20'));
    const r = await new GetUpcomingInstallments(store, clock).execute(sandro, {
      context: 'personal',
    });
    expect(r.items.map((t) => t.props.occurredOn.toString())).toEqual([
      '2026-12-01',
      '2026-12-24',
      '2027-01-01',
      '2027-01-24',
      '2027-02-01',
      '2027-02-24',
    ]);
    expect(r.items[1]?.props.installment).toMatchObject({ number: 3, total: 20 });
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toEqual({ month: '2026-12', totalCents: 1_000 + 100 });
    // 18 parcelas de 1.000 (a 1ª, com o resto, é passada) + 3 de 100.
    expect(r.totalCents).toBe(18 * 1_000 + 300);
  });

  it('pessoal de outra pessoa nunca aparece; casal só para membros', async () => {
    const { create, cat, store } = await setup();
    await create.execute(laura, {
      ...expense(cat('laura', 'shopping'), 600, '2026-12-05'),
      installments: 3,
    });
    await create.execute(laura, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents: 400,
      categoryId: cat('casa', 'groceries'),
      occurredOn: '2026-12-10',
      description: 'Geladeira',
      paidByUserId: 'laura',
      installments: 2,
    });
    const uc = new GetUpcomingInstallments(store, clock);
    expect((await uc.execute(sandro, { context: 'personal' })).totalCents).toBe(0);
    const hh = await uc.execute(sandro, { context: 'household', householdId: 'casa' });
    expect(hh.totalCents).toBe(400);
    expect(hh.items).toHaveLength(2);
    await expect(
      uc.execute(ana, { context: 'household', householdId: 'casa' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('Conta e tokens', () => {
  it('perfil: nome e dica do painel (hora do Clock, mantém a 1ª), ao menos um campo', async () => {
    const { store } = await setup();
    let now = new Date('2026-11-24T15:00:00Z');
    const update = new UpdateProfile(store, { now: () => now });
    await expect(update.execute(sandro, {})).rejects.toBeInstanceOf(ValidationError);
    await expect(update.execute(sandro, { displayName: '  ' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await update.execute(sandro, { dashboardHintDismissed: true });
    now = new Date('2026-11-25T15:00:00Z');
    await update.execute(sandro, { displayName: ' Sandrão ', dashboardHintDismissed: true });
    const profile = await store.run(sandro, (r) => r.users.findProfile(sandro));
    expect(profile).toMatchObject({
      displayName: 'Sandrão',
      dashboardHintDismissedAt: new Date('2026-11-24T15:00:00Z'),
    });
    expect(store.users.get('laura')?.dashboardHintDismissedAt ?? null).toBeNull();
  });

  it('excluir conta: e-mail confere e sem casal ativo', async () => {
    const { store } = await setup();
    const del = new DeleteAccount(store, clock);
    await expect(del.execute(ana, { confirmEmail: 'x@y.com' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(del.execute(laura, { confirmEmail: 'laura@exemplo.com' })).rejects.toBeInstanceOf(
      ConflictError,
    );
    await del.execute(ana, { confirmEmail: ' ANA@exemplo.com ' });
    expect(store.users.get('ana')).toMatchObject({ displayName: 'Ex-membro', deleted: true });
    expect(
      store.categories.some((c) => c.context.kind === 'personal' && c.context.ownerId === 'ana'),
    ).toBe(false);
  });

  it('token: formato, autenticação em tempo constante, revogação', async () => {
    const { store, ids } = await setup();
    const { token, secret } = await new CreatePersonalToken(
      store,
      ids,
      clock,
      cryptoSecrets,
    ).execute(sandro, { name: 'Claude', scopes: ['read'] });
    expect(parsePersonalToken(secret)?.prefix).toBe(token.props.prefix);
    const lookup = {
      findByPrefix: (p: string) =>
        Promise.resolve(store.tokens.find((t) => t.props.prefix === p) ?? null),
      touch: () => Promise.resolve(),
    };
    const auth = new AuthenticatePersonalToken(lookup, clock, cryptoSecrets);
    expect(await auth.execute(secret)).toMatchObject({ userId: 'sandro', scopes: ['read'] });
    expect(await auth.execute(`${secret.slice(0, -1)}x`)).toBeNull();
    expect(await auth.execute('fin_pat_curto')).toBeNull();
    await new RevokePersonalToken(store, clock).execute(sandro, token.props.id);
    expect(await auth.execute(secret)).toBeNull();
    await expect(
      new RevokePersonalToken(store, clock).execute(laura, token.props.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('domínio: Transaction.revise e Household.leave', () => {
  it('ex-membro continua como paid_by do histórico, mas não em edição nova', async () => {
    const { store, create, cat } = await setup();
    const [v] = await create.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents: 100,
      categoryId: cat('casa', 'groceries'),
      occurredOn: '2026-11-10',
      description: 'x',
      paidByUserId: 'laura',
    });
    const t = v?.transaction;
    if (!t) throw new Error();
    const left = store.households.get('casa')?.leave('laura', clock.now());
    const category = store.categories.find((c) => c.id === t.categoryId);
    if (!left || !category) throw new Error();
    expect(t.revise({ amountCents: 200 }, { category, household: left }).amount.cents).toBe(200);
    expect(() => t.revise({ paidByUserId: 'ana' }, { category, household: left })).toThrow(
      ValidationError,
    );
    // Reentrada: mesma participação reativada (cor/ordem originais) e acerto recomeça.
    const back = left.addMember('laura', new Date('2026-12-01T00:00:00Z'));
    expect(back.isMember('laura')).toBe(true);
    expect(back.joinOrderOf('laura')).toBe(2);
    expect(back.balanceEpoch?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(() => back.addMember('laura', clock.now())).toThrow(ConflictError);
    expect(() => left.leave('laura', clock.now())).toThrow(ConflictError);
    expect(() =>
      Household.create({ id: 'h', name: 'H', ownerId: 'a', now: clock.now() }).leave(
        'b',
        clock.now(),
      ),
    ).toThrow(ConflictError);
    // Ex-membro não registra acerto (domínio: só membros ativos).
    await expect(
      new RegisterSettlement(store, { next: store.nextId }).execute(sandro, 'casa', {
        fromUserId: 'sandro',
        toUserId: 'laura',
        amountCents: 1,
        settledOn: '2026-11-24',
      }),
    ).resolves.toBeDefined(); // ainda ativa neste store (o `leave` acima não foi persistido)
    store.households.set('casa', left);
    await expect(
      new RegisterSettlement(store, { next: store.nextId }).execute(sandro, 'casa', {
        fromUserId: 'sandro',
        toUserId: 'laura',
        amountCents: 1,
        settledOn: '2026-11-24',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      new RegisterSettlement(store, { next: store.nextId }).execute(laura, 'casa', {
        fromUserId: 'laura',
        toUserId: 'sandro',
        amountCents: 1,
        settledOn: '2026-11-24',
      }),
    ).rejects.toSatisfy((e) => e instanceof NotFoundError || e instanceof ForbiddenError);
  });
});
