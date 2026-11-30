import { gate, judge, newVersions, OVERRIDE_LABEL, type Lookups, type Packument } from '../../../scripts/supply-chain/age-gate';

/**
 * Lockfile age gate (#1404): a version under 14 days old fails, unless every
 * sign of a real security fix holds or a maintainer adds the override label.
 * Repo hygiene runs the script; this is what pins its rules.
 */
const NOW = new Date('2026-11-30T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const R = 'https://registry.npmjs.org/';

const lock = (pkgs: Record<string, string>) => ({
  packages: {
    '': { name: 'prism', version: '1.0.0' },
    ...Object.fromEntries(
      Object.entries(pkgs).map(([key, version]) => {
        const name = key.split('node_modules/').pop()!;
        return [key, { version, resolved: `${R}${name}/-/${name}-${version}.tgz` }];
      }),
    ),
  },
});

/** A package with 1.0.0 (60 days old) and 1.0.1 (3 days old), clean by default. */
function lookups(over: {
  next?: Partial<Packument['versions'][string]>;
  prev?: Partial<Packument['versions'][string]>;
  patched?: string[];
  repos?: Record<string, string | null>;
  advisoryError?: boolean;
} = {}): Lookups {
  const doc: Packument = {
    time: { '1.0.0': daysAgo(60), '1.0.1': daysAgo(3), '2.0.0': daysAgo(20) },
    versions: {
      '1.0.0': { dependencies: { a: '^1' }, scripts: {}, ...over.prev },
      '1.0.1': { dependencies: { a: '^1' }, scripts: {}, ...over.next },
      '2.0.0': {},
    },
  };
  const repos = over.repos ?? { '1.0.0': 'https://github.com/x/pkg', '1.0.1': 'https://github.com/x/pkg' };
  return {
    packument: async () => doc,
    patchedVersions: async () => {
      if (over.advisoryError) throw new Error('503 from GitHub advisories');
      return over.patched ?? ['1.0.1'];
    },
    provenanceRepo: async (_n, v) => repos[v] ?? null,
  };
}

const bump = { name: 'pkg', version: '1.0.1', previous: ['1.0.0'] };

describe('lockfile age gate', () => {
  it('lists versions the head lockfile adds, nested ones included, and nothing unchanged', () => {
    const base = lock({ 'node_modules/pkg': '1.0.0', 'node_modules/@s/other': '2.0.0' });
    const head = lock({
      'node_modules/pkg': '1.0.1',
      'node_modules/@s/other': '2.0.0',
      'node_modules/@s/other/node_modules/deep': '0.1.0',
    });
    expect(newVersions(base, head)).toEqual([
      { name: 'deep', version: '0.1.0', previous: [] },
      { name: 'pkg', version: '1.0.1', previous: ['1.0.0'] },
    ]);
  });

  it('passes a version 14 days old or more', async () => {
    const v = await judge({ name: 'pkg', version: '2.0.0', previous: ['1.0.0'] }, lookups({ patched: [] }), NOW);
    expect(v).toMatchObject({ ok: true, ageDays: 20 });
  });

  it('fails a 3-day-old version that is new to the lockfile', async () => {
    const v = await judge({ name: 'pkg', version: '1.0.1', previous: [] }, lookups(), NOW);
    expect(v.ok).toBe(false);
    expect(v.reasons.join(' ')).toMatch(/published 3 days ago.*new to the lockfile/);
  });

  it('passes a 3-day-old security fix when all four signs hold', async () => {
    const v = await judge(bump, lookups(), NOW);
    expect(v.ok).toBe(true);
    expect(v.reasons.at(-1)).toBe('passes as a security fix of 1.0.0');
  });

  it.each([
    ['no advisory names it', { patched: ['1.0.2'] }, /no reviewed advisory/],
    ['the advisory feed is down', { advisoryError: true }, /advisory lookup failed/],
    ['provenance disappears', { repos: { '1.0.0': 'https://github.com/x/pkg', '1.0.1': null } }, /was built with provenance/],
    ['provenance moves repo', { repos: { '1.0.0': 'https://github.com/x/pkg', '1.0.1': 'https://github.com/evil/pkg' } }, /provenance moved/],
    ['it adds a postinstall', { next: { scripts: { postinstall: 'node x.js' } } }, /adds an install script \(postinstall\)/],
    ['it adds a dependency', { next: { dependencies: { a: '^1', dropper: '1.0.0' } } }, /adds dependencies \(dropper\)/],
  ])('fails a 3-day-old version when %s', async (_why, over, msg) => {
    const v = await judge(bump, lookups(over), NOW);
    expect(v.ok).toBe(false);
    expect(v.reasons.join(' ')).toMatch(msg);
  });

  it('does not count an install script the previous version already had', async () => {
    const s = { scripts: { postinstall: 'node build.js' } };
    expect((await judge(bump, lookups({ prev: s, next: s }), NOW)).ok).toBe(true);
  });

  it('passes when neither version has provenance', async () => {
    expect((await judge(bump, lookups({ repos: {} }), NOW)).ok).toBe(true);
  });

  it('fails a version that is not from the registry, since it cannot be dated', async () => {
    const v = await judge({ ...bump, unregistered: 'git+ssh://example.invalid/pkg.git' }, lookups(), NOW);
    expect(v.ok).toBe(false);
  });

  it('fails closed when the registry cannot be read', async () => {
    const look = { ...lookups(), packument: async () => { throw new Error('ECONNRESET'); } };
    expect((await judge(bump, look, NOW)).ok).toBe(false);
  });

  it('fails the pull request on a fresh version, and the override label passes it', async () => {
    const pairs = [{ file: 'package-lock.json', base: lock({ 'node_modules/pkg': '1.0.0' }), head: lock({ 'node_modules/pkg': '1.0.1' }) }];
    const look = lookups({ patched: [] });
    const red = await gate(pairs, look, { now: NOW, labels: [] });
    expect(red.ok).toBe(false);
    expect(red.lines.join('\n')).toContain('FAIL pkg@1.0.1');
    const green = await gate(pairs, look, { now: NOW, labels: [OVERRIDE_LABEL] });
    expect(green.ok).toBe(true);
    expect(green.lines.at(-1)).toContain(`passed by the ${OVERRIDE_LABEL} label`);
  });
});
