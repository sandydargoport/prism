/**
 * @jest-environment node
 *
 * ha-app/run.sh, the Home Assistant add-on's start script: what a family saves
 * goes under /data, and an option turned off is read as off.
 */
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const RUN = fs.readFileSync(path.join(process.cwd(), 'ha-app', 'run.sh'), 'utf8');
const hasJq = spawnSync('jq', ['--version']).status === 0;

describe('the Home Assistant add-on', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.resetModules();
  });

  it('keeps pictures and backups under /data', async () => {
    const root = RUN.match(/^export PRISM_DATA_ROOT=(.*)$/m)?.[1];
    expect(root).toBe('/data');
    process.env.PRISM_DATA_ROOT = root;
    const paths = await import('../runtime');
    expect(paths.getAvatarsRoot()).toBe('/data/avatars');
    expect(paths.getRecipeImagesRoot()).toBe('/data/recipe-images');
    expect(paths.getBackupsRoot()).toBe('/data/backups');
  });

  (hasJq ? it : it.skip)('reads an option that is turned off as false', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'prism-ha-')), 'options.json');
    fs.writeFileSync(file, JSON.stringify({ anonymous_stats: false, database_url: '', photos_root: '/media/x' }));
    const opt = RUN.match(/^opt\(\).*$/m)![0];
    const read = (name: string) =>
      execFileSync('bash', ['-c', `OPTIONS="$1"; ${opt}\nopt "$2"`, '_', file, name]).toString().trim();
    expect(read('anonymous_stats')).toBe('false');
    expect(read('photos_root')).toBe('/media/x');
    expect(read('database_url')).toBe('');
    expect(read('missing')).toBe('');
  });
});
