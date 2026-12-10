/**
 * #1530: CalDAV and CardDAV requests go through safeFetch, so a server cannot
 * send Prism to a private address by redirecting or by handing back an href
 * that points at one. The real tsdav runs here against a stand-in server;
 * nothing may ever be requested from the private address (a reserved
 * benchmarking address, 198.18.0.0/15, which safeFetch refuses).
 */
import { discoverCalendars } from '../caldav';
import { fetchCardDAVBirthdays } from '../carddav';

const PRIVATE = 'http://198.18.0.7';
const requested: string[] = [];
const fetchMock = jest.fn();

beforeEach(() => {
  requested.length = 0;
  fetchMock.mockReset();
  (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
});

function multistatus(href: string): Response {
  const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${href}</d:href>` +
    `<d:propstat><d:prop><d:current-user-principal><d:href>${href}</d:href></d:current-user-principal>` +
    `<d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>` +
    `</d:response></d:multistatus>`;
  return new Response(xml, { status: 207, headers: { 'content-type': 'application/xml' } });
}

function server(answer: (url: string) => Response) {
  fetchMock.mockImplementation(async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    requested.push(url);
    return answer(url);
  });
}

const neverPrivate = () => expect(requested.filter((u) => u.startsWith(PRIVATE))).toEqual([]);

it('does not follow a CalDAV server that redirects to a private address', async () => {
  server(() => new Response(null, { status: 302, headers: { location: `${PRIVATE}/dav/` } }));
  await discoverCalendars('https://dav.example.org/', 'dav-user', 'secret').catch(() => undefined);
  expect(requested.length).toBeGreaterThan(0);
  neverPrivate();
});

it('does not fetch an href a CalDAV server hands back that points at a private address', async () => {
  server(() => multistatus(`${PRIVATE}/principals/dav-user/`));
  await discoverCalendars('https://dav.example.org/', 'dav-user', 'secret').catch(() => undefined);
  expect(requested.length).toBeGreaterThan(0);
  neverPrivate();
});

it('does not follow a CardDAV server that redirects to a private address', async () => {
  server(() => new Response(null, { status: 302, headers: { location: `${PRIVATE}/card/` } }));
  await fetchCardDAVBirthdays('https://dav.example.org/', 'dav-user', 'secret').catch(() => undefined);
  expect(requested.length).toBeGreaterThan(0);
  neverPrivate();
});
