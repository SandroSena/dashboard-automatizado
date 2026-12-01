import type { AccessScope } from '../../src/application/access-scope.js';
import type {
  BalanceTotals,
  DashboardQueries,
  HouseholdWithNames,
  InstallmentPurchaseFilter,
  InviteFlowRepositories,
  ScopedRepositories,
  StoredLayout,
  TransactionFilter,
  UnitOfWork,
  UserProfile,
} from '../../src/application/ports/repositories.js';
import type { Avatar } from '../../src/domain/avatar.js';
import { Budget } from '../../src/domain/budget.js';
import { Category } from '../../src/domain/category.js';
import type { CivilDate, Period } from '../../src/domain/civil-date.js';
import { sameContext, type FinancialContext } from '../../src/domain/context.js';
import { ConflictError } from '../../src/domain/errors.js';
import type { Household } from '../../src/domain/household.js';
import type { Invite } from '../../src/domain/invite.js';
import { Money } from '../../src/domain/money.js';
import { PersonalToken } from '../../src/domain/personal-token.js';
import type { RecurringExpense } from '../../src/domain/recurring-expense.js';
import type { Settlement } from '../../src/domain/settlement.js';
import type { StartingBalance } from '../../src/domain/starting-balance.js';
import type { Bank, Transaction } from '../../src/domain/transaction.js';

const inPeriod = (t: Transaction, p: Period): boolean => p.contains(t.props.occurredOn);

/**
 * Repositórios em memória que respeitam o scope (como a implementação real + RLS): o que
 * está fora do scope simplesmente não existe.
 */
export class InMemoryStore implements UnitOfWork {
  readonly users = new Map<
    string,
    Omit<UserProfile, 'dashboardHintDismissedAt' | 'avatarUpdatedAt'> & {
      dashboardHintDismissedAt?: Date | null;
      deleted?: boolean;
    }
  >();
  readonly households = new Map<string, Household>();
  readonly categories: Category[] = [];
  transactions: Transaction[] = [];
  recurring: RecurringExpense[] = [];
  budgets: Budget[] = [];
  settlements: Settlement[] = [];
  readonly invites = new Map<string, Invite>();
  readonly layouts = new Map<string, StoredLayout>();
  readonly tokens: PersonalToken[] = [];
  /** Ponto de partida por usuário (ADR 0028). */
  readonly startingBalances = new Map<string, StartingBalance>();
  /** Foto de perfil por usuário (migração 0015). */
  readonly avatars = new Map<string, Avatar>();
  /** Momento de criação (para o acerto vigente — `created_at` no banco). */
  readonly createdAt = new Map<string, Date>();
  now = new Date('2026-11-24T15:00:00Z');
  private seq = 0;

  nextId = (): string => `id-${String(++this.seq).padStart(4, '0')}`;

  run<T>(scope: AccessScope, work: (repos: ScopedRepositories) => Promise<T>): Promise<T> {
    return work(this.repos(scope));
  }

  runInvite<T>(
    input: { tokenHash: string; userId?: string },
    work: (repos: InviteFlowRepositories) => Promise<T>,
  ): Promise<T> {
    const invite = [...this.invites.values()].find((i) => i.props.tokenHash === input.tokenHash);
    const flow: InviteFlowRepositories = {
      findInvite: () => Promise.resolve(invite ?? null),
      findUserEmail: (userId) => {
        const u = this.users.get(userId);
        return Promise.resolve(u && !u.deleted ? u.email : null);
      },
      previewNames: (i) => {
        const h = this.households.get(i.householdId);
        return Promise.resolve(
          h && !h.archivedAt
            ? {
                householdName: h.name,
                invitedByName: this.users.get(i.props.invitedByUserId)?.displayName ?? '',
              }
            : null,
        );
      },
      findHousehold: (id) =>
        Promise.resolve(invite?.householdId === id ? (this.households.get(id) ?? null) : null),
      markAccepted: (i) => {
        const current = this.invites.get(i.id);
        if (!current || current.props.acceptedAt) return Promise.resolve(false);
        this.invites.set(i.id, i);
        return Promise.resolve(true);
      },
      join: (householdId, userId) => {
        const at = this.now;
        const h = this.households.get(householdId);
        if (!h) return Promise.reject(new Error('casal'));
        if (!input.userId || input.userId !== userId) return Promise.reject(new Error('rls'));
        this.households.set(householdId, h.addMember(userId, at));
        return Promise.resolve();
      },
      rejoin: (householdId, userId) => {
        const at = this.now;
        const h = this.households.get(householdId);
        if (!h) return Promise.reject(new Error('casal'));
        if (!input.userId || input.userId !== userId) return Promise.reject(new Error('rls'));
        this.households.set(householdId, h.addMember(userId, at));
        return Promise.resolve();
      },
    };
    return work(flow);
  }

  private visibleHouseholds(scope: AccessScope): Household[] {
    return [...this.households.values()].filter(
      (h) => scope.householdIds.includes(h.id) && h.isMember(scope.userId) && !h.archivedAt,
    );
  }

  private repos(scope: AccessScope): ScopedRepositories {
    const visible = (): Household[] => this.visibleHouseholds(scope);
    const inContext = (c: FinancialContext): boolean =>
      c.kind === 'personal'
        ? c.ownerId === scope.userId
        : visible().some((h) => h.id === c.householdId);
    const assertCtx = (c: FinancialContext): void => {
      if (!inContext(c)) throw new Error('fora do scope');
    };
    const visibleTx = (): Transaction[] => this.transactions.filter((t) => inContext(t.context));
    const visibleRec = (): RecurringExpense[] => this.recurring.filter((x) => inContext(x.context));
    const filterTx = (f: Omit<TransactionFilter, 'limit'>): Transaction[] =>
      visibleTx()
        .filter((t) => !f.context || sameContext(t.context, f.context))
        .filter((t) => !f.from || !t.props.occurredOn.isBefore(f.from))
        .filter((t) => !f.to || !t.props.occurredOn.isAfter(f.to))
        .filter((t) => !f.categoryId || t.categoryId === f.categoryId)
        .filter((t) => !f.type || t.props.type === f.type)
        .filter((t) => !f.paymentMethod || t.props.paymentMethod === f.paymentMethod)
        .filter((t) => !f.bank || (t.isHousehold ? false : (t.props.bank ?? 'none') === f.bank))
        .filter((t) => !f.paidByUserId || t.props.paidByUserId === f.paidByUserId)
        .filter(
          (t) => !f.search || t.props.description.toLowerCase().includes(f.search.toLowerCase()),
        )
        .filter((t) => !f.installmentsOnly || t.props.installment !== null)
        .filter((t) => !f.recurringId || t.props.recurrence?.recurringId === f.recurringId)
        .sort((a, b) => b.props.occurredOn.compare(a.props.occurredOn) || (a.id < b.id ? 1 : -1))
        .filter((t) => {
          if (!f.cursor) return true;
          const c = t.props.occurredOn.compare(f.cursor.occurredOn);
          return c < 0 || (c === 0 && t.id < f.cursor.id);
        });
    /** Compras (grupos) que batem com o filtro, como a consulta agrupada do Postgres. */
    const purchaseGroups = (f: InstallmentPurchaseFilter) => {
      const groups = new Map<string, Transaction[]>();
      for (const t of visibleTx()) {
        const g = t.props.installment?.groupId;
        if (!g || (f.context && !sameContext(t.context, f.context))) continue;
        groups.set(g, [...(groups.get(g) ?? []), t]);
      }
      const within = (t: Transaction) =>
        (!f.from || !t.props.occurredOn.isBefore(f.from)) &&
        (!f.to || !t.props.occurredOn.isAfter(f.to));
      const hasPeriod = Boolean(f.from ?? f.to);
      return [...groups]
        .map(([groupId, list]) => {
          const sorted = [...list].sort(
            (a, b) => (a.props.installment?.number ?? 0) - (b.props.installment?.number ?? 0),
          );
          const ref = sorted[0] as Transaction;
          const inPeriodList = sorted.filter(within);
          const sortDate = hasPeriod
            ? inPeriodList.reduce(
                (m, t) => (t.props.occurredOn.isAfter(m) ? t.props.occurredOn : m),
                inPeriodList[0]?.props.occurredOn ?? ref.props.occurredOn,
              )
            : ref.props.occurredOn;
          return { groupId, list: sorted, ref, inPeriodList, sortDate };
        })
        .filter((g) => !hasPeriod || g.inPeriodList.length > 0)
        .filter((g) => !f.categoryId || g.ref.categoryId === f.categoryId)
        .filter((g) => !f.type || g.ref.props.type === f.type)
        .filter((g) => !f.paymentMethod || g.ref.props.paymentMethod === f.paymentMethod)
        .filter(
          (g) => !f.bank || (g.ref.isHousehold ? false : (g.ref.props.bank ?? 'none') === f.bank),
        )
        .filter(
          (g) =>
            !f.search || g.ref.props.description.toLowerCase().includes(f.search.toLowerCase()),
        )
        .sort((a, b) => b.sortDate.compare(a.sortDate) || (a.groupId < b.groupId ? 1 : -1));
    };
    /** Busca agrupada: uma entrada por compra (ou lançamento avulso). */
    const searchHits = (context: FinancialContext, search: string, today?: CivilDate) => {
      const groups = new Map<string, Transaction[]>();
      for (const t of filterTx({ context, search })) {
        const key = t.props.installment?.groupId ?? t.id;
        groups.set(key, [...(groups.get(key) ?? []), t]);
      }
      return [...groups.values()]
        .flatMap((list) => {
          // list já vem por data desc, id desc.
          const past = today ? list.find((t) => !t.props.occurredOn.isAfter(today)) : undefined;
          const rep = past ?? list.at(-1);
          return rep ? [{ transaction: rep, matchedCount: list.length }] : [];
        })
        .sort(
          (a, b) =>
            b.transaction.props.occurredOn.compare(a.transaction.props.occurredOn) ||
            (a.transaction.id < b.transaction.id ? 1 : -1),
        );
    };
    const entry = (h: Household): HouseholdWithNames => ({
      household: h,
      displayNames: new Map(
        h.members.map((m) => [m.userId, this.users.get(m.userId)?.displayName ?? '']),
      ),
      avatarVersions: new Map(
        h.activeMembers.flatMap((m) => {
          const a = this.avatars.get(m.userId);
          return a ? [[m.userId, a.props.updatedAt] as const] : [];
        }),
      ),
    });
    const expensesIn = (context: FinancialContext, period: Period) =>
      visibleTx().filter(
        (t) => sameContext(t.context, context) && t.props.type === 'expense' && inPeriod(t, period),
      );

    const upcoming = (context: FinancialContext, after: CivilDate) =>
      visibleTx()
        .filter(
          (t) =>
            sameContext(t.context, context) &&
            t.props.type === 'expense' &&
            t.props.installment !== null &&
            t.props.occurredOn.isAfter(after),
        )
        .sort(
          (a, b) =>
            a.props.occurredOn.compare(b.props.occurredOn) ||
            (a.props.installment?.number ?? 0) - (b.props.installment?.number ?? 0) ||
            (a.id < b.id ? -1 : 1),
        );

    const queries: DashboardQueries = {
      dateRange: (_s, context) => {
        if (context) assertCtx(context);
        const dates = visibleTx()
          .filter((t) => !context || sameContext(t.context, context))
          .map((t) => t.props.occurredOn)
          .sort((a, b) => a.compare(b));
        return Promise.resolve({ first: dates[0] ?? null, last: dates.at(-1) ?? null });
      },
      recurringExpenseCount: (_s, context, period) => {
        assertCtx(context);
        return Promise.resolve(
          visibleTx().filter(
            (t) =>
              sameContext(t.context, context) &&
              inPeriod(t, period) &&
              t.props.type === 'expense' &&
              Boolean(t.props.recurrence),
          ).length,
        );
      },
      totals: (_s, context, period) => {
        assertCtx(context);
        const rows = visibleTx().filter(
          (t) => sameContext(t.context, context) && inPeriod(t, period),
        );
        const sum = (type: string) =>
          rows.filter((t) => t.props.type === type).reduce((s, t) => s + t.amount.cents, 0);
        const count = (type: string) => rows.filter((t) => t.props.type === type).length;
        return Promise.resolve({
          incomeCents: sum('income'),
          expenseCents: sum('expense'),
          incomeCount: count('income'),
          expenseCount: count('expense'),
        });
      },
      dailyTotals: (_s, context, period) => {
        assertCtx(context);
        const map = new Map<
          string,
          {
            date: string;
            paidByUserId: string | null;
            incomeCents: number;
            expenseCents: number;
            count: number;
          }
        >();
        for (const t of visibleTx()) {
          if (!sameContext(t.context, context) || !inPeriod(t, period)) continue;
          const date = t.props.occurredOn.toString();
          const payer = t.props.paidByUserId;
          const key = `${date}|${payer ?? ''}`;
          const g = map.get(key) ?? {
            date,
            paidByUserId: payer,
            incomeCents: 0,
            expenseCents: 0,
            count: 0,
          };
          if (t.props.type === 'income') g.incomeCents += t.amount.cents;
          else g.expenseCents += t.amount.cents;
          g.count += 1;
          map.set(key, g);
        }
        return Promise.resolve([...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1)));
      },
      spendingByCategory: (_s, context, period) => {
        assertCtx(context);
        const map = new Map<string, { totalCents: number; count: number }>();
        for (const t of expensesIn(context, period)) {
          const g = map.get(t.categoryId) ?? { totalCents: 0, count: 0 };
          map.set(t.categoryId, { totalCents: g.totalCents + t.amount.cents, count: g.count + 1 });
        }
        return Promise.resolve([...map].map(([categoryId, g]) => ({ categoryId, ...g })));
      },
      spendingByBank: (_s, context, period) => {
        assertCtx(context);
        const map = new Map<Bank | null, { totalCents: number; count: number }>();
        for (const t of expensesIn(context, period)) {
          const g = map.get(t.props.bank) ?? { totalCents: 0, count: 0 };
          map.set(t.props.bank, { totalCents: g.totalCents + t.amount.cents, count: g.count + 1 });
        }
        return Promise.resolve([...map].map(([bank, g]) => ({ bank, ...g })));
      },
      monthlyTotals: (_s, context, period, categoryId) => {
        assertCtx(context);
        const map = new Map<string, { incomeCents: number; expenseCents: number }>();
        for (const t of visibleTx()) {
          if (!sameContext(t.context, context) || !inPeriod(t, period)) continue;
          if (categoryId && t.categoryId !== categoryId) continue;
          const m = t.props.occurredOn.yearMonth.toString();
          const g = map.get(m) ?? { incomeCents: 0, expenseCents: 0 };
          if (t.props.type === 'income') g.incomeCents += t.amount.cents;
          else g.expenseCents += t.amount.cents;
          map.set(m, g);
        }
        return Promise.resolve([...map].map(([month, g]) => ({ month, ...g })));
      },
      topExpenses: (_s, context, period, limit) => {
        assertCtx(context);
        return Promise.resolve(
          expensesIn(context, period)
            .sort((a, b) => b.amount.cents - a.amount.cents)
            .slice(0, limit),
        );
      },
      upcomingInstallmentsByMonth: (_s, context, after) => {
        assertCtx(context);
        const map = new Map<string, number>();
        for (const t of upcoming(context, after)) {
          const m = t.props.occurredOn.yearMonth.toString();
          map.set(m, (map.get(m) ?? 0) + t.amount.cents);
        }
        return Promise.resolve(
          [...map]
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([month, totalCents]) => ({ month, totalCents })),
        );
      },
      upcomingInstallments: (_s, context, after, limit) => {
        assertCtx(context);
        return Promise.resolve(upcoming(context, after).slice(0, limit));
      },
      householdShares: (_s, ids, period) => {
        const map = new Map<string, number>();
        for (const id of ids.filter((x) => scope.householdIds.includes(x))) {
          for (const t of expensesIn({ kind: 'household', householdId: id }, period)) {
            const key = `${id}|${t.categoryId}`;
            map.set(key, (map.get(key) ?? 0) + t.shareOf(scope.userId).cents);
          }
        }
        return Promise.resolve(
          [...map].map(([key, shareCents]) => {
            const [householdId = '', categoryId = ''] = key.split('|');
            return { householdId, categoryId, shareCents };
          }),
        );
      },
      balanceTotals: (_s, householdId, since, until): Promise<BalanceTotals> => {
        const after = (id: string): boolean =>
          !since || (this.createdAt.get(id)?.getTime() ?? 0) > since.getTime();
        const paidByPayer = new Map<string, Money>();
        const advancedByPayer = new Map<string, Money>();
        for (const t of visibleTx()) {
          if (t.context.kind !== 'household' || t.context.householdId !== householdId) continue;
          if (!after(t.id) || !t.props.paidByUserId) continue;
          if (t.props.occurredOn.isAfter(until)) continue;
          const p = t.props.paidByUserId;
          paidByPayer.set(p, (paidByPayer.get(p) ?? Money.ZERO).add(t.amount));
          advancedByPayer.set(
            p,
            (advancedByPayer.get(p) ?? Money.ZERO).add(t.amount.splitHalf().otherShare),
          );
        }
        const settlements = this.settlements
          .filter(
            (s) =>
              s.props.householdId === householdId &&
              after(s.props.id) &&
              !s.props.settledOn.isAfter(until),
          )
          .map((s) => ({
            fromUserId: s.props.fromUserId,
            toUserId: s.props.toUserId,
            amount: s.amount,
          }));
        return Promise.resolve({ paidByPayer, advancedByPayer, settlements });
      },
      futureHouseholdExpenses: (_s, householdId, after) => {
        const groups = new Map<string, Transaction[]>();
        for (const t of visibleTx()) {
          if (t.context.kind !== 'household' || t.context.householdId !== householdId) continue;
          if (!t.props.occurredOn.isAfter(after)) continue;
          const key = t.props.installment?.groupId ?? t.id;
          groups.set(key, [...(groups.get(key) ?? []), t]);
        }
        return Promise.resolve(
          [...groups.values()]
            .map((list) => {
              const sorted = [...list].sort((a, b) =>
                a.props.occurredOn.compare(b.props.occurredOn),
              );
              const first = sorted[0] as Transaction;
              const last = sorted.at(-1) as Transaction;
              return {
                installmentGroupId: first.props.installment?.groupId ?? null,
                transactionId: first.id,
                description: first.props.description,
                paidByUserId: first.props.paidByUserId ?? '',
                count: sorted.length,
                totalCents: sorted.reduce((s, t) => s + t.amount.cents, 0),
                nextDate: first.props.occurredOn,
                lastDate: last.props.occurredOn,
              };
            })
            .sort((a, b) => a.nextDate.compare(b.nextDate)),
        );
      },
      spendingByMember: (_s, householdId, period, categoryId) => {
        const map = new Map<string, { totalCents: number; count: number }>();
        for (const t of expensesIn({ kind: 'household', householdId }, period)) {
          if (categoryId && t.categoryId !== categoryId) continue;
          const key = `${t.props.occurredOn.yearMonth.toString()}|${t.categoryId}|${t.props.paidByUserId ?? ''}`;
          const g = map.get(key) ?? { totalCents: 0, count: 0 };
          map.set(key, { totalCents: g.totalCents + t.amount.cents, count: g.count + 1 });
        }
        return Promise.resolve(
          [...map].map(([key, g]) => {
            const [month = '', cat = '', paidByUserId = ''] = key.split('|');
            return { month, categoryId: cat, paidByUserId, ...g };
          }),
        );
      },
    };

    const layoutKey = (c: FinancialContext): string =>
      `${scope.userId}|${c.kind === 'personal' ? 'personal' : c.householdId}`;

    return {
      users: {
        findProfile: () => {
          const u = this.users.get(scope.userId);
          return Promise.resolve(
            u && !u.deleted
              ? {
                  ...u,
                  dashboardHintDismissedAt: u.dashboardHintDismissedAt ?? null,
                  avatarUpdatedAt: this.avatars.get(scope.userId)?.props.updatedAt ?? null,
                }
              : null,
          );
        },
        updateProfile: (_s, changes) => {
          const u = this.users.get(scope.userId);
          if (u && !u.deleted) {
            this.users.set(scope.userId, {
              ...u,
              ...(changes.displayName !== undefined ? { displayName: changes.displayName } : {}),
              ...(changes.dashboardHintDismissedAt
                ? {
                    dashboardHintDismissedAt:
                      u.dashboardHintDismissedAt ?? changes.dashboardHintDismissedAt,
                  }
                : {}),
            });
          }
          return Promise.resolve();
        },
      },
      households: {
        listForScope: () => Promise.resolve(visible().map(entry)),
        findById: (_s, id) => Promise.resolve(visible().find((h) => h.id === id) ?? null),
        findWithNames: (s, id) => {
          const h = this.visibleHouseholds(s).find((x) => x.id === id);
          return Promise.resolve(h ? entry(h) : null);
        },
        create: (_s, h) => {
          this.households.set(h.id, h);
          return Promise.resolve();
        },
        saveLeave: (_s, h, userId) => {
          if (userId !== scope.userId) return Promise.reject(new Error('rls'));
          this.households.set(h.id, h);
          return Promise.resolve();
        },
      },
      categories: {
        insertDefaults: (s, context, defaults) => {
          if (
            context.kind === 'household'
              ? !s.householdIds.includes(context.householdId)
              : context.ownerId !== s.userId
          ) {
            return Promise.reject(new Error('fora do scope'));
          }
          let created = 0;
          for (const d of defaults) {
            const exists = this.categories.some(
              (c) => c.props.systemKey === d.systemKey && c.belongsTo(context),
            );
            if (exists) continue;
            this.categories.push(
              Category.create({ id: this.nextId(), context, ...d, aliases: [...d.aliases] }),
            );
            created++;
          }
          return Promise.resolve(created);
        },
        listByContext: (_s, context) =>
          Promise.resolve(
            inContext(context) ? this.categories.filter((c) => c.belongsTo(context)) : [],
          ),
        listForScope: () => Promise.resolve(this.categories.filter((c) => inContext(c.context))),
        findById: (_s, id) =>
          Promise.resolve(this.categories.find((c) => c.id === id && inContext(c.context)) ?? null),
        insert: (_s, category) => {
          assertCtx(category.context);
          const dup = this.categories.some(
            (c) =>
              c.belongsTo(category.context) &&
              !c.isArchived &&
              c.kind === category.kind &&
              c.name.toLowerCase() === category.name.toLowerCase(),
          );
          if (dup) {
            return Promise.reject(new ConflictError('Já existe', undefined, 'category_name_taken'));
          }
          this.categories.push(category);
          return Promise.resolve();
        },
        save: (_s, category) => {
          const i = this.categories.findIndex((c) => c.id === category.id);
          if (i >= 0) this.categories[i] = category;
          return Promise.resolve();
        },
        delete: (_s, id) => {
          const i = this.categories.findIndex((c) => c.id === id && inContext(c.context));
          if (i < 0) return Promise.resolve(false);
          this.categories.splice(i, 1);
          return Promise.resolve(true);
        },
        hasTransactions: (_s, id) => Promise.resolve(visibleTx().some((t) => t.categoryId === id)),
        hasRecurring: (_s, id) =>
          Promise.resolve(visibleRec().some((x) => x.props.categoryId === id)),
      },
      transactions: {
        insertMany: (_s, list) => {
          for (const t of list) {
            assertCtx(t.context);
            this.createdAt.set(t.id, this.now);
          }
          this.transactions.push(...list);
          return Promise.resolve();
        },
        insertGenerated: (_s, list) => {
          const inserted: string[] = [];
          for (const t of list) {
            assertCtx(t.context);
            const rec = t.props.recurrence;
            if (!rec) return Promise.reject(new Error('sem recorrente'));
            if (t.props.createdByUserId !== scope.userId) return Promise.reject(new Error('rls'));
            // UNIQUE(recurring_id, recurring_month): inclusive de lançamentos já apagados não
            // há memória aqui (como no banco) — quem lembra é o cursor do recorrente.
            const dup = this.transactions.some(
              (x) =>
                x.props.recurrence?.recurringId === rec.recurringId &&
                x.props.recurrence.month.equals(rec.month),
            );
            if (dup) continue;
            this.createdAt.set(t.id, this.now);
            this.transactions.push(t);
            inserted.push(t.id);
          }
          return Promise.resolve(inserted);
        },
        findById: (_s, id) => Promise.resolve(visibleTx().find((t) => t.id === id) ?? null),
        update: (_s, t) => {
          assertCtx(t.context);
          this.transactions = this.transactions.map((x) => (x.id === t.id ? t : x));
          return Promise.resolve();
        },
        deleteMany: (_s, ids) => {
          const del = visibleTx()
            .filter((t) => ids.includes(t.id))
            .map((t) => t.id);
          this.transactions = this.transactions.filter((t) => !del.includes(t.id));
          return Promise.resolve(del);
        },
        listInstallments: (_s, groupId, from) =>
          Promise.resolve(
            visibleTx().filter(
              (t) => t.props.installment?.groupId === groupId && t.props.installment.number >= from,
            ),
          ),
        list: (_s, f) => Promise.resolve(filterTx(f).slice(0, f.limit)),
        count: (_s, f) => Promise.resolve(filterTx(f).length),
        listByInstallmentGroups: (_s, ids) =>
          Promise.resolve(
            visibleTx()
              .filter((t) => t.props.installment && ids.includes(t.props.installment.groupId))
              .sort(
                (a, b) => (a.props.installment?.number ?? 0) - (b.props.installment?.number ?? 0),
              ),
          ),
        listInstallmentPurchaseKeys: (_s, f) => {
          const c = f.cursor;
          return Promise.resolve(
            purchaseGroups(f)
              .filter((g) => {
                if (!c) return true;
                const cmp = g.sortDate.compare(c.sortDate);
                return cmp < 0 || (cmp === 0 && g.groupId < c.groupId);
              })
              .slice(0, f.limit)
              .map((g) => ({ groupId: g.groupId, sortDate: g.sortDate })),
          );
        },
        installmentPurchaseTotals: (_s, f, today) => {
          const groups = purchaseGroups(f);
          const remainingExpenseCents = groups
            .filter((g) => g.ref.props.type === 'expense')
            .flatMap((g) => g.list)
            .filter((t) => t.props.occurredOn.isAfter(today))
            .reduce((sum, t) => sum + t.amount.cents, 0);
          return Promise.resolve({ count: groups.length, remainingExpenseCents });
        },
        searchGrouped: (_s, i) =>
          Promise.resolve(searchHits(i.context, i.search, i.today).slice(0, i.limit)),
        countSearchGrouped: (_s, i) => Promise.resolve(searchHits(i.context, i.search).length),
      },
      recurring: {
        insert: (_s, x) => {
          assertCtx(x.context);
          if (x.props.createdByUserId !== scope.userId) return Promise.reject(new Error('rls'));
          this.recurring.push(x);
          return Promise.resolve();
        },
        findById: (_s, id) => Promise.resolve(visibleRec().find((x) => x.id === id) ?? null),
        lockById: (_s, id) => Promise.resolve(visibleRec().find((x) => x.id === id) ?? null),
        list: (_s, f) =>
          Promise.resolve(
            visibleRec()
              .filter((x) => !f.context || sameContext(x.context, f.context))
              .filter(
                (x) => f.status === 'all' || (f.status === 'active' ? !x.isCanceled : x.isCanceled),
              )
              .sort(
                (a, b) =>
                  Number(a.isCanceled) - Number(b.isCanceled) ||
                  a.props.nextChargeOn.compare(b.props.nextChargeOn),
              ),
          ),
        save: (_s, x) => {
          assertCtx(x.context);
          this.recurring = this.recurring.map((y) => (y.id === x.id ? x : y));
          return Promise.resolve();
        },
        listDueIds: (_s, today) =>
          Promise.resolve(
            visibleRec()
              .filter(
                (x) =>
                  x.props.createdByUserId === scope.userId &&
                  !x.isCanceled &&
                  !x.props.nextChargeOn.isAfter(today),
              )
              .map((x) => x.id),
          ),
        cancelAllOfHousehold: (_s, householdId, now) => {
          let n = 0;
          this.recurring = this.recurring.map((x) => {
            if (
              x.context.kind !== 'household' ||
              x.context.householdId !== householdId ||
              !inContext(x.context) ||
              x.isCanceled
            ) {
              return x;
            }
            n += 1;
            return x.cancel(now);
          });
          return Promise.resolve(n);
        },
      },
      budgets: {
        upsert: (_s, b) => {
          assertCtx(b.props.context);
          const existing = this.budgets.find(
            (x) =>
              sameContext(x.props.context, b.props.context) &&
              x.props.categoryId === b.props.categoryId &&
              x.props.month.equals(b.props.month),
          );
          const stored = existing ? Budget.restore({ ...b.props, id: existing.props.id }) : b;
          this.budgets = [...this.budgets.filter((x) => x !== existing), stored];
          return Promise.resolve(stored);
        },
        listByMonth: (_s, context, month) =>
          Promise.resolve(
            this.budgets.filter(
              (b) =>
                inContext(b.props.context) &&
                sameContext(b.props.context, context) &&
                b.props.month.equals(month),
            ),
          ),
        findById: (_s, id) =>
          Promise.resolve(
            this.budgets.find((b) => b.props.id === id && inContext(b.props.context)) ?? null,
          ),
        delete: (_s, id) => {
          const before = this.budgets.length;
          this.budgets = this.budgets.filter(
            (b) => !(b.props.id === id && inContext(b.props.context)),
          );
          return Promise.resolve(this.budgets.length < before);
        },
      },
      settlements: {
        insert: (_s, s) => {
          if (!scope.householdIds.includes(s.props.householdId)) {
            return Promise.reject(new Error('rls'));
          }
          this.createdAt.set(s.props.id, this.now);
          this.settlements.push(s);
          return Promise.resolve();
        },
        listByHousehold: (_s, householdId) =>
          Promise.resolve(
            scope.householdIds.includes(householdId)
              ? this.settlements.filter((s) => s.props.householdId === householdId)
              : [],
          ),
        findById: (_s, householdId, id) =>
          Promise.resolve(
            this.settlements.find(
              (s) =>
                s.props.id === id &&
                s.props.householdId === householdId &&
                scope.householdIds.includes(householdId),
            ) ?? null,
          ),
        delete: (_s, householdId, id) => {
          const before = this.settlements.length;
          this.settlements = this.settlements.filter(
            (s) =>
              !(
                s.props.id === id &&
                s.props.householdId === householdId &&
                scope.householdIds.includes(householdId)
              ),
          );
          return Promise.resolve(this.settlements.length < before);
        },
      },
      invites: {
        insert: (_s, invite) => {
          this.invites.set(invite.id, invite);
          return Promise.resolve();
        },
      },
      layouts: {
        find: (_s, c) => Promise.resolve(this.layouts.get(layoutKey(c)) ?? null),
        save: (_s, c, layout, now) => {
          assertCtx(c);
          const stored = { layout, updatedAt: now };
          this.layouts.set(layoutKey(c), stored);
          return Promise.resolve(stored);
        },
      },
      tokens: {
        insert: (_s, t) => {
          this.tokens.push(t);
          return Promise.resolve();
        },
        listForUser: () =>
          Promise.resolve(this.tokens.filter((t) => t.props.userId === scope.userId)),
        revoke: (_s, id, now) => {
          const i = this.tokens.findIndex(
            (x) => x.props.id === id && x.props.userId === scope.userId,
          );
          const t = this.tokens[i];
          if (!t) return Promise.resolve(false);
          this.tokens[i] = PersonalToken.restore({ ...t.props, revokedAt: now });
          return Promise.resolve(true);
        },
      },
      startingBalance: {
        find: () => Promise.resolve(this.startingBalances.get(scope.userId) ?? null),
        save: (_s, sb) => {
          if (sb.props.ownerId !== scope.userId) return Promise.reject(new Error('rls'));
          this.startingBalances.set(scope.userId, sb);
          return Promise.resolve(sb);
        },
        delete: () => Promise.resolve(this.startingBalances.delete(scope.userId)),
      },
      avatars: {
        find: (_s, userId) => {
          const visible =
            userId === scope.userId ||
            scope.householdIds.some((id) => this.households.get(id)?.isMember(userId) === true);
          return Promise.resolve(visible ? (this.avatars.get(userId) ?? null) : null);
        },
        save: (_s, avatar) => {
          if (avatar.props.userId !== scope.userId) return Promise.reject(new Error('rls'));
          this.avatars.set(scope.userId, avatar);
          return Promise.resolve(avatar);
        },
        delete: () => Promise.resolve(this.avatars.delete(scope.userId)),
      },
      account: {
        deletePersonalDataAndAnonymize: () => {
          const me = scope.userId;
          this.startingBalances.delete(me);
          this.avatars.delete(me);
          const mine = (c: FinancialContext) => c.kind === 'personal' && c.ownerId === me;
          this.transactions = this.transactions.filter((t) => !mine(t.context));
          this.recurring = this.recurring.filter((x) => !mine(x.context));
          this.budgets = this.budgets.filter((b) => !mine(b.props.context));
          for (let i = this.categories.length - 1; i >= 0; i--) {
            const c = this.categories[i];
            if (c && mine(c.context)) this.categories.splice(i, 1);
          }
          const u = this.users.get(me);
          if (u) {
            this.users.set(me, {
              ...u,
              email: '',
              displayName: 'Ex-membro',
              dashboardHintDismissedAt: null,
              deleted: true,
            });
          }
          return Promise.resolve();
        },
      },
      queries,
    };
  }
}
