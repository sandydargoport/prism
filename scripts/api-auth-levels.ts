/**
 * API auth levels (#1532).
 *
 * Reads every src/app/api/** /route.ts, finds the guard each exported HTTP
 * handler calls, and writes docs/api-auth-levels.md. The guard may sit in the
 * handler itself or in a function of the same file that the handler calls.
 *
 * Levels, strongest first:
 *   Parent (canX)  requireRole(auth, 'canX'), or withAuth(..., { permission: 'canX' })
 *   Auth           requireAuth() or withAuth()
 *   Everyday       requireEverydayAuth(): a person, or the wall with the PIN setting off
 *   Display        getDisplayAuth()
 *   Screen         screenOrPerson(), knownScreen(), currentDisplay(), currentDisplayId()
 *   Optional       optionalAuth()
 *   Public         none of the above; the route must be on PUBLIC_ALLOWLIST
 *
 * A handler that calls several guards (for example Display for reads by a
 * guest and Auth for a write branch) lists each of them.
 *
 * Runs on plain Node 24 (type stripping), Node built-ins only, so Repo hygiene
 * can run it before any `npm ci`.
 *
 *   node scripts/api-auth-levels.ts          write the file
 *   node scripts/api-auth-levels.ts --check  fail if the file is stale or a
 *                                            handler is unguarded and not allowlisted
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type Method = (typeof METHODS)[number];

/**
 * Handlers that are public on purpose, as "METHOD /api/path". Each one guards
 * itself another way (a signed state, a shared secret, a sign-in form) or
 * serves nothing private.
 */
export const PUBLIC_ALLOWLIST: readonly string[] = [
  'POST /api/alexa', // verifies the Alexa request signature
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'GET /api/auth/me',
  'GET /api/auth/settings-verified',
  'POST /api/auth/verify-pin',
  'GET /api/away-mode',
  'GET /api/babysitter-mode',
  'GET /api/family/[id]/avatar',
  'GET /api/guest-meals', // answers only while the guest mode is on
  'POST /api/guest-notes', // rate limited
  'GET /api/health',
  'GET /api/health/ready',
  'GET /api/setup/status',
  'GET /api/displays/pair', // answers only the browser holding the pairing cookie
  'POST /api/displays/pair', // a code that gives nothing until a parent claims it; rate limited
];

export type HandlerLevel = {
  method: Method;
  levels: string[];
};

export type RouteLevels = {
  path: string;
  handlers: HandlerLevel[];
};

const DECL = /^(?:export\s+)?(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|const\s+([A-Za-z_$][\w$]*)\s*[:=])/;

/** Splits a module into its top-level declarations, by name. */
function topLevelBlocks(source: string): Map<string, string> {
  const blocks = new Map<string, string>();
  let name: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (name) blocks.set(name, (blocks.get(name) ?? '') + buf.join('\n'));
  };
  for (const line of source.split('\n')) {
    const m = DECL.exec(line);
    if (m) {
      flush();
      name = m[1] ?? m[2] ?? null;
      buf = [line];
    } else if (/^(?:import|export\s*\{|export\s+(?:type|interface|default)|type\s|interface\s)/.test(line)) {
      flush();
      name = null;
      buf = [];
    } else {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

/** The text of a handler plus every same-file function it reaches. */
function reachableText(blocks: Map<string, string>, start: string): string {
  const seen = new Set<string>();
  const stack = [start];
  let text = '';
  while (stack.length) {
    const name = stack.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const body = blocks.get(name);
    if (body === undefined) continue;
    text += body + '\n';
    for (const m of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (blocks.has(m[1]!) && !seen.has(m[1]!)) stack.push(m[1]!);
    }
  }
  return text;
}

/** The guards one handler's text calls, strongest first. */
export function levelsOf(text: string): string[] {
  const perms = new Set<string>();
  for (const m of text.matchAll(/\brequireRole\(\s*[\w$.]+\s*,\s*['"](\w+)['"]/g)) perms.add(m[1]!);
  const usesWithAuth = /\bwithAuth\s*(?:<[^>]*>)?\(/.test(text);
  if (usesWithAuth) for (const m of text.matchAll(/\bpermission:\s*['"](\w+)['"]/g)) perms.add(m[1]!);
  const levels = [...perms].sort().map((p) => `Parent (${p})`);
  if (perms.size === 0 && (usesWithAuth || /\brequireAuth\(/.test(text))) levels.push('Auth');
  if (/\brequireEverydayAuth\(/.test(text)) levels.push('Everyday');
  if (/\bgetDisplayAuth\(/.test(text)) levels.push('Display');
  if (/\b(?:screenOrPerson|knownScreen|currentDisplay|currentDisplayId)\(/.test(text)) levels.push('Screen');
  if (/\boptionalAuth\(/.test(text)) levels.push('Optional');
  if (levels.length === 0) levels.push('Public');
  return levels;
}

/** Levels per exported HTTP handler of one route.ts source. */
export function analyseRoute(source: string): HandlerLevel[] {
  const blocks = topLevelBlocks(source);
  const out: HandlerLevel[] = [];
  for (const method of METHODS) {
    const exported = new RegExp(`^export\\s+(?:async\\s+function\\s+${method}\\b|function\\s+${method}\\b|const\\s+${method}\\b)`, 'm');
    if (!exported.test(source)) continue;
    out.push({ method, levels: levelsOf(reachableText(blocks, method)) });
  }
  return out;
}

/** "src/app/api/a/[id]/route.ts" relative to the api root -> "/api/a/[id]". */
export function routePath(relFile: string): string {
  const parts = relFile.split(sep).join('/').split('/');
  parts.pop();
  return '/api' + (parts.length ? '/' + parts.join('/') : '');
}

function findRoutes(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue;
      found.push(...findRoutes(full));
    } else if (entry === 'route.ts') {
      found.push(full);
    }
  }
  return found;
}

export function collect(apiRoot: string): RouteLevels[] {
  return findRoutes(apiRoot)
    .map((file) => ({ path: routePath(relative(apiRoot, file)), handlers: analyseRoute(readFileSync(file, 'utf8')) }))
    .filter((r) => r.handlers.length > 0)
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Handlers with no guard that the allowlist does not name. */
export function unguarded(routes: RouteLevels[], allowlist: readonly string[] = PUBLIC_ALLOWLIST): string[] {
  const allowed = new Set(allowlist);
  const bad: string[] = [];
  for (const r of routes) {
    for (const h of r.handlers) {
      const key = `${h.method} ${r.path}`;
      if (h.levels.includes('Public') && !allowed.has(key)) bad.push(key);
    }
  }
  return bad;
}

export function render(routes: RouteLevels[]): string {
  const lines = [
    '# API Auth Levels',
    '',
    '<!-- Generated by scripts/api-auth-levels.ts. Do not edit by hand: run',
    '     `node scripts/api-auth-levels.ts` and commit the result. Repo hygiene',
    '     fails when this file differs from the script output. -->',
    '',
    'The guard each API handler calls, read from the code.',
    '',
    '| Level | Guard | Meaning |',
    '|---|---|---|',
    '| **Public** | none | Open to every request. Only routes on the allowlist in the script may be public. |',
    '| **Optional** | `optionalAuth()` | Reads the session if there is one; works without it. |',
    '| **Display** | `getDisplayAuth()` | A signed-in user, or the display user on a wall display. |',
    '| **Auth** | `requireAuth()` or `withAuth()` | A PIN session or API token. 401 otherwise. |',
    '| **Everyday** | `requireEverydayAuth()` | A signed-in person, or the wall itself when the PIN setting is off. |',
    '| **Screen** | `screenOrPerson()`, `currentDisplay()` and kin | One of this install\'s screens, or a signed-in person. |',
    '| **Parent (canX)** | `requireRole(auth, \'canX\')` or `withAuth(..., { permission })` | Auth plus that permission. 403 otherwise. |',
    '',
    'A handler that lists more than one level calls each guard on a different branch.',
    '',
    `${routes.length} routes, ${routes.reduce((n, r) => n + r.handlers.length, 0)} handlers.`,
    '',
    '| Route | Method | Level |',
    '|---|---|---|',
  ];
  for (const r of routes) {
    for (const h of r.handlers) lines.push(`| \`${r.path}\` | ${h.method} | ${h.levels.join(', ')} |`);
  }
  return lines.join('\n') + '\n';
}

function main() {
  const root = process.cwd();
  const apiRoot = join(root, 'src', 'app', 'api');
  const docFile = join(root, 'docs', 'api-auth-levels.md');
  const routes = collect(apiRoot);
  const text = render(routes);
  const bad = unguarded(routes);
  if (process.argv.includes('--check')) {
    let ok = true;
    if (!existsSync(docFile) || readFileSync(docFile, 'utf8') !== text) {
      console.error('docs/api-auth-levels.md is stale. Run `node scripts/api-auth-levels.ts` and commit the result.');
      ok = false;
    }
    if (bad.length) {
      console.error('Handlers with no guard that are not on PUBLIC_ALLOWLIST in scripts/api-auth-levels.ts:');
      for (const b of bad) console.error(`  ${b}`);
      ok = false;
    }
    if (!ok) process.exit(1);
    console.log(`api-auth-levels: ${routes.length} routes up to date.`);
    return;
  }
  writeFileSync(docFile, text);
  console.log(`Wrote docs/api-auth-levels.md (${routes.length} routes).`);
  if (bad.length) console.log(`Unguarded and not allowlisted:\n  ${bad.join('\n  ')}`);
}

// Run only as a script, not when the tests import it.
if (process.argv[1]?.endsWith('api-auth-levels.ts')) main();
