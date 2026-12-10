/**
 * Outbound URL validation for endpoints that fetch user-supplied URLs.
 *
 * The threat model is server-side request forgery: a route accepts a URL
 * from the client and the server fetches it. Without a guard, the URL
 * can point at the loopback interface, RFC1918 private space, link-local
 * addresses (including the cloud metadata IP 169.254.169.254), or IPv6
 * loopback / ULA. That lets an authenticated parent (or anyone reaching
 * a setup-mode unauthenticated bypass) probe the internal network from
 * the Prism container.
 *
 * Use validatePublicUrl() before any outbound fetch whose target is
 * derived from user input. Returns the parsed URL on success and throws
 * UnsafeUrlError on rejection.
 *
 * Caveats:
 * - validatePublicUrl checks the *hostname literal* only. safeFetch also
 *   resolves the name, checks every address, and then connects to one of
 *   those addresses (pinnedFetch), so a name server cannot answer the
 *   check with one address and the connection with another (#1530).
 * - In NODE_ENV !== 'production' we allow localhost / 127.0.0.1 so
 *   developer flows that point at a local Immich or local iCal feed
 *   still work. Production builds reject those.
 */

import { pinnedFetch } from './pinnedFetch';

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

function isPrivateIPv4(host: string): boolean {
  // Match dotted-quad form. We are lenient on padding and per-octet
  // ranges since the URL parser already accepts only valid forms.
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [, a, b] = m.map(Number) as [number, number, number, number, number];
  // 10.0.0.0/8
  if (a === 10) return true;
  // 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16
  if (a === 192 && b === 168) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local + cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 0.0.0.0/8 (this network)
  if (a === 0) return true;
  // 100.64.0.0/10 (carrier-grade NAT, often used internally)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 192.0.0.0/24 (protocol assignments) and 198.18.0.0/15 (benchmarking)
  if (a === 192 && b === 0 && Number(m[3]) === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0 and up (multicast, reserved, broadcast)
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(host: string): boolean {
  // Strip surrounding brackets the URL parser leaves on bracketed IPv6.
  const stripped = host.startsWith('[') && host.endsWith(']')
    ? host.slice(1, -1)
    : host;
  const lower = stripped.toLowerCase();
  // Loopback ::1
  if (lower === '::1') return true;
  // Unspecified ::
  if (lower === '::') return true;
  // IPv4-mapped IPv6 in either dotted-quad form (::ffff:a.b.c.d) or in
  // the parser-normalized form Node produces (::ffff:7f00:1 etc). Reject
  // unconditionally: there is no legitimate server-to-server reason to
  // fetch via an IPv4-mapped IPv6 literal, and per-mapping IPv4-range
  // checks are easy to bypass via varying compression. Treat the whole
  // ::ffff:0:0/96 prefix as off-limits.
  if (lower.startsWith('::ffff:')) return true;
  // Unique local fc00::/7 (covers fc.. and fd.. prefixes)
  if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true;
  // Link-local fe80::/10
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true;
  return false;
}

function isLocalhostName(host: string): boolean {
  const lower = host.toLowerCase();
  return lower === 'localhost' || lower.endsWith('.localhost');
}

/** Strip surrounding brackets from a bracketed IPv6 literal. */
function unbracket(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

/**
 * True if `host` is an IP literal in a range a home network uses: RFC1918
 * (10/8, 172.16/12, 192.168/16), carrier-grade NAT 100.64.0.0/10 (what mesh
 * VPNs hand out), or IPv6 unique local fc00::/7. Loopback,
 * 0.0.0.0, link-local (and with it the cloud metadata address) and the other
 * reserved ranges are not in this set, so they stay refused when a caller
 * opts in with allowHomeNetwork.
 */
function isHomeNetworkAddress(host: string): boolean {
  const lower = unbracket(host).toLowerCase();
  const m = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return /^f[cd][0-9a-f]{2}:/.test(lower);
}

/**
 * True if `host` (a hostname or IP literal, port already stripped) is not
 * publicly routable: a localhost name, RFC1918 / loopback / link-local / CGNAT
 * IPv4, or a private IPv6. Used to decide when a request-derived OAuth redirect
 * URI can't be handed to a public provider (e.g. Google rejects private IPs).
 */
export function isPrivateHostname(host: string): boolean {
  const h = unbracket(host);
  return isLocalhostName(h) || isPrivateIPv4(h) || isPrivateIPv6(h);
}

/**
 * Parse PRISM_ALLOWED_INTERNAL_HOSTS into a list of allowlist entries.
 * Entries may be separated by commas, spaces, or newlines — whichever reads
 * best in your .env. Each entry is a hostname, IP literal, or IPv4 CIDR range.
 */
export function parseAllowedInternalHosts(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
}

function ipv4ToInt(s: string): number | null {
  const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1, 5).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

/** True if dotted-quad `ip` is inside an `a.b.c.d/n` IPv4 CIDR. */
function ipv4InCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split('/');
  const bits = Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ipInt = ipv4ToInt(ip);
  const rangeInt = ipv4ToInt(range ?? '');
  if (ipInt === null || rangeInt === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (rangeInt & mask);
}

/** Whether a host literal is explicitly allowlisted by the operator. */
function hostAllowed(host: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return false;
  const bare = unbracket(host).toLowerCase();
  for (const entry of allowlist) {
    if (entry.includes('/')) {
      if (ipv4InCidr(bare, entry)) return true;
    } else if (unbracket(entry).toLowerCase() === bare) {
      return true;
    }
  }
  return false;
}

/** Actionable message naming the blocked host and exactly how to allow it. */
function blockedMessage(host: string): string {
  return (
    `Address "${host}" is a private or internal network address, which Prism blocks ` +
    `by default to prevent server-side request forgery (SSRF). If this is your own ` +
    `self-hosted service, add "${host}" to PRISM_ALLOWED_INTERNAL_HOSTS in your Prism ` +
    `.env (comma-separated — hostnames, IPs, or CIDR ranges) and restart Prism.`
  );
}

export interface ValidatePublicUrlOptions {
  /** Override the production check; defaults to NODE_ENV === 'production'. */
  isProduction?: boolean;
  /**
   * Hosts the operator has explicitly allowlisted — their own self-hosted
   * services on a private network. Defaults to parsing
   * PRISM_ALLOWED_INTERNAL_HOSTS. Entries are hostnames, IP literals, or IPv4
   * CIDR ranges; a matching host bypasses the private-range checks below.
   */
  allowedInternalHosts?: string[];
  /**
   * Also accept home-network addresses (RFC1918, 100.64.0.0/10, IPv6 unique
   * local), as a literal, as what a hostname resolves to, and on every
   * redirect hop. Loopback, 0.0.0.0, link-local and the other reserved ranges
   * are still refused. safeFetch then follows a redirect only on the same host. For an integration whose server normally sits on the
   * household network and that a parent adds by hand. Default false.
   */
  allowHomeNetwork?: boolean;
}

/**
 * Validate that a URL is safe for the server to fetch as an outbound
 * request. Returns the parsed URL object on success. Throws
 * UnsafeUrlError otherwise.
 *
 * Rejected: non-http(s) protocols, loopback, RFC1918 private ranges,
 * link-local, cloud metadata IP, IPv6 loopback / ULA / link-local.
 * In non-production, localhost and 127.x are permitted to keep dev
 * flows working. Hosts on PRISM_ALLOWED_INTERNAL_HOSTS are always
 * permitted (how a LAN self-hosted integration is allowed). With
 * allowHomeNetwork, RFC1918, 100.64.0.0/10 and IPv6 unique-local
 * addresses are permitted as well.
 */
export function validatePublicUrl(
  rawUrl: string,
  options: ValidatePublicUrlOptions = {},
): URL {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) {
    throw new UnsafeUrlError('URL is required');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError('URL is not parseable');
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new UnsafeUrlError(`Protocol ${parsed.protocol} is not allowed; use http or https`);
  }

  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const allowlist =
    options.allowedInternalHosts ??
    parseAllowedInternalHosts(process.env.PRISM_ALLOWED_INTERNAL_HOSTS);
  const host = parsed.hostname;

  // Operator-allowlisted internal hosts bypass the private-range checks
  // (protocol is still enforced above). This is how self-hosted integrations
  // on a LAN — Tandoor, Nextcloud/CalDAV, Immich — are permitted in production.
  if (hostAllowed(host, allowlist)) return parsed;

  // A caller that opted in accepts a home-network address. Anything else
  // private falls through to the checks below and is refused as before.
  if (options.allowHomeNetwork && isHomeNetworkAddress(host)) return parsed;

  // IPv6 literals come bracketed in URL.hostname on some runtimes and
  // unbracketed on others, so isPrivateIPv6 handles both shapes.
  if (host.includes(':') || (host.startsWith('[') && host.endsWith(']'))) {
    if (isPrivateIPv6(host)) {
      throw new UnsafeUrlError(blockedMessage(host));
    }
    return parsed;
  }

  if (isPrivateIPv4(host)) {
    // Loopback / 127.x is allowed in non-production for local dev.
    if (!isProd && /^127\./.test(host)) return parsed;
    throw new UnsafeUrlError(blockedMessage(host));
  }

  if (isLocalhostName(host)) {
    if (!isProd) return parsed;
    throw new UnsafeUrlError(blockedMessage(host));
  }

  return parsed;
}

export interface SafeFetchOptions extends ValidatePublicUrlOptions {
  /** Maximum redirect hops to follow, each re-validated. Default 5. */
  maxRedirects?: number;
  /**
   * Resolve a hostname to its addresses. Given, or in production, every hop's
   * hostname is resolved and refused if any address is private (#809).
   */
  resolveHost?: HostResolver;
}

export type HostResolver = (host: string) => Promise<string[]>;

const dnsResolver: HostResolver = async (host) => {
  const { lookup } = await import('node:dns/promises');
  return (await lookup(host, { all: true })).map((a) => a.address);
};

/**
 * The hostname literal can be public while it resolves to a private address:
 * a Docker service name (db, redis), a .local name, or any DNS name pointed
 * inward. Resolve it and refuse it if any address is private, unless the
 * operator allowlisted the host or that address (#809). The rebinding window
 * between this lookup and the fetch's own remains (see the note above).
 */
async function assertResolvesPublic(url: URL, options: SafeFetchOptions): Promise<string[] | null> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  // Live DNS only in a real production process; tests pass a resolver.
  const resolve = options.resolveHost ?? (process.env.NODE_ENV === 'production' ? dnsResolver : null);
  if (!resolve) return null;
  const host = unbracket(url.hostname);
  const allowlist = options.allowedInternalHosts ?? parseAllowedInternalHosts(process.env.PRISM_ALLOWED_INTERNAL_HOSTS);
  if (hostAllowed(host, allowlist)) return null;
  // An IP literal was already judged by validatePublicUrl.
  if (/^[\d.]+$/.test(host) || host.includes(':')) return null;
  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    // Not resolvable here: fetch looks it up itself and reports the failure.
    // What matters is refusing a name that resolves inward.
    return null;
  }
  for (const addr of addresses) {
    if (hostAllowed(addr, allowlist)) continue;
    if (options.allowHomeNetwork && isHomeNetworkAddress(addr)) continue;
    const loopbackInDev = !isProd && (/^127\./.test(addr) || addr === '::1');
    if (!loopbackInDev && (isPrivateIPv4(addr) || isPrivateIPv6(addr))) {
      throw new UnsafeUrlError(blockedMessage(host));
    }
  }
  return addresses.length > 0 ? addresses : null;
}

/**
 * The whole check for one URL, for a fetcher that cannot go through
 * safeFetch: the URL's own rules, then the DNS lookup. The headless browser
 * runs it on every request a page makes (CodeQL js/request-forgery), since
 * Chromium follows redirects, script navigations and subresources itself.
 */
export async function assertPublicUrl(rawUrl: string, options: SafeFetchOptions = {}): Promise<void> {
  await assertResolvesPublic(validatePublicUrl(rawUrl, options), options);
}

/** Headers that carry credentials and must not cross to another origin. */
const CREDENTIAL_HEADERS = new Set(['authorization', 'cookie']);

/**
 * A copy of `headers` without Authorization and Cookie. Takes every shape
 * RequestInit accepts: a Headers object, a plain object, or [name, value]
 * pairs.
 */
function withoutCredentials(headers: HeadersInit | undefined): HeadersInit | undefined {
  if (!headers) return headers;
  const out = new Headers(headers);
  for (const name of CREDENTIAL_HEADERS) out.delete(name);
  return out;
}

// 3xx statuses that carry a Location we would otherwise auto-follow.
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * SSRF-safe wrapper around fetch().
 *
 * validatePublicUrl() only guards the *initial* host. Left to the platform,
 * fetch follows 3xx redirects automatically — so a public host that 30x-
 * redirects to an internal address (loopback / RFC1918 / 169.254.169.254)
 * slips past the guard and the internal target is fetched. safeFetch closes
 * that: it validates the initial URL, fetches with `redirect: 'manual'`, and
 * re-runs validatePublicUrl() on the Location of every hop before following
 * it. A redirect to a private address throws UnsafeUrlError. A redirect to
 * another public origin is followed, but without the Authorization and
 * Cookie headers, as the platform does, so a token or password never goes
 * to a host it was not meant for.
 *
 * Per-hop method handling mirrors the fetch spec: 303 (and 301/302 on a
 * non-GET/HEAD request) downgrade to GET and drop the body; 307/308 preserve
 * both. The DNS-rebinding gap between a check and the connection
 * no longer applies: each hop's hostname is resolved, refused if it points
 * at a private address, and the connection goes to an address it checked.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {},
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 5;
  const first = validatePublicUrl(rawUrl, options);
  const firstHost = first.hostname;
  let currentUrl = first.toString();
  let method = init.method ?? 'GET';
  let body = init.body;
  let headers = init.headers;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const checked = await assertResolvesPublic(new URL(currentUrl), options);
    const hopInit: RequestInit = { ...init, method, body, headers, redirect: 'manual' };
    // Connect to an address just checked, not to a fresh lookup (#1530).
    const res = checked ? await pinnedFetch(currentUrl, hopInit, checked) : await fetch(currentUrl, hopInit);

    if (!REDIRECT_STATUSES.has(res.status)) return res;

    const location = res.headers.get('location');
    // A 3xx with no Location is not followable; hand it back unchanged.
    if (!location) return res;

    // Resolve relative Locations against the current URL, then re-validate
    // the absolute target before the next hop touches the network.
    const next = new URL(location, currentUrl);
    // A home-network server is trusted as the one host a parent typed in, not
    // as a way into the rest of the network: its redirects stay on that host.
    if (options.allowHomeNetwork && next.hostname !== firstHost) {
      throw new UnsafeUrlError(`Redirect to another host (${next.hostname}) refused; it must stay on ${firstHost}`);
    }
    validatePublicUrl(next.toString(), options);
    // Credentials stay with the origin they were given for.
    if (next.origin !== new URL(currentUrl).origin) headers = withoutCredentials(headers);
    currentUrl = next.toString();

    const downgradeToGet =
      res.status === 303 ||
      ((res.status === 301 || res.status === 302) && method !== 'GET' && method !== 'HEAD');
    if (downgradeToGet) {
      method = 'GET';
      body = undefined;
    }
  }

  throw new UnsafeUrlError(`Too many redirects (>${maxRedirects})`);
}

/**
 * safeFetch in the shape of fetch, for a library that takes its own fetch
 * (tsdav for CalDAV and CardDAV, #1530). Every request the library makes,
 * including redirects and the hrefs a server hands back, gets the full check.
 */
export const safeLibraryFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  return safeFetch(url, init ?? {});
};
