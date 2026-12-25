import path from 'path';
import { restoreBackup, deleteBackup, getBackupPath } from '../backup';

// Mock fs and child_process — we only test the pure/sync logic paths
// (path traversal defense, filename validation, error handling)
// not the actual pg_dump/psql execution

jest.mock('fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  readdir: jest.fn().mockResolvedValue([]),
  stat: jest.fn().mockResolvedValue({ size: 1000, mtime: new Date() }),
  access: jest.fn().mockResolvedValue(undefined),
  unlink: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('fs', () => {
  const { Readable } = jest.requireActual('stream');
  return { createReadStream: jest.fn(() => Readable.from([Buffer.from('SELECT 1;\n-- PostgreSQL database dump complete\n')])) };
});

jest.mock('child_process', () => ({
  spawn: jest.fn(() => {
    const { EventEmitter } = jest.requireActual('events');
    const { Writable } = jest.requireActual('stream');
    const proc = new EventEmitter();
    proc.stderr = new EventEmitter();
    proc.kill = jest.fn();
    proc.stdin = new Writable({ write: (_c: unknown, _e: unknown, cb: () => void) => cb() });
    proc.stdin.on('finish', () => proc.emit('close', 0));
    return proc;
  }),
  execFile: jest.fn((_file: string, _args: string[], _opts: unknown, cb: (err: Error | null, result: { stdout: string; stderr: string }) => void) => {
    cb(null, { stdout: '', stderr: '' });
  }),
  exec: jest.fn((_cmd: string, _opts: unknown, cb: (err: Error | null, result: { stdout: string; stderr: string }) => void) => {
    cb(null, { stdout: '', stderr: '' });
  }),
}));

const originalEnv = process.env;

beforeEach(() => {
  process.env = { ...originalEnv, DB_PASSWORD: 'test-password' };
  jest.clearAllMocks();
});

afterAll(() => {
  process.env = originalEnv;
});

describe('restoreBackup — path traversal defense', () => {
  it('rejects filenames with ".."', async () => {
    const result = await restoreBackup('../../../etc/passwd');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid filename');
  });

  it('rejects filenames with forward slashes', async () => {
    const result = await restoreBackup('subdir/backup.sql');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid filename');
  });

  it('rejects filenames with encoded traversal', async () => {
    const result = await restoreBackup('..%2F..%2Fetc%2Fpasswd');
    // Contains ".." so should be rejected
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid filename');
  });

  it('accepts valid .sql.gz filename', async () => {
    const result = await restoreBackup('prism_2026-03-15.sql.gz');
    // Should not fail on validation (may fail on actual restore but that's mocked)
    expect(result.error).not.toBe('Invalid filename');
  });

  it('accepts valid .sql filename', async () => {
    const result = await restoreBackup('prism_2026-03-15.sql');
    expect(result.error).not.toBe('Invalid filename');
  });

  it.each(['prism_$(touch x).sql', 'a"b.sql.gz', 'prism`id`.sql', 'notes.txt', 'prism backup.sql', '-c.sql'])(
    'refuses %p, a name outside the backup pattern, before running anything (#1535)',
    async (name) => {
      const { spawn, exec } = await import('child_process');
      const result = await restoreBackup(name);
      expect(result).toEqual({ success: false, error: 'Invalid filename' });
      expect(spawn).not.toHaveBeenCalled();
      expect(exec).not.toHaveBeenCalled();
    },
  );

  it('runs psql without a shell and keeps the file path off the command line (#1535)', async () => {
    const { spawn, exec } = await import('child_process');
    const { createReadStream } = await import('fs');
    const result = await restoreBackup('prism_2026-03-15.sql');
    expect(result).toEqual({ success: true });
    expect(exec).not.toHaveBeenCalled();
    expect(spawn).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = (spawn as unknown as jest.Mock).mock.calls[0];
    expect(cmd).toBe('psql');
    expect(args.join(' ')).not.toContain('prism_2026-03-15');
    expect(opts.shell).toBeUndefined();
    expect(createReadStream).toHaveBeenCalledWith(path.join(process.cwd(), 'backups', 'prism_2026-03-15.sql'));
  });

  it('uses the database in DATABASE_URL, and backups in the one data folder (Home Assistant)', async () => {
    delete process.env.DB_PASSWORD;
    process.env.DATABASE_URL = 'postgresql://someone:p%40ss@127.0.0.1:5439/family';
    process.env.PRISM_DATA_ROOT = '/data';
    const { spawn } = await import('child_process');
    const { createReadStream } = await import('fs');
    expect(await restoreBackup('prism_2026-03-15.sql')).toEqual({ success: true });
    expect((spawn as unknown as jest.Mock).mock.calls[0][2].env).toMatchObject({
      PGHOST: '127.0.0.1', PGPORT: '5439', PGDATABASE: 'family', PGUSER: 'someone', PGPASSWORD: 'p@ss',
    });
    expect(createReadStream).toHaveBeenCalledWith('/data/backups/prism_2026-03-15.sql');
  });

  it('refuses a backup that was cut short', async () => {
    const { createReadStream } = await import('fs');
    const { Readable } = await import('stream');
    (createReadStream as unknown as jest.Mock).mockReturnValueOnce(Readable.from([Buffer.from('SELECT 1;')]));
    const result = await restoreBackup('prism_2026-03-15.sql');
    expect(result).toEqual({ success: false, error: 'This backup file is incomplete, so nothing was changed.' });
  });

  it('fails when there is no database to connect to', async () => {
    delete process.env.DB_PASSWORD;
    delete process.env.DATABASE_URL;

    const result = await restoreBackup('prism_2026-03-15.sql.gz');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Database password not configured');
  });
});

describe('deleteBackup — path traversal defense', () => {
  it('rejects filenames with ".."', async () => {
    const result = await deleteBackup('../../important.sql');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid filename');
  });

  it('rejects filenames with forward slashes', async () => {
    const result = await deleteBackup('dir/file.sql');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid filename');
  });

  it('accepts valid filename and calls unlink', async () => {
    const fs = await import('fs/promises');
    const result = await deleteBackup('prism_2026-03-15.sql.gz');
    expect(result.success).toBe(true);
    expect(fs.unlink).toHaveBeenCalled();
  });
});

describe('getBackupPath — path traversal defense', () => {
  it('returns null for path traversal attempts', async () => {
    const result = await getBackupPath('../../../etc/passwd');
    expect(result).toBeNull();
  });

  it('returns null for filenames with slashes', async () => {
    const result = await getBackupPath('sub/backup.sql');
    expect(result).toBeNull();
  });

  it('returns path for valid filename', async () => {
    const result = await getBackupPath('prism_2026-03-15.sql.gz');
    expect(result).not.toBeNull();
    expect(result).toContain('prism_2026-03-15.sql.gz');
  });
});

describe('formatBytes (via listBackups internals)', () => {
  // We can't directly test formatBytes since it's not exported,
  // but we can test it indirectly through listBackups
  it('listBackups returns formatted sizes', async () => {
    const fs = await import('fs/promises');
    (fs.readdir as jest.Mock).mockResolvedValue(['backup.sql.gz']);
    (fs.stat as jest.Mock).mockResolvedValue({
      size: 1024 * 1024, // 1 MB
      mtime: new Date('2026-03-15T10:00:00Z'),
    });

    const { listBackups } = await import('../backup');
    const backups = await listBackups();

    expect(backups.length).toBe(1);
    expect(backups[0]!.sizeFormatted).toBe('1 MB');
    expect(backups[0]!.filename).toBe('backup.sql.gz');
  });

  it('listBackups filters non-SQL files', async () => {
    const fs = await import('fs/promises');
    (fs.readdir as jest.Mock).mockResolvedValue([
      'backup.sql.gz',
      'readme.md',
      'backup.sql',
      'image.png',
    ]);
    (fs.stat as jest.Mock).mockResolvedValue({
      size: 500,
      mtime: new Date('2026-03-15T10:00:00Z'),
    });

    const { listBackups } = await import('../backup');
    const backups = await listBackups();

    // Only .sql and .sql.gz files
    expect(backups.length).toBe(2);
    const filenames = backups.map(b => b.filename);
    expect(filenames).toContain('backup.sql.gz');
    expect(filenames).toContain('backup.sql');
    expect(filenames).not.toContain('readme.md');
    expect(filenames).not.toContain('image.png');
  });

  it('listBackups sorts by date (newest first)', async () => {
    const fs = await import('fs/promises');
    (fs.readdir as jest.Mock).mockResolvedValue(['old.sql.gz', 'new.sql.gz']);

    let callCount = 0;
    (fs.stat as jest.Mock).mockImplementation(() => {
      callCount++;
      return Promise.resolve({
        size: 500,
        mtime: callCount === 1
          ? new Date('2026-01-01T10:00:00Z')  // old
          : new Date('2026-03-15T10:00:00Z'), // new
      });
    });

    const { listBackups } = await import('../backup');
    const backups = await listBackups();

    expect(backups[0]!.filename).toBe('new.sql.gz');
    expect(backups[1]!.filename).toBe('old.sql.gz');
  });
});

describe('seedDatabase', () => {
  type ExecCallback = (err: Error | null, result?: { stdout: string; stderr: string }) => void;

  it('reports a failed seed as a failure, without running npm', async () => {
    const { exec } = await import('child_process');
    const execMock = exec as unknown as jest.Mock;
    execMock.mockImplementationOnce((_cmd: string, _opts: unknown, cb: ExecCallback) => {
      cb(new Error('duplicate key value violates unique constraint "settings_key_unique"'));
    });
    const { seedDatabase } = await import('../backup');

    const result = await seedDatabase();

    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    const commands = execMock.mock.calls.map((call) => String(call[0]));
    expect(commands).toEqual(['node /app/dist/db/seed.cjs']);
  });

  it('reports success when the bundled seed succeeds', async () => {
    const { exec } = await import('child_process');
    const execMock = exec as unknown as jest.Mock;
    const { seedDatabase } = await import('../backup');

    const result = await seedDatabase();

    expect(result).toEqual({ success: true });
    expect(execMock).toHaveBeenCalledTimes(1);
  });
});
