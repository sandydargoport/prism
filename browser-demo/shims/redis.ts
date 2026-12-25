/** The part of a Redis client Prism uses, in memory. */
const values = new Map<string, string | Set<string>>();
const expiry = new Map<string, number>();
const live = (k: string) => {
  const at = expiry.get(k);
  if (at !== undefined && at <= Date.now()) { values.delete(k); expiry.delete(k); }
  return values.get(k);
};
const glob = (p: string) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
const setOf = (k: string) => {
  const v = live(k);
  if (v instanceof Set) return v;
  const s = new Set<string>();
  values.set(k, s);
  return s;
};
const list = (v: string | string[]) => (Array.isArray(v) ? v : [v]);

const client = {
  isOpen: true,
  on() { return client; },
  async connect() { return client; },
  async ping() { return 'PONG'; },
  async get(k: string) { const v = live(k); return typeof v === 'string' ? v : null; },
  async set(k: string, v: string | number, o?: { EX?: number; PX?: number; NX?: boolean; expiration?: { type: string; value: number }; condition?: string }) {
    if ((o?.NX || o?.condition === 'NX') && live(k) !== undefined) return null;
    values.set(k, String(v)); expiry.delete(k);
    const s = o?.EX ?? (o?.PX ? o.PX / 1000 : undefined) ?? (o?.expiration?.type === 'EX' ? o.expiration.value : undefined);
    if (s) expiry.set(k, Date.now() + s * 1000);
    return 'OK';
  },
  async setEx(k: string, s: number, v: string) { return client.set(k, v, { EX: s }); },
  async del(k: string | string[]) { let n = 0; for (const x of list(k)) { if (values.delete(x)) n++; expiry.delete(x); } return n; },
  async exists(k: string) { return live(k) === undefined ? 0 : 1; },
  async incr(k: string) { const n = Number((await client.get(k)) ?? 0) + 1; values.set(k, String(n)); return n; },
  async decr(k: string) { const n = Number((await client.get(k)) ?? 0) - 1; values.set(k, String(n)); return n; },
  async expire(k: string, s: number) { if (live(k) === undefined) return 0; expiry.set(k, Date.now() + s * 1000); return 1; },
  async ttl(k: string) { if (live(k) === undefined) return -2; const at = expiry.get(k); return at ? Math.ceil((at - Date.now()) / 1000) : -1; },
  async sAdd(k: string, v: string | string[]) { const s = setOf(k); for (const x of list(v)) s.add(x); return 1; },
  async sRem(k: string, v: string | string[]) { const s = setOf(k); for (const x of list(v)) s.delete(x); return 1; },
  async sMembers(k: string) { const v = live(k); return v instanceof Set ? [...v] : []; },
  async *scanIterator(o: { MATCH?: string }) { const re = glob(o.MATCH ?? '*'); for (const k of [...values.keys()]) if (live(k) !== undefined && re.test(k)) yield k; },
};
export const createClient = () => client;
export type RedisClientType = typeof client;
