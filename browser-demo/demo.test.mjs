#!/usr/bin/env node
/** Opens browser-demo/out in a browser and uses it the way a visitor would. */
import { chromium, devices, firefox, webkit } from '@playwright/test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), 'out');
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', json: 'application/json', svg: 'image/svg+xml' };
// Serves the files as GitHub Pages does: under a path, a folder's address
// ending in a slash, and nothing at all outside the demo's own folder.
const BASE = '/prism/demo';
let asked = 0;
let missing = false; // the test is asking for a page that is not there
const server = createServer((req, res) => {
  asked++;
  const { pathname } = new URL(req.url, 'http://x');
  const path = decodeURIComponent(pathname);
  let file = join(out, path.slice(BASE.length));
  const inside = (path === BASE || path.startsWith(`${BASE}/`)) && file.startsWith(out) && existsSync(file);
  if (inside && statSync(file).isDirectory()) {
    if (!path.endsWith('/')) { res.writeHead(301, { location: `${pathname}/` }); res.end(); return; }
    file = join(file, 'index.html');
  }
  if (path === '/prism/site.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end('body{color:rgb(1,2,3)}'); return; }
  if (!inside || !existsSync(file)) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<link rel="stylesheet" href="/prism/site.css">Not found'); return; }
  res.writeHead(200, { 'content-type': types[file.split('.').pop()] ?? 'application/octet-stream' });
  // Test runs are not visitors: the visit counter's script never leaves here.
  res.end(/(\.html|\/sw\.js)$/.test(file) ? readFileSync(file, 'utf8').replaceAll('https://static.cloudflareinsights.com/beacon.min.js', 'data:text/javascript,') : readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const origin = `http://localhost:${server.address().port}`;
const base = origin + BASE;
if (process.argv[2] === 'serve') { console.log(base); await new Promise(() => {}); }

// chromium, firefox or webkit; WebKit is the one on an iPhone, at its size.
const name = process.argv[2] ?? 'chromium';
const phone = name === 'webkit';
const browser = await { chromium, firefox, webkit }[name].launch({ executablePath: process.env.CHROME || undefined });
const context = await browser.newContext(phone ? devices['iPhone 13'] : { viewport: { width: 1440, height: 810 } });
const page = await context.newPage();
let moves = 0;
page.on('framenavigated', () => { moves++; });
const problems = [];
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) problems.push(name); };
context.on('request', (r) => { if (/cloudflareinsights/.test(r.url())) check('the test run was counted as a visit', false); });
// WebKit reports a request dropped by leaving the page as an error.
page.on('pageerror', (e) => { if (!/due to access control checks/.test(e.message)) check(`page error: ${e.message}`, false); });
context.on('response', (r) => {
  const u = new URL(r.url());
  if (u.origin !== origin || r.status() < 400 || (missing && u.pathname === `${BASE}/nope`)) return;
  const wrong = `${r.status()} ${u.pathname}`;
  if (name !== 'firefox') { check(wrong, false); return; }
  // Firefox sends a request past the worker when the page asking is being
  // left. It is only a problem if that page is still there afterwards.
  const at = moves;
  setTimeout(() => { if (moves === at) check(wrong, false); else console.log('left', wrong); }, 1500);
});
const has = (text) => page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout: 20_000 }).then(() => true, () => false);
const api = (method, url, body) => page.evaluate(async ([m, u, b]) => {
  const r = await fetch(u, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) });
  return { ok: r.ok, body: await r.json().catch(() => null) };
}, [method, url, body]);

const started = Date.now();
await page.goto(base);
check('opens on the dashboard', await has(phone ? 'chores due' : 'Empty dishwasher'));
console.log(`     in ${((Date.now() - started) / 1000).toFixed(1)} s`);
// GitHub Pages turns away a visitor who asks for too much, and a page left
// open must not keep asking.
const opened = asked;
await page.waitForTimeout(5000);
check(`a visit asks for under 250 files (${opened})`, opened < 250);
check(`an open page stays quiet (${asked - opened} in 5 s)`, asked - opened < 40);


check('fits the screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
check('counts the visit', await page.locator('script[data-cf-beacon*="token"]').count() === 1);

await page.evaluate(() => { window.stayed = true; });
await page.locator('a[href$="/chores"]').first().dispatchEvent('click');
await page.waitForURL('**/chores');
check('the menu moves without a reload', await page.evaluate(() => window.stayed === true));
check('chores are listed by person', await has('Anyone'));
await page.goto(`${base}/settings`);
await page.evaluate(() => window.demoGo('/tasks'));
await page.waitForURL(`${base}/tasks`);
check('a whole-page move stays in the demo', true);

// The editor draws the dashboard in a frame, and Done goes back to it.
await page.goto(`${base}/d/default-dashboard?edit=1`);
const preview = page.frameLocator('[data-remote-frame]');
check('the editor shows the dashboard', await preview.locator('[data-editor-widget]').first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
// A phone draws the whole preview at its own sharpness, and a wall-sized one ran an iPhone out of memory.
if (phone) check('the preview is a size a phone can draw', await page.locator('iframe').evaluate((f) => f.contentWindow.innerWidth <= 1280));
if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${browser.browserType().name()}-editor.png`) });
check('only the page itself is counted, and not the preview', await preview.locator('script[data-cf-beacon]').count() === 0);
await page.getByRole('button', { name: 'Done', exact: true }).first().click();
check('Done goes back to the dashboard', await page.waitForURL((u) => u.pathname.startsWith(BASE) && !/edit/.test(u.pathname + u.search), { timeout: 15_000 }).then(() => true, () => false));

// An address the demo has no page for gets the docs site's own page, whole.
missing = true;
await page.goto(`${base}/nope`);
check('a wrong address keeps the styling of its page', await page.evaluate(() => getComputedStyle(document.body).color) === 'rgb(1, 2, 3)');
missing = false;

const { body: { chores } } = await api('GET', '/api/chores');
const chore = chores.find((c) => c.title === 'Empty dishwasher');
const points = async () => (await api('GET', '/api/points')).body.points.find((p) => p.name === 'Emma').weekly;
const before = await points();
await api('POST', `/api/chores/${chore.id}/complete`, { completedBy: chore.assignedTo.id });
check('a finished chore earns its points', (await points()) === before + chore.pointValue);

const { body: { lists } } = await api('GET', '/api/shopping-lists');
await api('POST', '/api/shopping-items', { listId: lists[0].id, name: 'Marshmallows' });
const { body: { calendars } } = await api('GET', '/api/calendars');
const at = new Date();
at.setHours(12, 30, 0, 0);
await api('POST', '/api/events', { title: 'Tea with Gran', calendarSourceId: calendars[0].id, startTime: at.toISOString(), endTime: new Date(+at + 36e5).toISOString() });
await page.goto(`${base}/shopping`);
check('a new shopping item survives a reload', await has('Marshmallows'));
await page.goto(`${base}/calendar`);
check('a new event survives a reload', await has('Tea with Gran'));

// The travel map needs WebGL, which Firefox has none of on a machine with no screen.
const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
for (const name of ['meals', 'recipes', 'tasks', 'goals', 'travel', 'weekend', 'messages', 'photos', 'wishes', 'maintenance', 'babysitter', 'help', 'settings']) {
  if (name === 'travel' && !webgl) { console.log('skip /travel: no WebGL here'); continue; }
  await page.goto(`${base}/${name}`);
  await page.waitForTimeout(900);
  const text = await page.innerText('body');
  check(`/${name}`, text.trim().length > 40 && !/went wrong|Application error|isn.t part/i.test(text));
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${browser.browserType().name()}-${name}.png`) });
}
await browser.close();
server.close();
if (problems.length) process.exit(1);
