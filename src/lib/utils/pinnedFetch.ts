/**
 * A fetch that connects only to addresses already checked (#1530).
 *
 * safeFetch resolves a host name and refuses it if any address is private.
 * Left to itself, the connection would then look the name up again, and a
 * name server that answers differently the second time (DNS rebinding) would
 * send it somewhere that was never checked. Here the connection's lookup is
 * answered from the checked list, so there is no second lookup to win.
 *
 * The host name still goes in the URL, so TLS checks the certificate against
 * it and the Host header is unchanged.
 */
import { Agent, fetch as undiciFetch } from 'undici';
import type { LookupAddress } from 'node:dns';

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** A dns.lookup stand-in that answers every name with `addresses`. */
export function pinnedLookup(addresses: string[]) {
  const entries: LookupAddress[] = addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  return (_host: string, options: { all?: boolean } | number | LookupCallback, cb?: LookupCallback) => {
    const callback = (typeof options === 'function' ? options : cb)!;
    const all = typeof options === 'object' && options?.all;
    if (all) callback(null, entries);
    else callback(null, entries[0]!.address, entries[0]!.family);
  };
}

export async function pinnedFetch(url: string, init: RequestInit, addresses: string[]): Promise<Response> {
  const dispatcher = new Agent({ connect: { lookup: pinnedLookup(addresses) } });
  try {
    const res = await undiciFetch(url, { ...(init as object), dispatcher } as Parameters<typeof undiciFetch>[1]);
    return res as unknown as Response;
  } finally {
    // Close once the body is read or dropped; the response keeps its socket.
    void dispatcher.close().catch(() => {});
  }
}
