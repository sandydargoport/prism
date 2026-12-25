/**
 * @jest-environment node
 *
 * scripts/make-certificate.sh must never replace a home's own certificate
 * (#1631). Making a real one is checked by the install jobs in test-install.yml.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..', '..');

/** Runs the script in a throwaway folder, with a stand-in docker that writes both files. */
function run(existing: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-cert-'));
  const certs = path.join(dir, 'config', 'certs');
  try {
    for (const d of [certs, path.join(dir, 'scripts'), path.join(dir, 'bin')]) fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts', 'make-certificate.sh'), path.join(dir, 'scripts', 'make-certificate.sh'));
    fs.writeFileSync(path.join(dir, 'bin', 'docker'), `#!/bin/bash\necho new > '${certs}/prism.crt'\necho new > '${certs}/prism.key'\n`, { mode: 0o755 });
    for (const [name, text] of Object.entries(existing)) fs.writeFileSync(path.join(certs, name), text);
    const { status } = spawnSync('bash', [path.join(dir, 'scripts', 'make-certificate.sh')], {
      env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` },
    });
    const files = Object.fromEntries(fs.readdirSync(certs).map((f) => [f, fs.readFileSync(path.join(certs, f), 'utf8').trim()]));
    return { status, files };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('make-certificate.sh', () => {
  it('makes both files on a new install', () => {
    expect(run({})).toEqual({ status: 0, files: { 'prism.crt': 'new', 'prism.key': 'new' } });
  });

  it('keeps a certificate that is already there', () => {
    const mine = { 'prism.crt': 'mine', 'prism.key': 'mine' };
    expect(run(mine)).toEqual({ status: 0, files: mine });
  });

  it('stops, changing nothing, when only half of one is there', () => {
    const { status, files } = run({ 'prism.key': 'mine' });
    expect(status).not.toBe(0);
    expect(files).toEqual({ 'prism.key': 'mine' });
  });
});
