/**
 * Schema parity (#1531). A schema change is written by hand in three places:
 * src/lib/db/schema.ts, src/lib/db/init/02-schema.sql (a fresh install) and a
 * migration in drizzle/ (every install that already exists). This compares
 *
 *   FRESH_URL     a database built from today's SQL schema, and
 *   UPGRADED_URL  one built from the first SQL schema the migrations start
 *                 from, with every migration replayed on top,
 *
 * table by table and column by column (type, nullability, default), their
 * indexes, and both against schema.ts. Any difference fails, listed.
 *
 * Run by scripts/test-migration-replay.sh, which builds the two databases.
 */
import postgres from 'postgres';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { is } from 'drizzle-orm';
import { PgTable as PgTableClass } from 'drizzle-orm/pg-core';
import * as schema from '../src/lib/db/schema';

/** Tables that are bookkeeping, not part of the app's schema. */
const IGNORED_TABLES = new Set(['__prism_migrations']);

/**
 * Retired on purpose and left in the database, unread, so an older build
 * still runs after a downgrade. They are not in schema.ts; anything else
 * missing from it is a mistake.
 */
const RETIRED = new Set([
  'layouts.screensaver_mode', // 0039_idle_background
  'timelines', // 0054_timelines, replaced by the screens model
  'displays.timeline_id', // 0054_timelines
]);

type Columns = Map<string, { type: string; nullable: boolean; default: string | null }>;

interface Catalog {
  columns: Map<string, Columns>;
  indexes: Set<string>;
}

async function readCatalog(url: string): Promise<Catalog> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const cols = await sql<{ table_name: string; column_name: string; type: string; nullable: boolean; def: string | null }[]>`
      SELECT c.relname AS table_name, a.attname AS column_name,
             format_type(a.atttypid, a.atttypmod) AS type,
             NOT a.attnotnull AS nullable,
             pg_get_expr(d.adbin, d.adrelid) AS def
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`;
    const columns = new Map<string, Columns>();
    for (const r of cols) {
      if (IGNORED_TABLES.has(r.table_name)) continue;
      if (!columns.has(r.table_name)) columns.set(r.table_name, new Map());
      columns.get(r.table_name)!.set(r.column_name, { type: r.type, nullable: r.nullable, default: r.def });
    }
    const idx = await sql<{ indexdef: string; tablename: string }[]>`
      SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'public'`;
    const indexes = new Set(
      idx.filter((r) => !IGNORED_TABLES.has(r.tablename)).map((r) => r.indexdef),
    );
    return { columns, indexes };
  } finally {
    await sql.end();
  }
}

/** Postgres' spelling of a type, for comparing with what schema.ts declares. */
function normaliseType(t: string): string {
  return t
    .replace(/^character varying/, 'varchar')
    .replace(/^timestamp\((\d)\) without time zone$/, 'timestamp($1)')
    .replace(/^timestamp without time zone$/, 'timestamp')
    .replace(/^timestamp with time zone$/, 'timestamptz')
    .replace(/^timestamp\((\d)\) with time zone$/, 'timestamptz($1)')
    .replace(/^double precision$/, 'double')
    .replace(/^character\(/, 'char(')
    .replace(/^time without time zone$/, 'time')
    .replace(/ /g, '');
}

function normaliseDeclared(t: string): string {
  return t
    .replace(/^timestamp with time zone$/, 'timestamptz')
    .replace(/^timestamp\((\d)\) with time zone$/, 'timestamptz($1)')
    .replace(/^double precision$/, 'double')
    .replace(/^serial$/, 'integer')
    .replace(/^bigserial$/, 'bigint')
    .replace(/ /g, '');
}

export function declaredTables(): Map<string, Map<string, { type: string; nullable: boolean }>> {
  const out = new Map<string, Map<string, { type: string; nullable: boolean }>>();
  for (const value of Object.values(schema)) {
    if (!is(value, PgTableClass)) continue;
    const cfg = getTableConfig(value as PgTable);
    const cols = new Map<string, { type: string; nullable: boolean }>();
    for (const c of cfg.columns) cols.set(c.name, { type: normaliseDeclared(c.getSQLType()), nullable: !c.notNull });
    out.set(cfg.name, cols);
  }
  return out;
}

function compareCatalogs(a: Catalog, b: Catalog, aName: string, bName: string): string[] {
  const problems: string[] = [];
  for (const [table, cols] of a.columns) {
    const other = b.columns.get(table);
    if (!other) { problems.push(`table ${table}: in ${aName}, not in ${bName}`); continue; }
    for (const [col, info] of cols) {
      const o = other.get(col);
      if (!o) { problems.push(`${table}.${col}: in ${aName}, not in ${bName}`); continue; }
      if (info.type !== o.type) problems.push(`${table}.${col}: type ${info.type} in ${aName}, ${o.type} in ${bName}`);
      if (info.nullable !== o.nullable) problems.push(`${table}.${col}: ${info.nullable ? 'nullable' : 'NOT NULL'} in ${aName}, ${o.nullable ? 'nullable' : 'NOT NULL'} in ${bName}`);
      if (info.default !== o.default) problems.push(`${table}.${col}: default ${info.default} in ${aName}, ${o.default} in ${bName}`);
    }
    for (const col of other.keys()) if (!cols.has(col)) problems.push(`${table}.${col}: in ${bName}, not in ${aName}`);
  }
  for (const table of b.columns.keys()) if (!a.columns.has(table)) problems.push(`table ${table}: in ${bName}, not in ${aName}`);
  for (const i of a.indexes) if (!b.indexes.has(i)) problems.push(`index in ${aName}, not in ${bName}: ${i}`);
  for (const i of b.indexes) if (!a.indexes.has(i)) problems.push(`index in ${bName}, not in ${aName}: ${i}`);
  return problems;
}

function compareWithDeclared(db: Catalog, dbName: string): string[] {
  const problems: string[] = [];
  const declared = declaredTables();
  for (const [table, cols] of declared) {
    const actual = db.columns.get(table);
    if (!actual) { problems.push(`table ${table}: in schema.ts, not in ${dbName}`); continue; }
    for (const [col, info] of cols) {
      const a = actual.get(col);
      if (!a) { problems.push(`${table}.${col}: in schema.ts, not in ${dbName}`); continue; }
      if (normaliseType(a.type) !== info.type) problems.push(`${table}.${col}: type ${info.type} in schema.ts, ${a.type} in ${dbName}`);
      if (a.nullable !== info.nullable) problems.push(`${table}.${col}: ${info.nullable ? 'nullable' : 'NOT NULL'} in schema.ts, ${a.nullable ? 'nullable' : 'NOT NULL'} in ${dbName}`);
    }
    for (const col of actual.keys()) {
      if (!cols.has(col) && !RETIRED.has(`${table}.${col}`)) problems.push(`${table}.${col}: in ${dbName}, not in schema.ts`);
    }
  }
  for (const table of db.columns.keys()) {
    if (!declared.has(table) && !RETIRED.has(table)) problems.push(`table ${table}: in ${dbName}, not in schema.ts`);
  }
  return problems;
}

async function main() {
  const fresh = await readCatalog(process.env.FRESH_URL!);
  const upgraded = await readCatalog(process.env.UPGRADED_URL!);
  const problems = [
    ...compareCatalogs(fresh, upgraded, 'the SQL schema', 'the migrations'),
    ...compareWithDeclared(fresh, 'the SQL schema'),
  ];
  if (problems.length) {
    console.error(`Schema parity: ${problems.length} difference(s)`);
    for (const p of problems.sort()) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Schema parity: ${fresh.columns.size} tables agree across schema.ts, the SQL schema and the migrations.`);
}

void main();
