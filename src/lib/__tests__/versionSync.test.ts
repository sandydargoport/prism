/**
 * @jest-environment node
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// scripts/check-version-sync.sh, run against throwaway copies of the three
// version files. package.json and the HA add-on must name the same version:
// check-ha-image.sh keeps that version off master until it is tagged, so a
// build from master never reports a release it is not (#1392).

const SCRIPT = path.join(__dirname, '../../../scripts/check-version-sync.sh');

function run(pkg: string, ha: string): number | null {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'version-sync-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.mkdirSync(path.join(dir, 'ha-app'));
  fs.copyFileSync(SCRIPT, path.join(dir, 'scripts/check-version-sync.sh'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: pkg }));
  fs.writeFileSync(
    path.join(dir, 'docs/CHANGELOG.md'),
    '# Changelog\n\n## Unreleased\n\n## [2.1.0] – 2026-01-02\n\n## [2.0.0] – 2026-01-01\n',
  );
  fs.writeFileSync(path.join(dir, 'ha-app/config.yaml'), `name: Prism\nversion: "${ha}"\n`);
  const result = spawnSync('bash', [path.join(dir, 'scripts/check-version-sync.sh')], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  return result.status;
}

describe('check-version-sync.sh', () => {
  it('passes with the add-on on the released version', () => {
    expect(run('2.1.0', '2.1.0')).toBe(0);
  });

  it('fails with package.json a release ahead of the add-on (#1392)', () => {
    expect(run('2.1.0', '2.0.0')).toBe(1);
  });

  it('fails with the add-on on any other version', () => {
    expect(run('2.1.0', '1.9.0')).toBe(1);
    expect(run('2.1.0', '2.2.0')).toBe(1);
  });

  it('fails when package.json and the changelog disagree', () => {
    expect(run('2.2.0', '2.1.0')).toBe(1);
  });
});
