import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

export type Schema = typeof schema;
export type Database = NodePgDatabase<Schema>;
/** Transação Drizzle (mesma API de consulta do `Database`). */
export type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Qualquer executor: o banco ou uma transação aberta. */
export type DbExecutor = Database | DbTransaction;

export interface DbHandle {
  readonly pool: pg.Pool;
  readonly db: Database;
  close(): Promise<void>;
}

export function createDb(url: string, options: { max?: number } = {}): DbHandle {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.max ?? 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });
  const db = drizzle({ client: pool, schema });
  return { pool, db, close: () => pool.end() };
}

export { schema };
