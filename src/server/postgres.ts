/**
 * PostgreSQL adapter for the shared API (src/server/api.ts).
 * Used by the Vercel Function entry (src/server/vercel-endpoint.ts).
 *
 * Works with any Postgres reachable over TCP through DATABASE_URL — for
 * example the Neon database created from the Vercel Marketplace. The schema in
 * api.ts creates itself on first use, so there is no migration step.
 */
import { Pool } from 'pg';
import type { ApiDb, DbStatement } from './api';

/** `?` (SQLite style, used by api.ts) → `$1, $2, …` (Postgres). */
function toDollarPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${(index += 1)}`);
}

// One pool per connection string, reused across invocations on a warm instance.
const pools = new Map<string, Pool>();

function getPool(connectionString: string): Pool {
  let pool = pools.get(connectionString);
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    pool.on('error', (error) => console.error('Postgres pool error', error));
    pools.set(connectionString, pool);
  }
  return pool;
}

export function createPostgresDb(connectionString: string): ApiDb {
  const pool = getPool(connectionString);

  async function all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await pool.query(toDollarPlaceholders(sql), params);
    return result.rows as T[];
  }

  async function first<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await all<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async function run(sql: string, params: unknown[] = []): Promise<void> {
    await pool.query(toDollarPlaceholders(sql), params);
  }

  async function batch(statements: DbStatement[]): Promise<void> {
    if (statements.length === 0) return;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const statement of statements) {
        await client.query(toDollarPlaceholders(statement.sql), statement.params ?? []);
      }
      await client.query('COMMIT');
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // connection already broken; release below discards it
      }
      throw error;
    } finally {
      client.release();
    }
  }

  return { dialect: 'postgres', all, first, run, batch };
}
