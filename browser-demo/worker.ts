/// <reference lib="webworker" />
/**
 * Prism with no server. This service worker answers everything the pages ask
 * for: /api from Prism's own route handlers over a Postgres compiled to
 * WebAssembly, and the pages themselves from copies saved at build time.
 * Nothing a visitor does leaves their browser, and it is gone once the
 * browser puts the worker to sleep.
 */
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { setDatabase } from './shims/db-client';
import { cookieHeader, onPageCookie, setRequestHeaders } from './shims/next-headers';
import { BASE, counter, routes, pages, schemaSql } from 'demo:generated';
import { demoWeather } from './weather';
import { arrange } from './household';

declare const self: ServiceWorkerGlobalScope;
const realFetch = self['fetch'].bind(self);
const asset = async (name: string) => {
  const r = await realFetch(`${BASE}/_demo/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r;
};

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;

async function start(): Promise<void> {
  const [pg, init, fs] = await Promise.all([
    WebAssembly.compileStreaming(asset('pglite.wasm')),
    WebAssembly.compileStreaming(asset('initdb.wasm')),
    asset('pglite.data').then((r) => r.blob()),
  ]);
  const db = await PGlite.create({ pgliteWasmModule: pg, initdbWasmModule: init, fsBundle: fs });
  await db.exec(`SET TIME ZONE 'UTC'; SELECT set_config('prism.process_timezone','UTC',false), set_config('prism.db_default_timezone','UTC',false);`);
  await db.exec(schemaSql);
  setDatabase(db);
  await arrange(call);
}
let ready: Promise<void> | null = null;
const boot = () => (ready ??= start().catch((e) => { ready = null; throw e; }));

/** Run one of Prism's route handlers, as its server would. */
async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const u = new URL(url, self.location.origin);
  const method = (init.method ?? 'GET').toUpperCase();
  if (u.pathname === '/api/weather' && method === 'GET') return Response.json(demoWeather());
  for (const [pattern, names, load] of routes) {
    const m = pattern.exec(u.pathname);
    if (!m) continue;
    const mod = load() as Record<string, Handler | undefined>;
    const handler = mod[method] ?? (method === 'HEAD' ? mod.GET : undefined);
    if (!handler) return Response.json({ error: 'Method not allowed' }, { status: 405 });
    const params: Record<string, string | string[]> = {};
    names.forEach((n: string, i: number) => {
      const raw = m[i + 1] ?? '';
      params[n.replace('...', '')] = n.startsWith('...') ? raw.split('/').map(decodeURIComponent) : decodeURIComponent(raw);
    });
    const req = new NextRequest(u, init as ConstructorParameters<typeof NextRequest>[1]);
    const cookies = cookieHeader();
    Object.defineProperty(req, 'cookies', { value: {
      get: (n: string) => { const v = cookies.split('; ').find((c) => c.startsWith(`${n}=`)); return v ? { name: n, value: decodeURIComponent(v.slice(n.length + 1)) } : undefined; },
      has: (n: string) => cookies.split('; ').some((c) => c.startsWith(`${n}=`)),
      getAll: () => [],
    } });
    setRequestHeaders(req.headers);
    try {
      return await handler(req, { params: Promise.resolve(params) });
    } catch (e) {
      console.error('[demo]', method, u.pathname, e);
      return Response.json({ error: 'Not available in the demo' }, { status: 500 });
    }
  }
  return Response.json({ error: 'Not found' }, { status: 404 });
}

const saved = new Map<string, Promise<string>>();
/** A saved page's text, fetched once for as long as the worker is awake. */
function savedText(name: string): Promise<string> {
  const text = saved.get(name) ?? asset(`pages/${name}`).then((r) => r.text());
  saved.set(name, text);
  text.catch(() => saved.delete(name));
  return text;
}

/** A saved page, or its data for a move within the app. */
async function page(path: string, kind: 'html' | 'rsc', framed = false): Promise<Response | null> {
  const clean = path.replace(/\/$/, '') || '/';
  for (const [pattern, file, mark] of pages) {
    const m = pattern.exec(clean);
    if (!m) continue;
    let text = await savedText(`${file}.${kind}`);
    // The visit counter; the editor's preview is not another visit.
    if (kind === 'html' && !framed) text = text.replace('<head>', () => `<head>${counter}`);
    if (mark) text = text.replaceAll(mark, encodeURIComponent(decodeURIComponent(m[1]!)));
    return new Response(text, { headers: { 'content-type': kind === 'html' ? 'text/html; charset=utf-8' : 'text/x-component', vary: 'rsc' } });
  }
  return null;
}

onPageCookie(async (name, value) => {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ demoCookie: { name, value } });
});
self.addEventListener('install', () => { void self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (e.origin !== self.location.origin) return;
  // A page's heartbeat keeps the worker, and so the visitor's changes, awake.
  const port = e.ports[0];
  e.waitUntil(boot().then(() => port?.postMessage({ ready: true, cookies: cookieHeader() }), (err) => port?.postMessage({ error: String(err) })));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  const inside = u.pathname === BASE || u.pathname.startsWith(`${BASE}/`);
  // The docs site around the demo, such as the styling of its "not found" page.
  if (!inside && u.pathname.startsWith(BASE.slice(0, BASE.lastIndexOf('/') + 1))) return;
  // Prism asks for some addresses from the root of the site; they mean this folder.
  const path = (inside ? u.pathname.slice(BASE.length) : u.pathname) || '/';
  if (path.startsWith('/api/')) {
    e.respondWith((async () => {
      const { method, headers } = e.request;
      const body = method === 'GET' || method === 'HEAD' ? undefined : await e.request.arrayBuffer();
      await boot();
      return call(path + u.search, { method, headers, body: body?.byteLength ? body : undefined });
    })());
  } else if (e.request.headers.has('next-router-prefetch')) {
    // Next asks ahead for an outline of each page it links to. The demo has only
    // whole pages, and given one of those Next asks again at once, without end.
    e.respondWith(new Response(null, { status: 204 }));
  } else if (e.request.headers.get('rsc') || u.searchParams.has('_rsc')) {
    e.respondWith(page(path, 'rsc').then((r) => r ?? new Response(null, { status: 404 })));
  } else if (e.request.mode === 'navigate') {
    e.respondWith(page(path, 'html', e.request.destination === 'iframe').then((r) => r ?? realFetch(e.request)));
  } else if (!inside) {
    e.respondWith(realFetch(BASE + path + u.search));
  }
});
