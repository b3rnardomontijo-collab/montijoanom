/**
 * Cloudflare D1 adapter for the shared API (src/server/api.ts).
 * Used by src/worker.ts — the Freecode preview/Publish and `wrangler deploy` runtime.
 */
import type { ApiDb, DbStatement } from './api';

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
  batch?<T = unknown>(statements: D1Statement[]): Promise<T[]>;
}

export function createD1Db(db: D1Database): ApiDb {
  const statement = (sql: string, params: unknown[] = []) =>
    params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);

  return {
    dialect: 'sqlite',
    async all<T>(sql: string, params?: unknown[]): Promise<T[]> {
      const result = await statement(sql, params).all<T>();
      return result.results;
    },
    async first<T>(sql: string, params?: unknown[]): Promise<T | null> {
      return (await statement(sql, params).first<T>()) ?? null;
    },
    async run(sql: string, params?: unknown[]): Promise<void> {
      await statement(sql, params).run();
    },
    async batch(statements: DbStatement[]): Promise<void> {
      if (statements.length === 0) return;
      if (typeof db.batch === 'function') {
        // One atomic round trip. The preview runtime caps D1 queries per
        // invocation, so multi-row writes must come through here.
        await db.batch(statements.map((item) => statement(item.sql, item.params)));
        return;
      }
      for (const item of statements) await statement(item.sql, item.params).run();
    },
  };
}
