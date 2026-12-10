/**
 * A calendar feed comes from outside, so its fetch has a time limit, a size
 * limit and an event cap (#1525). Each ends in an error the calendar sync
 * stores as the calendar's sync error.
 */
import { fetchIcal } from '../fetchIcal';

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

const limits = { timeoutMs: 200, maxBytes: 64 * 1024, maxEvents: 3 };

function feed(events: number): string {
  const one = (i: number) => `BEGIN:VEVENT\r\nUID:${i}@example.com\r\nDTSTART:20260101T100000Z\r\nSUMMARY:Thing\r\nEND:VEVENT\r\n`;
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${Array.from({ length: events }, (_, i) => one(i)).join('')}END:VCALENDAR\r\n`;
}

function serve(body: BodyInit, headers: Record<string, string> = {}) {
  global.fetch = jest.fn().mockResolvedValue(new Response(body, { status: 200, headers })) as unknown as typeof fetch;
}

it('parses a feed within every limit', async () => {
  serve(feed(2));
  const parsed = await fetchIcal('https://example.com/a.ics', limits);
  expect(Object.values(parsed).filter((c) => c?.type === 'VEVENT')).toHaveLength(2);
});

it('refuses a feed with more events than the cap', async () => {
  serve(feed(4));
  await expect(fetchIcal('https://example.com/a.ics', limits)).rejects.toThrow('more than 3 events');
});

it('refuses a feed larger than the size limit, even with no length header', async () => {
  const chunk = new TextEncoder().encode('X'.repeat(16 * 1024));
  let sent = 0;
  serve(new ReadableStream({
    pull(c) {
      if (sent++ < 10) c.enqueue(chunk);
      else c.close();
    },
  }));
  await expect(fetchIcal('https://example.com/a.ics', limits)).rejects.toThrow(/larger than/);
  expect(sent).toBeLessThan(10);
});

it('refuses a feed whose declared length is past the limit without reading it', async () => {
  serve('small', { 'content-length': String(limits.maxBytes + 1) });
  await expect(fetchIcal('https://example.com/a.ics', limits)).rejects.toThrow(/larger than/);
});

it('gives up on a feed that never finishes', async () => {
  global.fetch = jest.fn((_url: string, init: RequestInit) =>
    Promise.resolve(new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('BEGIN:VCALENDAR\r\n'));
        init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
      },
    }), { status: 200 })),
  ) as unknown as typeof fetch;

  await expect(fetchIcal('https://example.com/a.ics', limits)).rejects.toThrow('did not finish within');
});
