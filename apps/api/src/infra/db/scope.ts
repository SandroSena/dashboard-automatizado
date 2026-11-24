import { sql } from 'drizzle-orm';
import type { Database, DbTransaction } from './client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * Abre uma transação com `app.user_id` definido **localmente** (`set_config(..., true)`), de
 * modo que as políticas RLS (ADR 0006) filtrem tudo pelo usuário. Compatível com pooler em
 * modo transação (Neon): o valor some no COMMIT/ROLLBACK.
 */
export async function withScope<T>(
  db: Database,
  userId: string,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!UUID.test(userId)) throw new Error('withScope: userId inválido');
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/**
 * Transação para o fluxo de convite: expõe **só** o convite cujo hash foi informado
 * (cadastro por convite ainda sem usuário; aceite com `userId`).
 */
export async function withInviteScope<T>(
  db: Database,
  input: { tokenHash: string; userId?: string },
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!SHA256_HEX.test(input.tokenHash)) throw new Error('withInviteScope: hash inválido');
  if (input.userId !== undefined && !UUID.test(input.userId)) {
    throw new Error('withInviteScope: userId inválido');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.invite_token_hash', ${input.tokenHash}, true)`);
    if (input.userId) {
      await tx.execute(sql`select set_config('app.user_id', ${input.userId}, true)`);
    }
    return fn(tx);
  });
}

const PAT_PREFIX = /^[A-Za-z0-9]{8}$/;

/**
 * Transação para autenticar um token pessoal: expõe **só** o token do prefixo informado
 * (ainda não há usuário). Política RLS em `personal_access_tokens` (migração 0004).
 */
export async function withTokenScope<T>(
  db: Database,
  prefix: string,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!PAT_PREFIX.test(prefix)) throw new Error('withTokenScope: prefixo inválido');
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.pat_prefix', ${prefix}, true)`);
    return fn(tx);
  });
}
