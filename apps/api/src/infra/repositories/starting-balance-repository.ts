import { eq } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type { StartingBalanceRepository } from '../../application/ports/repositories.js';
import type { IdGenerator } from '../../application/ports/system.js';
import { CivilDate } from '../../domain/civil-date.js';
import { Money } from '../../domain/money.js';
import { StartingBalance } from '../../domain/starting-balance.js';
import type { DbTransaction } from '../db/client.js';
import { startingBalances } from '../db/schema/index.js';

type Row = typeof startingBalances.$inferSelect;

const toStartingBalance = (row: Row): StartingBalance =>
  StartingBalance.restore({
    ownerId: row.ownerId,
    date: CivilDate.parse(row.balanceOn),
    amount: Money.ofCents(row.amountCents),
    updatedAt: row.updatedAt,
  });

/**
 * Ponto de partida (ADR 0028, migração 0014): sempre do usuário do scope (filtro por
 * `owner_id` + RLS `starting_balances_owner_pol`). Upsert pelo UNIQUE(owner_id).
 */
export class DrizzleStartingBalanceRepository implements StartingBalanceRepository {
  constructor(
    private readonly tx: DbTransaction,
    private readonly ids: IdGenerator,
  ) {}

  async find(scope: AccessScope): Promise<StartingBalance | null> {
    const [row] = await this.tx
      .select()
      .from(startingBalances)
      .where(eq(startingBalances.ownerId, scope.userId));
    return row ? toStartingBalance(row) : null;
  }

  async save(scope: AccessScope, sb: StartingBalance): Promise<StartingBalance> {
    if (sb.props.ownerId !== scope.userId) throw new Error('Ponto de partida de outro usuário');
    const values = {
      balanceOn: sb.date.toString(),
      amountCents: sb.amount.cents,
      updatedAt: sb.props.updatedAt,
    };
    const [row] = await this.tx
      .insert(startingBalances)
      .values({ id: this.ids.next(), ownerId: scope.userId, ...values })
      .onConflictDoUpdate({ target: startingBalances.ownerId, set: values })
      .returning();
    if (!row) throw new Error('Ponto de partida não gravado');
    return toStartingBalance(row);
  }

  async delete(scope: AccessScope): Promise<boolean> {
    const rows = await this.tx
      .delete(startingBalances)
      .where(eq(startingBalances.ownerId, scope.userId))
      .returning({ id: startingBalances.id });
    return rows.length > 0;
  }
}
