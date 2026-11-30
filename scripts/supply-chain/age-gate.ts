/**
 * Lockfile age gate (#1404).
 *
 * Every npm version a pull request adds to a lockfile must have been on the
 * registry for at least MIN_AGE_DAYS. Hijacked and typosquatted releases are
 * usually found and pulled within days, so the wait keeps Prism out of that
 * window. Dependabot's cooldown only delays the package it names; this reads
 * the whole lockfile, so transitive versions and hand-run installs are held to
 * the same rule.
 *
 * A younger version passes without a person only when it looks like a real
 * security fix, all four of:
 *   1. a reviewed GitHub advisory names exactly this version as its first
 *      patched version;
 *   2. provenance matches the version it replaces: if that one was built with
 *      provenance, this one is too, from the same repository;
 *   3. no install script the previous version lacked;
 *   4. no dependency the previous version lacked.
 * Anything else needs the OVERRIDE_LABEL from a maintainer.
 *
 * Fails closed: a version whose date, advisory or provenance cannot be read is
 * treated as failing that check.
 *
 * Runs on plain Node 24 (type stripping), before any `npm ci`, so nothing from
 * the pull request's dependencies executes first. Node built-ins only.
 *
 *   node scripts/supply-chain/age-gate.ts <base-ref> [lockfile ...]
 */
import { execFileSync } from 'node:child_process';

export const MIN_AGE_DAYS = 14;
export const OVERRIDE_LABEL = 'age-gate-override';
const DAY_MS = 24 * 60 * 60 * 1000;
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall'];

export interface NewVersion {
  name: string;
  version: string;
  /** Versions of the same package the base lockfile had. */
  previous: string[];
  /** Set when the entry is not from the npm registry, so it cannot be dated. */
  unregistered?: string;
}

export interface VersionMeta {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  dist?: { attestations?: { url?: string; provenance?: unknown } };
}

export interface Packument {
  time: Record<string, string>;
  versions: Record<string, VersionMeta>;
}

export interface Lookups {
  packument(name: string): Promise<Packument>;
  /** Versions reviewed advisories name as the first patched version of `name`. */
  patchedVersions(name: string): Promise<string[]>;
  /** Source repository from the version's provenance, or null when it has none. */
  provenanceRepo(name: string, version: string, meta: VersionMeta): Promise<string | null>;
}

export interface Verdict {
  name: string;
  version: string;
  ageDays: number | null;
  ok: boolean;
  /** Why it passed or failed, one line each. */
  reasons: string[];
}

type Lockfile = { packages?: Record<string, { name?: string; version?: string; resolved?: string; link?: boolean; inBundle?: boolean }> };

const REGISTRY = 'https://registry.npmjs.org/';

/** name -> versions, and name@version -> a non-registry source when there is one. */
export function lockPackages(lock: Lockfile): { versions: Map<string, Set<string>>; unregistered: Map<string, string> } {
  const versions = new Map<string, Set<string>>();
  const unregistered = new Map<string, string>();
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    // "" is the project itself; links are workspace folders; bundled packages
    // ship inside their parent's tarball and are dated with it.
    if (!key || entry.link || entry.inBundle || !entry.version) continue;
    const name = entry.name ?? key.split('node_modules/').pop()!;
    if (!versions.has(name)) versions.set(name, new Set());
    versions.get(name)!.add(entry.version);
    if (entry.resolved && !entry.resolved.startsWith(REGISTRY)) {
      unregistered.set(`${name}@${entry.version}`, entry.resolved);
    }
  }
  return { versions, unregistered };
}

/** Versions the head lockfile has that the base lockfile did not. */
export function newVersions(base: Lockfile, head: Lockfile): NewVersion[] {
  const b = lockPackages(base).versions;
  const h = lockPackages(head);
  const out: NewVersion[] = [];
  for (const [name, vs] of h.versions) {
    for (const version of vs) {
      if (b.get(name)?.has(version)) continue;
      const src = h.unregistered.get(`${name}@${version}`);
      out.push({ name, version, previous: [...(b.get(name) ?? [])], ...(src ? { unregistered: src } : {}) });
    }
  }
  return out.sort((x, y) => (x.name + x.version).localeCompare(y.name + y.version));
}

const keys = (m?: Record<string, string>) => Object.keys(m ?? {});

/** The version a new one replaces: the newest base version published before it. */
function replaced(nv: NewVersion, doc: Packument): string | null {
  const t = (v: string) => Date.parse(doc.time[v] ?? '');
  const own = t(nv.version);
  const before = nv.previous.filter((v) => doc.versions[v] && !Number.isNaN(t(v)) && t(v) < own);
  before.sort((a, b) => t(b) - t(a));
  return before[0] ?? null;
}

export async function judge(nv: NewVersion, look: Lookups, now: Date): Promise<Verdict> {
  const base = { name: nv.name, version: nv.version };
  if (nv.unregistered) {
    return { ...base, ageDays: null, ok: false, reasons: [`not from the npm registry (${nv.unregistered}), so it cannot be dated`] };
  }
  let doc: Packument;
  try {
    doc = await look.packument(nv.name);
  } catch (e) {
    return { ...base, ageDays: null, ok: false, reasons: [`registry lookup failed: ${(e as Error).message}`] };
  }
  const published = Date.parse(doc.time?.[nv.version] ?? '');
  const meta = doc.versions?.[nv.version];
  if (Number.isNaN(published) || !meta) {
    return { ...base, ageDays: null, ok: false, reasons: ['the registry has no publish date for this version'] };
  }
  const ageDays = Math.floor((now.getTime() - published) / DAY_MS);
  if (ageDays >= MIN_AGE_DAYS) return { ...base, ageDays, ok: true, reasons: [] };

  const reasons: string[] = [`published ${ageDays} day${ageDays === 1 ? '' : 's'} ago, under ${MIN_AGE_DAYS}`];
  const prev = replaced(nv, doc);
  if (!prev) {
    reasons.push('new to the lockfile, so it is not a security fix of something already here');
    return { ...base, ageDays, ok: false, reasons };
  }
  const prevMeta = doc.versions[prev]!;
  const fails: string[] = [];

  // 1. A reviewed advisory names this exact version as the fix.
  try {
    const patched = await look.patchedVersions(nv.name);
    if (!patched.includes(nv.version)) fails.push('no reviewed advisory names this version as its fix');
  } catch (e) {
    fails.push(`advisory lookup failed: ${(e as Error).message}`);
  }

  // 2. Provenance no weaker than the version it replaces, and from the same repo.
  try {
    const was = await look.provenanceRepo(nv.name, prev, prevMeta);
    const now_ = await look.provenanceRepo(nv.name, nv.version, meta);
    if (was && !now_) fails.push(`${prev} was built with provenance and this version is not`);
    else if (was && now_ && was !== now_) fails.push(`provenance moved from ${was} to ${now_}`);
  } catch (e) {
    fails.push(`provenance lookup failed: ${(e as Error).message}`);
  }

  // 3. No install script the previous version lacked.
  const addedScripts = INSTALL_SCRIPTS.filter((s) => meta.scripts?.[s] && !prevMeta.scripts?.[s]);
  if (addedScripts.length) fails.push(`adds an install script (${addedScripts.join(', ')})`);

  // 4. No dependency the previous version lacked.
  const prevDeps = new Set([...keys(prevMeta.dependencies), ...keys(prevMeta.optionalDependencies)]);
  const addedDeps = [...keys(meta.dependencies), ...keys(meta.optionalDependencies)].filter((d) => !prevDeps.has(d));
  if (addedDeps.length) fails.push(`adds dependencies (${addedDeps.join(', ')})`);

  if (fails.length) return { ...base, ageDays, ok: false, reasons: [...reasons, ...fails] };
  return { ...base, ageDays, ok: true, reasons: [...reasons, `passes as a security fix of ${prev}`] };
}

export async function gate(
  pairs: { file: string; base: Lockfile; head: Lockfile }[],
  look: Lookups,
  opts: { now: Date; labels: string[] },
): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  let failed = 0;
  for (const { file, base, head } of pairs) {
    const fresh = newVersions(base, head);
    const verdicts = await Promise.all(fresh.map((nv) => judge(nv, look, opts.now)));
    const notable = verdicts.filter((v) => !v.ok || v.reasons.length);
    lines.push(`${file}: ${fresh.length} new version(s), ${notable.length} under ${MIN_AGE_DAYS} days or undated`);
    for (const v of notable) {
      lines.push(`  ${v.ok ? 'ok  ' : 'FAIL'} ${v.name}@${v.version}`);
      for (const r of v.reasons) lines.push(`         ${r}`);
      if (!v.ok) failed++;
    }
  }
  if (!failed) return { ok: true, lines };
  if (opts.labels.includes(OVERRIDE_LABEL)) {
    lines.push(`${failed} version(s) failed, passed by the ${OVERRIDE_LABEL} label.`);
    return { ok: true, lines };
  }
  lines.push(
    `${failed} version(s) failed. Wait until they are ${MIN_AGE_DAYS} days old, or, after reading them, ` +
      `a maintainer adds the ${OVERRIDE_LABEL} label (that re-runs this check).`,
  );
  return { ok: false, lines };
}

// ---- Network lookups (not used by the tests) ----

async function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(url, { headers: { accept: 'application/json', ...headers } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

export function networkLookups(token?: string): Lookups {
  const gh: Record<string, string> = { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const packuments = new Map<string, Promise<Packument>>();
  return {
    packument(name) {
      if (!packuments.has(name)) packuments.set(name, getJson(REGISTRY + name.replaceAll('/', '%2f')));
      return packuments.get(name)!;
    },
    async patchedVersions(name) {
      const out: string[] = [];
      let url: string | null = `https://api.github.com/advisories?ecosystem=npm&type=reviewed&per_page=100&affects=${encodeURIComponent(name)}`;
      while (url) {
        const res: Response = await fetch(url, { headers: gh });
        if (!res.ok) throw new Error(`${res.status} from GitHub advisories`);
        for (const adv of (await res.json()) as any[]) {
          if (adv.withdrawn_at) continue;
          for (const v of adv.vulnerabilities ?? []) {
            if (v.package?.ecosystem === 'npm' && v.package?.name === name && v.first_patched_version) out.push(v.first_patched_version);
          }
        }
        url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1] ?? null;
      }
      return out;
    },
    async provenanceRepo(name, version, meta) {
      if (!meta.dist?.attestations?.provenance) return null;
      const doc = await getJson(meta.dist.attestations.url ?? `${REGISTRY}-/npm/v1/attestations/${name}@${version}`);
      for (const a of doc.attestations ?? []) {
        if (!String(a.predicateType).startsWith('https://slsa.dev/provenance/')) continue;
        const stmt = JSON.parse(Buffer.from(a.bundle?.dsseEnvelope?.payload ?? '', 'base64').toString('utf8'));
        const p = stmt.predicate ?? {};
        const repo = p.buildDefinition?.externalParameters?.workflow?.repository ?? p.invocation?.configSource?.uri;
        if (repo) return String(repo).replace(/^git\+/, '').replace(/\.git$/, '').replace(/@.*$/, '');
      }
      throw new Error(`provenance for ${name}@${version} names no repository`);
    },
  };
}

function gitShowJson(ref: string, file: string): Lockfile {
  try {
    return JSON.parse(execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
  } catch {
    return {}; // the file is new in this pull request
  }
}

async function main() {
  const [baseRef, ...files] = process.argv.slice(2);
  if (!baseRef) throw new Error('usage: age-gate.ts <base-ref> [lockfile ...]');
  const lockfiles = files.length ? files : ['package-lock.json', '.mcp/package-lock.json'];
  const { readFileSync, existsSync } = await import('node:fs');
  const pairs = lockfiles
    .filter((f) => existsSync(f))
    .map((file) => ({ file, base: gitShowJson(baseRef, file), head: JSON.parse(readFileSync(file, 'utf8')) as Lockfile }));
  const labels = (process.env.PR_LABELS ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const { ok, lines } = await gate(pairs, networkLookups(process.env.GH_TOKEN), { now: new Date(), labels });
  console.log(lines.join('\n'));
  if (!ok) process.exit(1);
}

// Run only as a script, not when the tests import it.
if (process.argv[1]?.endsWith('age-gate.ts')) {
  main().catch((e) => {
    console.error(`age gate could not run: ${e.message}`);
    process.exit(1);
  });
}
