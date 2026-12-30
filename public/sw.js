/**
 * Prism's service worker: a page the server does not answer is replaced by
 * "Reconnecting to Prism", which opens the page once the server is back (#1708).
 *
 * It saves nothing. API answers must never be kept on a shared screen, and the
 * browser already caches the app's own files. The page is part of this file, so
 * there is nothing to download first and a new version replaces both at once.
 */
/* global self, caches, fetch, Response */

// The page asks what serverState() in src/lib/utils/serverState.ts asks: any
// JSON answer is Prism; a proxy in front of a stopped Prism answers with HTML.
const RECONNECTING = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Reconnecting to Prism</title>
<style>
  :root { color-scheme: light; --bg: #ffffff; --ink: #1a1a2e; --soft: #5b5b70; }
  :root.dark { color-scheme: dark; --bg: #1a1a2e; --ink: #f4f4f8; --soft: #a9a9bc; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--ink); font-family: system-ui, sans-serif; text-align: center; }
  main { padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 28px; font-weight: 600; }
  p { margin: 0; font-size: 18px; color: var(--soft); }
</style>
<script>
  try {
    var mode = localStorage.getItem('prism-theme');
    var dark = mode === 'dark' || (mode === 'dark-at-night' && localStorage.getItem('prism-theme-night-hint') === '1')
      || ((!mode || mode === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) { /* storage blocked: light */ }
</script>
</head>
<body>
<main role="status">
  <h1>Reconnecting to Prism</h1>
  <p>This page opens by itself when the server is back.</p>
</main>
<script>
  var wait = 2000;
  var timer;
  function again() { clearTimeout(timer); timer = setTimeout(ask, wait); wait = Math.min(wait * 1.5, 15000); }
  function ask() {
    var stop = new AbortController();
    var limit = setTimeout(function () { stop.abort(); }, 5000);
    fetch('/api/health', { cache: 'no-store', signal: stop.signal })
      .then(function (res) {
        if ((res.headers.get('content-type') || '').indexOf('application/json') === -1) throw new Error('not Prism');
        location.reload();
      })
      .catch(again)
      .finally(function () { clearTimeout(limit); });
  }
  addEventListener('online', function () { clearTimeout(timer); ask(); });
  again();
</script>
</body>
</html>
`;

/** A proxy in front of a stopped Prism answers 502 to 504, Cloudflare 520 to 530. */
const serverIsDown = (status) => (status >= 502 && status <= 504) || (status >= 520 && status <= 530);

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  // An earlier worker saved copies of the app here. Nothing in Prism uses them.
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  if (new URL(request.url).pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(request).then((res) => (serverIsDown(res.status) ? reconnecting() : res), reconnecting),
  );
});

function reconnecting() {
  return new Response(RECONNECTING, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
