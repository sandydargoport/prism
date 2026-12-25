import { exec, execFile, spawn } from 'child_process';
import { createReadStream } from 'fs';
import { createGunzip } from 'zlib';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { getBackupsRoot } from '@/lib/config/runtime';

const execAsync = promisify(exec);

type DbConnection = { host: string; port: string; name: string; user: string; password: string };

/**
 * Where the database is, from DATABASE_URL: a container called `db` on Docker
 * Compose, this same container in the Home Assistant add-on. DB_PASSWORD wins
 * when it is set, because Compose pastes it into the URL without escaping it.
 */
function dbConnection(): DbConnection | null {
  let url: URL | null = null;
  try {
    url = new URL(process.env.DATABASE_URL ?? '');
  } catch {
    /* unset, or a password that does not fit in a URL */
  }
  const password = process.env.DB_PASSWORD || (url ? decodeURIComponent(url.password) : '');
  if (!url && !password) return null;
  return {
    host: url?.hostname || 'db',
    port: url?.port || '5432',
    name: url ? decodeURIComponent(url.pathname.slice(1)) || 'prism' : 'prism',
    user: url ? decodeURIComponent(url.username) || 'prism' : 'prism',
    password,
  };
}

/** The connection as libpq reads it, so no part of it is on a command line. */
function pgEnv(c: DbConnection): NodeJS.ProcessEnv {
  return { ...process.env, PGHOST: c.host, PGPORT: c.port, PGDATABASE: c.name, PGUSER: c.user, PGPASSWORD: c.password };
}

/**
 * A backup file name: letters, digits, dot, dash and underscore, ending in
 * .sql or .sql.gz, with no "..". Anything else is refused before the file
 * system or psql sees it (#1535).
 */
export const BACKUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*\.sql(\.gz)?$/;

export function isValidBackupName(filename: string): boolean {
  return BACKUP_NAME_PATTERN.test(filename) && !filename.includes('..');
}

// All tables in dependency order (children before parents for truncate)
const ALL_TABLES = [
  'goal_achievements',
  'goals',
  'gift_ideas',
  'calendar_notes',
  'audit_logs',
  'bus_tracking_arrivals',
  'bus_tracking_routes',
  'bus_tracking_connections',
  'photos',
  'photo_sources',
  'api_credentials',
  'api_tokens',
  'layouts',
  'babysitter_info',
  'settings',
  'birthdays',
  'maintenance_completions',
  'maintenance_reminders',
  'family_messages',
  'meals',
  'recipes',
  'shopping_items',
  'shopping_lists',
  'shopping_list_sources',
  'wish_items',
  'wish_item_sources',
  'chore_completions',
  'chores',
  'tasks',
  'task_sources',
  'task_lists',
  'events',
  'calendar_sources',
  'calendar_groups',
  'users',
];

export interface BackupInfo {
  filename: string;
  size: number;
  sizeFormatted: string;
  createdAt: Date;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * Ensure backup directory exists
 */
async function ensureBackupDir(): Promise<void> {
  try {
    await fs.mkdir(getBackupsRoot(), { recursive: true });
  } catch {
    // Directory might already exist
  }
}

/**
 * List all available backups
 */
export async function listBackups(): Promise<BackupInfo[]> {
  await ensureBackupDir();

  try {
    const files = await fs.readdir(getBackupsRoot());
    const backups: BackupInfo[] = [];

    for (const file of files) {
      if (file.endsWith('.sql.gz') || file.endsWith('.sql')) {
        const filePath = path.join(getBackupsRoot(), file);
        const stat = await fs.stat(filePath);

        backups.push({
          filename: file,
          size: stat.size,
          sizeFormatted: formatBytes(stat.size),
          createdAt: stat.mtime,
        });
      }
    }

    // Sort by date, newest first
    backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return backups;
  } catch (error) {
    console.error('Error listing backups:', error);
    return [];
  }
}

/**
 * Create a new backup
 */
export async function createBackup(): Promise<{ success: boolean; filename?: string; error?: string }> {
  await ensureBackupDir();

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `prism_${timestamp}.sql.gz`;
  const filePath = path.join(getBackupsRoot(), filename);

  const connection = dbConnection();
  if (!connection) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    // Run pg_dump and compress with gzip.
    const command = `pg_dump --no-owner --no-acl | gzip > "${filePath}"`;

    await execAsync(command, {
      shell: '/bin/sh',
      timeout: 300000, // 5 minute timeout
      env: pgEnv(connection),
    });

    // Verify the file was created and has content
    const stat = await fs.stat(filePath);
    if (stat.size < 100) {
      await fs.unlink(filePath);
      return { success: false, error: 'Backup file is too small - backup may have failed' };
    }

    return { success: true, filename };
  } catch (error) {
    console.error('Error creating backup:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error creating backup'
    };
  }
}

/**
 * Replace the whole database with a backup. A backup only knows how to fill an
 * empty database: run over a full one, every CREATE and every table that still
 * had a row in it failed, and psql reported success with nothing put back.
 */
export async function restoreBackup(filename: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidBackupName(filename)) {
    return { success: false, error: 'Invalid filename' };
  }
  const filePath = path.join(getBackupsRoot(), filename);

  const connection = dbConnection();
  if (!connection) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    await fs.access(filePath);
    await runPsqlWithFile(filePath, filename.endsWith('.gz'), connection);
  } catch (error) {
    console.error('Error restoring backup:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error restoring backup'
    };
  }

  // A backup from an older version has older tables, so bring them up to date.
  try {
    await promisify(execFile)(process.execPath, [path.join(process.cwd(), 'scripts', 'migrate.js')], {
      timeout: 300000,
      env: { ...process.env },
    });
    return { success: true };
  } catch (error) {
    console.error('Error updating the restored database:', error);
    return { success: false, error: 'The backup was restored, but updating it to this version failed. Restart Prism to try again.' };
  }
}

/** Empties the database first, in the same transaction as the backup. */
const RESTORE_START = `SET client_min_messages = warning;
SET lock_timeout = '30s';
BEGIN;
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
`;

/** Prism's other connections still remember the old tables, so they are closed and reopen. */
const RESTORE_END = `
COMMIT;
SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity
WHERE datname = pg_catalog.current_database() AND usename = current_user AND pid <> pg_catalog.pg_backend_pid();
`;

const DUMP_END = 'PostgreSQL database dump complete';

/**
 * Wraps a backup so it replaces the database. One without pg_dump's last line
 * was cut short, and it errors here so the transaction never commits.
 *
 * pg_dump 17 and newer writes a transaction_timeout setting that an older
 * server refuses. It is in the first lines, before any family data.
 */
export function restoreScript(): Transform {
  let head: Buffer | null = Buffer.alloc(0);
  let tail = Buffer.alloc(0);
  const cleanHead = (b: Buffer) =>
    Buffer.from(b.toString('latin1').replace(/^SET transaction_timeout = .*$/m, ''), 'latin1');
  return new Transform({
    construct(done) {
      this.push(RESTORE_START);
      done();
    },
    transform(chunk: Buffer, _encoding, done) {
      tail = Buffer.concat([tail, chunk]).subarray(-512);
      if (!head) return done(null, chunk);
      head = Buffer.concat([head, chunk]);
      if (head.length < 2048) return done();
      const start = cleanHead(head);
      head = null;
      done(null, start);
    },
    flush(done) {
      if (!tail.includes(DUMP_END)) {
        return done(new Error('This backup file is incomplete, so nothing was changed.'));
      }
      if (head) this.push(cleanHead(head));
      this.push(RESTORE_END);
      done();
    },
  });
}

/**
 * Feed a backup file to psql on stdin. psql runs without a shell and the
 * file path is never part of a command line (#1535). It stops at the first
 * error, which leaves the database as it was.
 */
async function runPsqlWithFile(filePath: string, compressed: boolean, connection: DbConnection): Promise<void> {
  const psql = spawn('psql', ['--no-psqlrc', '--quiet', '--set', 'ON_ERROR_STOP=1', '--output', '/dev/null'], {
    env: pgEnv(connection),
    timeout: 600000, // 10 minute timeout
  });
  let stderr = '';
  psql.stderr?.on('data', (chunk) => { stderr += String(chunk); });
  const finished = new Promise<void>((resolve, reject) => {
    psql.on('error', reject);
    psql.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `psql exited with code ${code}`));
    });
  });
  finished.catch(() => {}); // the first failure is thrown below

  try {
    const source = createReadStream(filePath);
    if (compressed) await pipeline(source, createGunzip(), restoreScript(), psql.stdin);
    else await pipeline(source, restoreScript(), psql.stdin);
  } catch (error) {
    // psql stopping early breaks the pipe; its own message says why.
    if ((error as NodeJS.ErrnoException).code === 'EPIPE') await finished;
    psql.kill();
    throw error;
  }
  await finished;
}

/**
 * Delete a backup file
 */
export async function deleteBackup(filename: string): Promise<{ success: boolean; error?: string }> {
  // Security: prevent path traversal
  if (!isValidBackupName(filename)) {
    return { success: false, error: 'Invalid filename' };
  }

  const filePath = path.join(getBackupsRoot(), filename);

  try {
    await fs.unlink(filePath);
    return { success: true };
  } catch (error) {
    console.error('Error deleting backup:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error deleting backup'
    };
  }
}

/**
 * Download a backup file (returns the file path)
 */
export async function getBackupPath(filename: string): Promise<string | null> {
  // Security: prevent path traversal
  if (!isValidBackupName(filename)) {
    return null;
  }

  const filePath = path.join(getBackupsRoot(), filename);

  try {
    await fs.access(filePath);
    return filePath;
  } catch {
    return null;
  }
}

/**
 * Truncate all data from the database
 */
export async function truncateAllData(): Promise<{ success: boolean; error?: string }> {
  const connection = dbConnection();
  if (!connection) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    // Use TRUNCATE with CASCADE to handle foreign keys.
    const truncateSQL = ALL_TABLES.map(table => `TRUNCATE TABLE "${table}" CASCADE;`).join(' ');
    const command = `psql -c "${truncateSQL}"`;

    await execAsync(command, {
      shell: '/bin/sh',
      timeout: 60000,
      env: pgEnv(connection),
    });

    return { success: true };
  } catch (error) {
    console.error('Error truncating database:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error truncating database'
    };
  }
}

/**
 * Seed the database with demo data
 */
export async function seedDatabase(): Promise<{ success: boolean; error?: string }> {
  try {
    // Run the esbuild-bundled seed (self-contained CJS, no src/ or
    // tsx required at runtime — see Dockerfile `db:bundle` step).
    const command = 'node /app/dist/db/seed.cjs';

    await execAsync(command, {
      shell: '/bin/sh',
      timeout: 120000,
      env: { ...process.env },
    });

    return { success: true };
  } catch (error) {
    // No fallback: `npm run db:seed` needs tsx and src/, neither of which is in
    // the production image, and its `|| echo` made a failed seed report success.
    console.error('Error seeding database:', error);
    return {
      success: false,
      error: 'Seeding the database failed. See the server log for details.',
    };
  }
}
