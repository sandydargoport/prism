/**
 * public/sw.js, run with a stand-in for the browser: which page loads it
 * replaces with "Reconnecting to Prism" (#1708). e2e/reconnecting.spec.ts
 * covers the page itself in a real browser.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { runInNewContext } from 'vm';

const source = readFileSync(resolve(__dirname, '../../../public/sw.js'), 'utf8');

function load(path: string, answer: () => Promise<{ status: number }>, mode = 'navigate') {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (type: string, fn: (e: unknown) => void) => { handlers[type] = fn; }, skipWaiting: jest.fn() };
  runInNewContext(source, { self, fetch: answer, URL, caches: {}, Response: class { constructor(public body: string, public init: { status: number }) {} } });
  let result: Promise<{ body?: string; status?: number }> | null = null;
  handlers.fetch!({
    request: { mode, method: 'GET', url: `https://prism.example.com${path}` },
    respondWith: (r: typeof result) => { result = r; },
  });
  return result as Promise<{ body?: string; status?: number }> | null;
}

it.each([
  ['no answer', () => Promise.reject(new Error('offline'))],
  ['a proxy saying 502', () => Promise.resolve({ status: 502 })],
  ['a tunnel saying 530', () => Promise.resolve({ status: 530 })],
])('shows the reconnecting page for %s', async (_what, answer) => {
  expect((await load('/calendar', answer))?.body).toContain('Reconnecting to Prism');
});

it.each([200, 404, 500])('leaves a page Prism answered with %d alone', async (status) => {
  expect(await load('/calendar', () => Promise.resolve({ status }))).toEqual({ status });
});

it('stays out of API calls and the files a page loads', () => {
  const answer = () => Promise.resolve({ status: 200 });
  expect(load('/api/auth/google', answer)).toBeNull();
  expect(load('/_next/static/chunks/main.js', answer, 'no-cors')).toBeNull();
});
