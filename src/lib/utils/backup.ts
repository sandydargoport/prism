import { exec, spawn } from 'child_process';
import { createReadStream } from 'fs';
import { createGunzip } from 'zlib';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execAsync = promisify(exec);

const BACKUP_DIR = '/app/backups';
const DB_HOST = 'db';
const DB_NAME = 'prism';
const DB_USER = 'prism';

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
    await fs.mkdir(BACKUP_DIR, { recursive: true });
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
    const files = await fs.readdir(BACKUP_DIR);
    const backups: BackupInfo[] = [];

    for (const file of files) {
      if (file.endsWith('.sql.gz') || file.endsWith('.sql')) {
        const filePath = path.join(BACKUP_DIR, file);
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
  const filePath = path.join(BACKUP_DIR, filename);

  const dbPassword = process.env.DB_PASSWORD;
  if (!dbPassword) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    // Run pg_dump and compress with gzip.
    // PGPASSWORD is passed via env (not inline) to avoid shell injection if the password
    // contains metacharacters.
    const command = `pg_dump -h ${DB_HOST} -U ${DB_USER} -d ${DB_NAME} --no-owner --no-acl | gzip > "${filePath}"`;

    await execAsync(command, {
      shell: '/bin/sh',
      timeout: 300000, // 5 minute timeout
      env: { ...process.env, PGPASSWORD: dbPassword },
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
 * Restore from a backup file
 */
export async function restoreBackup(filename: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidBackupName(filename)) {
    return { success: false, error: 'Invalid filename' };
  }
  const filePath = path.join(BACKUP_DIR, filename);

  const dbPassword = process.env.DB_PASSWORD;
  if (!dbPassword) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    await fs.access(filePath);
    await runPsqlWithFile(filePath, filename.endsWith('.gz'), dbPassword);
    return { success: true };
  } catch (error) {
    console.error('Error restoring backup:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error restoring backup'
    };
  }
}

/**
 * Feed a backup file to psql on stdin. psql runs without a shell and the
 * file path is never part of a command line (#1535).
 */
function runPsqlWithFile(filePath: string, compressed: boolean, dbPassword: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const psql = spawn('psql', ['-h', DB_HOST, '-U', DB_USER, '-d', DB_NAME, '--quiet'], {
      env: { ...process.env, PGPASSWORD: dbPassword },
      timeout: 600000, // 10 minute timeout
    });
    let stderr = '';
    psql.stderr?.on('data', (chunk) => { stderr += String(chunk); });
    psql.on('error', reject);
    psql.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `psql exited with code ${code}`));
    });
    const source = createReadStream(filePath);
    source.on('error', (err) => { psql.kill(); reject(err); });
    if (compressed) {
      const gunzip = createGunzip();
      gunzip.on('error', (err) => { psql.kill(); reject(err); });
      source.pipe(gunzip).pipe(psql.stdin);
    } else {
      source.pipe(psql.stdin);
    }
  });
}

/**
 * Delete a backup file
 */
export async function deleteBackup(filename: string): Promise<{ success: boolean; error?: string }> {
  // Security: prevent path traversal
  if (!isValidBackupName(filename)) {
    return { success: false, error: 'Invalid filename' };
  }

  const filePath = path.join(BACKUP_DIR, filename);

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

  const filePath = path.join(BACKUP_DIR, filename);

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
  const dbPassword = process.env.DB_PASSWORD;
  if (!dbPassword) {
    return { success: false, error: 'Database password not configured' };
  }

  try {
    // Use TRUNCATE with CASCADE to handle foreign keys.
    // PGPASSWORD is passed via env to avoid shell injection.
    const truncateSQL = ALL_TABLES.map(table => `TRUNCATE TABLE "${table}" CASCADE;`).join(' ');
    const command = `psql -h ${DB_HOST} -U ${DB_USER} -d ${DB_NAME} -c "${truncateSQL}"`;

    await execAsync(command, {
      shell: '/bin/sh',
      timeout: 60000,
      env: { ...process.env, PGPASSWORD: dbPassword },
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
