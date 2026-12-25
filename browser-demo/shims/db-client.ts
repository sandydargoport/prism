/** Stands in for src/lib/db/client.ts: the same Drizzle client, over a Postgres that runs in the page's service worker. */
import { drizzle } from 'drizzle-orm/pglite';
import type { PGlite } from '@electric-sql/pglite';
import * as schema from '@/lib/db/schema';

type Db = ReturnType<typeof drizzle<typeof schema>>;
let _db: Db | null = null;

export const DB_SESSION_PARAMS = { TimeZone: 'UTC' } as const;
export const DB_INFER_TYPES = true;

export function setDatabase(pg: PGlite): void {
  _db = drizzle(pg, { schema });
}
export const db = new Proxy({} as Db, {
  get(_t, prop) {
    if (!_db) throw new Error('The demo database has not started');
    const v = (_db as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === 'function' ? v.bind(_db) : v;
  },
});
export const checkDatabaseConnection = async () => true;
export const closeDatabase = async () => {};
export type Database = typeof db;
