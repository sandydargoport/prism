#!/usr/bin/env node
/**
 * Builds the browser demo into browser-demo/out: plain files any static host
 * can serve, with no server behind them. `npm run demo:build` builds Prism for
 * the demo's address first; this uses its standalone output to save a copy of
 * each page.
 */
import { PGlite } from '@electric-sql/pglite';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = join(here, 'out');
const require = createRequire(join(root, 'package.json'));
const esbuild = require('esbuild');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');

// The path the demo lives under. Prism has to have been built for it too.
const BASE = '/prism/demo';
if (JSON.parse(read('.next/routes-manifest.json')).basePath !== BASE) throw new Error('Run `npm run demo:build`');
// The docs site's visit counter, counting page loads only.
const token = /provider: cloudflare\s+token: (\w+)/.exec(read('mkdocs.yml'))[1];
const counter = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${token}", "spa": false}'></script>`;
const placed = (f) => readFileSync(join(here, f), 'utf8').replaceAll('%BASE%', BASE);

function find(dir, name, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : find(join(dir, e.name), name, `${prefix}/${e.name}`)) : e.name === name ? [prefix] : []);
}
/** Next's order: a fixed segment before a [param], a [param] before [...rest]. */
const rank = (p) => p.split('/').map((s) => (s.startsWith('[...') ? '2' : s.startsWith('[') ? '1' : `0${s}`)).join('/');
const byRank = (a, b) => (rank(a) < rank(b) ? -1 : 1);
const pattern = (p) => `/^${p.split('/').filter(Boolean).map((s) => `\\/${s.startsWith('[...') ? '(.+)' : s.startsWith('[') ? '([^/]+)' : s.replace(/[\\^$.*+?()[\]{}|\-]/g, '\\$&')}`).join('') || '\\/'}$/`;
const names = (p) => [...p.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);

/** A value written into the generated script. */
const lit = (v) => JSON.stringify(v).replace(/[<>\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

const MARK = 'demo-page-mark';
const routes = find(join(root, 'src/app/api'), 'route.ts', '/api').sort(byRank);
// The set-up wizard has nothing to do in a house that is already set up.
const pages = find(join(root, 'src/app'), 'page.tsx').filter((p) => !p.startsWith('/setup')).sort(byRank);
const fileOf = (p) => (p === '' ? 'index' : p.slice(1).replace(/\[[^\]]+\]/g, '_').replaceAll('/', '.'));

const schema = [
  read('src/lib/db/init/01-init.sql').replace(/CREATE EXTENSION[^;]*;/gi, ''),
  read('src/lib/db/init/02-schema.sql'),
  ...readdirSync(join(root, 'drizzle')).filter((f) => f.endsWith('.sql')).sort().map((f) => read('drizzle', f)),
].join('\n;\n');

const generated = `
export const BASE = ${lit(BASE)};
export const counter = ${lit(counter)};
export const routes = [${routes.map((r) => `[${pattern(r)}, ${lit(names(r))}, () => require(${lit(join(root, 'src/app', r, 'route.ts'))})]`).join(',\n')}];
export const pages = [${pages.map((p) => `[${pattern(p)}, ${lit(fileOf(p))}, ${names(p).length ? lit(MARK) : 'null'}]`).join(',\n')}];`;

const shim = (f) => join(here, 'shims', f);
const NODE = /^(node:)?(fs|path|os|child_process|util|stream|zlib|dns|net|tls|http|http2|https|url|events|buffer|assert|querystring|async_hooks|worker_threads|diagnostics_channel|perf_hooks|timers|console|module|process|sqlite)(\/.*)?$/;
const plugin = {
  name: 'browser-demo',
  setup(b) {
    const swap = { 'next/server': 'next-server.ts', 'next/headers': 'next-headers.ts', redis: 'redis.ts', crypto: 'crypto.ts', 'node:crypto': 'crypto.ts', postgres: 'postgres.ts', 'drizzle-orm/postgres-js': 'postgres-js.ts' };
    b.onResolve({ filter: /^(next\/(server|headers)|redis|(node:)?crypto|postgres|drizzle-orm\/postgres-js)$/ }, (a) => ({ path: shim(swap[a.path]) }));
    b.onResolve({ filter: /db\/client$|^\.\/client$/ }, (a) =>
      (resolve(a.path.startsWith('@/') ? join(root, 'src', a.path.slice(2)) : join(a.resolveDir, a.path)) === join(root, 'src/lib/db/client') ? { path: shim('db-client.ts') } : undefined));
    b.onResolve({ filter: /^demo:/ }, (a) => ({ path: a.path, namespace: 'demo' }));
    b.onLoad({ filter: /generated/, namespace: 'demo' }, () => ({ contents: generated, resolveDir: root }));
    b.onLoad({ filter: /seed/, namespace: 'demo' }, () => ({
      // seed.ts runs as a script; here the worker waits for it instead.
      contents: read('src/lib/db/seed.ts').replace('process.exit(0);', '').replace(/seed\(\)\.catch\([\s\S]*$/, 'export const seeded = seed();'),
      loader: 'ts', resolveDir: join(root, 'src/lib/db'),
    }));
    // postgres.js gives raw queries back as a list of rows; so must this.
    b.onLoad({ filter: /drizzle-orm\/pglite\/session\.js$/ }, (a) => ({
      contents: readFileSync(a.path, 'utf8').replace('return await client.query(queryString, params, rawQueryConfig);', 'return (await client.query(queryString, params, rawQueryConfig)).rows;'),
    }));
    // Files, image tools and outside services do not exist here.
    b.onResolve({ filter: NODE }, (a) => ({ path: a.path, namespace: 'none' }));
    b.onResolve({ filter: /^(sharp|undici|puppeteer-core|node-ical|tsdav)$/ }, (a) => ({ path: a.path, namespace: 'none' }));
    b.onLoad({ filter: /.*/, namespace: 'none' }, (a) => ({
      contents: `const none = new Proxy(function () {}, { get: (_t, k) => (k === '__esModule' || k === 'then' ? undefined : k === Symbol.toPrimitive || k === 'toString' ? () => '' : none), apply: () => { throw new Error('${a.path} is not available in the demo'); }, construct: () => none }); module.exports = ${/path$/.test(a.path) ? `Object.assign(Object.create(none), { join: (...p) => p.join('/'), resolve: (...p) => p.join('/'), basename: (p) => p.split('/').pop(), extname: (p) => (/\\.[^.]+$/.exec(p) || [''])[0], dirname: (p) => p.split('/').slice(0, -1).join('/'), sep: '/' })` : 'none'};`,
    }));
  },
};

async function worker() {
  const env = { NODE_ENV: 'production', DATABASE_URL: 'demo', REDIS_URL: 'demo', SESSION_SECRET: 'the-browser-demo-has-no-secrets', PRISM_DISABLE_TELEMETRY: '1' };
  const r = await esbuild.build({
    entryPoints: [join(here, 'worker.ts')], outfile: join(out, 'sw.js'), bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
    minify: !process.env.DEMO_DEBUG, legalComments: 'none', metafile: true, logLevel: 'error', tsconfig: join(root, 'tsconfig.json'), plugins: [plugin],
    // Prism's routes may not reach the internet from a visitor's browser.
    define: { fetch: '__noFetch', 'globalThis.fetch': '__noFetch', 'import.meta.url': 'self.location.href', 'process.env.NODE_ENV': '"production"' },
    banner: { js: `var global=self,process={env:${JSON.stringify(env)},versions:{},platform:'browser',cwd:()=>'/',on(){},exit(){},nextTick:(f,...a)=>queueMicrotask(()=>f(...a)),uptime:()=>1,memoryUsage:()=>({rss:0,heapUsed:0,heapTotal:0})},__noFetch=()=>Promise.reject(new TypeError('The demo does not use the internet'));if(!self.Buffer)self.Buffer={from:(s)=>typeof s==='string'?new TextEncoder().encode(s):new Uint8Array(s),isBuffer:()=>false,alloc:(n)=>new Uint8Array(n),byteLength:(s)=>new TextEncoder().encode(s).length};` },
  });
  return Object.values(r.metafile.outputs)[0].bytes;
}

/**
 * Prism's empty database, made here so the visitor's browser does not have to.
 * Making it takes a second Postgres, and Postgres sets itself up for a server.
 * In Safari that added about 400 MB, and an iPhone closes a page that uses too much.
 */
async function database() {
  const db = await PGlite.create({
    postgresqlconf: ['shared_buffers=4MB', 'wal_buffers=64kB', 'max_connections=5', 'min_wal_size=2MB', 'max_wal_size=8MB'],
    initDbStartParams: ['--wal-segsize=1'],
  });
  await db.exec(`SET TIME ZONE 'UTC'; SELECT set_config('prism.process_timezone','UTC',false), set_config('prism.db_default_timezone','UTC',false);`);
  await db.exec(schema);
  // Two spare copies Postgres makes new databases from. The demo has just the one.
  await db.exec('UPDATE pg_database SET datistemplate = false');
  await db.exec('DROP DATABASE template0');
  await db.exec('DROP DATABASE template1');
  await db.exec('CHECKPOINT');
  const files = await db.dumpDataDir('gzip');
  writeFileSync(join(out, '_demo/database.tgz'), Buffer.from(await files.arrayBuffer()));
  await db.close();
}

async function savePages() {
  const standalone = join(root, '.next/standalone');
  if (!existsSync(join(standalone, 'server.js'))) throw new Error('Run `npm run demo:build`');
  const port = 3400 + Math.floor(Math.random() * 400);
  // No database: every page draws its frame without one, and the demo fills it in.
  const server = spawn(process.execPath, ['server.js'], { cwd: standalone, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOSTNAME: '127.0.0.1', DATABASE_URL: 'postgresql://127.0.0.1:1/none', REDIS_URL: '', PRISM_DISABLE_TELEMETRY: '1' } });
  const at = `http://127.0.0.1:${port}${BASE}`;
  try {
    for (let i = 0; ; i++) {
      try { await fetch(`${at}/login`); break; } catch (e) { if (i > 100) throw e; await new Promise((r) => setTimeout(r, 200)); }
    }
    const bridge = placed('bridge.js');
    mkdirSync(join(out, '_demo/pages'), { recursive: true });
    await Promise.all(pages.map(async (p) => {
      const url = at + (p.replace(/\[[^\]]+\]/g, MARK) || '');
      for (const kind of ['html', 'rsc']) {
        const r = await fetch(kind === 'rsc' ? `${url}?_rsc=demo` : url, { headers: kind === 'rsc' ? { RSC: '1' } : {}, redirect: kind === 'rsc' ? 'follow' : 'manual' });
        if (r.status !== 200) throw new Error(`${p || '/'} (${kind}): ${r.status}`);
        let text = await r.text();
        if (kind === 'html') text = text.replace(/<head>/, () => `<head><script>${bridge}</script>`).replace(/<link rel="manifest"[^>]*>/, '');
        writeFileSync(join(out, '_demo/pages', `${fileOf(p)}.${kind}`), text);
      }
    }));
  } finally { server.kill(); }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, '_demo'), { recursive: true });
cpSync(join(root, 'public'), out, { recursive: true, filter: (f) => !/\/(sw|workbox-[^/]*|worker-[^/]*)\.js(\.map)?$/.test(f) });
cpSync(join(root, '.next/static'), join(out, '_next/static'), { recursive: true });
// A whole-page move to /settings has to become one to BASE/settings. A page's
// `location` cannot be replaced, so the scripts call the bridge instead.
for (const f of readdirSync(join(out, '_next/static'), { recursive: true }).filter((f) => f.endsWith('.js'))) {
  const file = join(out, '_next/static', f);
  const js = readFileSync(file, 'utf8');
  const moved = js.replace(/(window|\))\.location\.assign\(/g, '$1.demoGo(').replace(/\bwindow\.location\.href=(?!=)/g, 'window.demoHref=');
  if (moved !== js) writeFileSync(file, moved);
}
const pglite = dirname(require.resolve('@electric-sql/pglite'));
for (const f of ['pglite.wasm', 'pglite.data']) cpSync(join(pglite, f), join(out, '_demo', f));
// Every page's address answers with the start page until the worker is there.
const start = placed('start.html');
for (const p of pages.filter((p) => !p.includes('['))) {
  mkdirSync(join(out, p), { recursive: true });
  writeFileSync(join(out, p, 'index.html'), start);
}
const [bytes] = await Promise.all([worker(), savePages(), database()]);
console.log(`browser-demo/out: ${pages.length} pages, ${routes.length} routes, worker ${(bytes / 1e6).toFixed(1)} MB`);
