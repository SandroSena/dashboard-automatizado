/**
 * `pnpm --filter @repo/api db:seed` — dados de DESENVOLVIMENTO (nunca rodar em produção).
 *
 * Cria Sandro e Laura (senha abaixo), o casal "Casa" entre eles, categorias padrão e
 * lançamentos de set–nov/2026 coerentes com os mocks do design (página 3 do PDF Tinta & Papel
 * v2: gasto de novembro R$ 8.913,47, recebido R$ 12.480,00, saldo R$ 3.566,53; "Laura deve
 * R$ 612,35 para você"). Idempotente: usuários/casal/categorias são reaproveitados e os
 * lançamentos de exemplo são recriados.
 *
 * Usa DATABASE_URL_MIGRATOR (dono do schema; ignora RLS — só para dados de exemplo).
 */
import { randomUUIDv7 } from 'node:crypto';
import pg from 'pg';
import { DEFAULT_CATEGORIES } from '../../../domain/default-categories.js';
import {
  computeMemberBalances,
  summarizeBalance,
  type SharedExpense,
} from '../../../domain/household-balance.js';
import { Money } from '../../../domain/money.js';
import { loadDotEnv } from '../../../config/env.js';
import { hashPassword } from '../../auth/password.js';
import { applySampleData, DEV_PASSWORD, HOUSEHOLD, SANDRO_NOV, upsertUser } from './dev-data.js';

async function main(): Promise<void> {
  loadDotEnv();
  if (process.env.NODE_ENV === 'production') throw new Error('db:seed é só para desenvolvimento');
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error('Defina DATABASE_URL_MIGRATOR (veja .env.example)');
  // Trava contra banco remoto (Neon): o seed cria usuários com senha conhecida — ADR 0020.
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    throw new Error(`db:seed só roda em banco local (host atual: ${host})`);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin');
    const hash = await hashPassword(DEV_PASSWORD);
    const sandro = await upsertUser(client, 'sandro@exemplo.com', 'Sandro', hash);
    const laura = await upsertUser(client, 'laura@exemplo.com', 'Laura', hash);
    const users = { sandro, laura };

    const existing = await client.query<{ id: string }>(
      `select h.id from households h where h.created_by_user_id = $1 and h.name = 'Casa' limit 1`,
      [sandro],
    );
    const householdId = existing.rows[0]?.id ?? randomUUIDv7();
    if (!existing.rows[0]) {
      await client.query(
        `insert into households (id, name, created_by_user_id, created_at) values ($1, 'Casa', $2, '2026-08-01T12:00:00Z')`,
        [householdId, sandro],
      );
    }
    for (const [userId, role, joinedAt] of [
      [sandro, 'owner', '2026-08-01T12:00:00Z'],
      [laura, 'member', '2026-08-02T18:30:00Z'],
    ] as const) {
      await client.query(
        `insert into household_members (household_id, user_id, role, joined_at) values ($1, $2, $3, $4)
         on conflict do nothing`,
        [householdId, userId, role, joinedAt],
      );
    }

    await applySampleData(client, users, householdId);
    await client.query('commit');

    const shared: SharedExpense[] = HOUSEHOLD.map((r) => ({
      paidByUserId: r.paidBy === 'laura' ? laura : sandro,
      amount: Money.ofCents(r.cents),
    }));
    const balance = summarizeBalance(
      computeMemberBalances([sandro, laura], shared, [
        { fromUserId: laura, toUserId: sandro, amount: Money.ofCents(10_000) },
      ]),
    );
    const nov = SANDRO_NOV.filter((r) => r.type !== 'income').reduce((s, r) => s + r.cents, 31_290);
    console.log('Seed de desenvolvimento aplicado.');
    console.log(`  Logins: sandro@exemplo.com / laura@exemplo.com — senha: ${DEV_PASSWORD}`);
    console.log(`  Sandro, gasto pessoal em nov/26: ${String(nov)} centavos`);
    console.log(
      `  Saldo do casal: ${balance.status === 'owed' ? `${balance.debtorUserId === laura ? 'Laura' : 'Sandro'} deve ${String(balance.amount.cents)} centavos` : 'quites'}`,
    );
    console.log(
      `  Categorias padrão: ${String(DEFAULT_CATEGORIES.length)} pessoais, casal só despesas`,
    );
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
