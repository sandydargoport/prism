/**
 * @jest-environment node
 *
 * The Docker image each release publishes. 1.34.0, 1.35.0 and 1.36.0 had none:
 * their arm64 half was built by emulation, which hung until the job was cut off.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..', '..');
const WORKFLOW = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'docker-publish.yml'), 'utf8');

describe('the publishing workflow', () => {
  it('builds arm64 on an ARM machine, with no emulation and a time limit', () => {
    expect(WORKFLOW).toMatch(/arch: arm64\s+runner: ubuntu-24\.04-arm/);
    expect(WORKFLOW).not.toMatch(/setup-qemu/);
    expect(WORKFLOW).toMatch(/timeout-minutes: \d+/);
  });
});

describe('publish-image-tags.sh', () => {
  /** Runs the script with a stand-in for docker that reports these platforms. */
  function publish(env: Record<string, string>, platforms = ['amd64', 'arm64']) {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-publish-'));
    const calls = path.join(bin, 'calls');
    const manifest = platforms.map((arch) => `linux ${arch}`).join('\n');
    fs.writeFileSync(path.join(bin, 'docker'), `#!/bin/bash\necho "$@" >> '${calls}'\n[ "$3" = inspect ] && echo '${manifest}'\nexit 0\n`, { mode: 0o755 });
    try {
      const run = spawnSync('bash', [path.join(ROOT, 'scripts', 'publish-image-tags.sh')], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, IMAGE: 'img', AMD64: 'sha256:a', ARM64: 'sha256:b', ...env },
        encoding: 'utf8',
      });
      const create = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').split('\n')[0]! : '';
      return { status: run.status, output: run.stdout + run.stderr, create };
    } finally {
      fs.rmSync(bin, { recursive: true, force: true });
    }
  }

  it('gives the newest release its version, major.minor and latest, from both halves', () => {
    const { status, create } = publish({ VERSION: 'v1.37.0', NEWEST: 'true' });
    expect(status).toBe(0);
    expect(create).toBe('buildx imagetools create -t img:1.37.0 -t img:1.37 -t img:latest img@sha256:a img@sha256:b');
  });

  it('leaves latest alone for an older version published late', () => {
    const { status, create } = publish({ VERSION: '1.34.0', NEWEST: 'false' });
    expect(status).toBe(0);
    expect(create).toBe('buildx imagetools create -t img:1.34.0 img@sha256:a img@sha256:b');
  });

  it('tags the one-container image apart, and never as latest', () => {
    const newest = publish({ VERSION: '1.40.0', NEWEST: 'true', VARIANT: 'all-in-one' });
    expect(newest.status).toBe(0);
    expect(newest.create).toBe('buildx imagetools create -t img:1.40.0-all-in-one -t img:all-in-one img@sha256:a img@sha256:b');
    const older = publish({ VERSION: '1.39.0', NEWEST: 'false', VARIANT: 'all-in-one' });
    expect(older.create).toBe('buildx imagetools create -t img:1.39.0-all-in-one img@sha256:a img@sha256:b');
  });

  it('fails when one half is missing from the published image', () => {
    const { status, output } = publish({ VERSION: '1.37.0' }, ['amd64']);
    expect(status).not.toBe(0);
    expect(output).toContain('has no linux arm64');
  });

  it('refuses something that is not a version', () => {
    const { status, create } = publish({ VERSION: 'latest' });
    expect(status).not.toBe(0);
    expect(create).toBe('');
  });
});
