/**
 * @jest-environment node
 *
 * Settings > Backups against a real Postgres: a restore puts back what was
 * changed, and a backup that cannot be restored leaves the database alone.
 *
 * It replaces the whole database, so it needs one of its own, already migrated,
 * in TEST_DATABASE_URL, with E2E_HAS_TEST_DB=1. CI runs it in the
 * migration-replay job. pg_dump must be at least as new as the server.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import postgres from 'postgres';
import { createBackup, restoreBackup } from '@/lib/utils/backup';

const URL = process.env.TEST_DATABASE_URL ?? '';
const describeIf = process.env.E2E_HAS_TEST_DB === '1' && /restore/.test(URL) ? describe : describe.skip;

describeIf('backup and restore', () => {
  let sql: ReturnType<typeof postgres>;
  let dir: string;
  const saved = { ...process.env };
  const names = async () => (await sql`SELECT name FROM users ORDER BY name`).map((r) => r.name);
  const put = (name: string, text: string) => fs.writeFileSync(path.join(dir, 'backups', name), text);
  const newestBackup = async () => {
    const made = await createBackup();
    expect(made).toMatchObject({ success: true });
    return { name: made.filename!, text: gunzipSync(fs.readFileSync(path.join(dir, 'backups', made.filename!))).toString() };
  };

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-restore-'));
    delete process.env.DB_PASSWORD;
    process.env.DATABASE_URL = URL;
    process.env.PRISM_DATA_ROOT = dir;
    sql = postgres(URL, { max: 2, onnotice: () => {} });
  });

  beforeEach(async () => {
    await sql`DELETE FROM users`;
    await sql`INSERT INTO users (name, role, color) VALUES ('Alex', 'parent', '#3B82F6'), ('Emma', 'child', '#EC4899')`;
  });

  afterAll(async () => {
    await sql?.end();
    process.env = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('puts back a changed name, a deleted person and nothing else, twice over', async () => {
    const { name } = await newestBackup();
    for (let i = 0; i < 2; i++) {
      await sql`UPDATE users SET name = 'Changed' WHERE name = 'Alex'`;
      await sql`DELETE FROM users WHERE name = 'Emma'`;
      await sql`INSERT INTO users (name, role, color) VALUES ('Later', 'child', '#10B981')`;
      expect(await restoreBackup(name)).toEqual({ success: true });
      expect(await names()).toEqual(['Alex', 'Emma']);
    }
    // A backup of a restored database is as good as the first.
    const again = await newestBackup();
    expect(await restoreBackup(again.name)).toEqual({ success: true });
    expect(await names()).toEqual(['Alex', 'Emma']);
  }, 60_000);

  it('leaves the database alone when the backup is cut short or broken', async () => {
    const { text } = await newestBackup();
    await sql`UPDATE users SET name = 'Now' WHERE name = 'Alex'`;
    put('short.sql', text.slice(0, text.length / 2));
    put('broken.sql', text.replace('CREATE TABLE public.users', 'CREATE TABEL public.users'));
    expect(await restoreBackup('short.sql')).toMatchObject({ success: false });
    expect(await restoreBackup('broken.sql')).toMatchObject({ success: false });
    expect(await names()).toEqual(['Emma', 'Now']);
  }, 60_000);

  it('restores a backup from a newer Postgres, and one from before the last migration', async () => {
    const { text } = await newestBackup();
    // pg_dump 17 and newer already wrote this line.
    const newer = text.includes('SET transaction_timeout')
      ? text
      : text.replace('SET lock_timeout = 0;', 'SET lock_timeout = 0;\nSET transaction_timeout = 0;');
    put('newer.sql', newer);
    expect(await restoreBackup('newer.sql')).toEqual({ success: true });

    const [last] = await sql`SELECT name FROM __prism_migrations ORDER BY name DESC LIMIT 1`;
    await sql`DELETE FROM __prism_migrations WHERE name = ${last!.name}`;
    const older = await newestBackup();
    expect(await restoreBackup(older.name)).toEqual({ success: true });
    expect(await sql`SELECT 1 FROM __prism_migrations WHERE name = ${last!.name}`).toHaveLength(1);
  }, 60_000);
});
