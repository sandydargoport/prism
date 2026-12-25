/** The synchronous parts of node:crypto Prism's routes call. Nothing in the demo is secret. */
const K: number[] = [];
const H0: number[] = [];
for (let n = 2; K.length < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
  if (H0.length < 8) H0.push(frac(n ** 0.5));
  K.push(frac(n ** (1 / 3)));
}
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

function sha256(data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(((data.length + 8) >> 6 << 6) + 64);
  bytes.set(data); bytes[data.length] = 0x80;
  const view = new DataView(bytes.buffer);
  view.setUint32(bytes.length - 8, Math.floor(data.length / 2 ** 29)); view.setUint32(bytes.length - 4, data.length << 3);
  const h = [...H0]; const w = new Int32Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getInt32(off + i * 4); continue; }
      const a = w[i - 15]!, b = w[i - 2]!;
      w[i] = (w[i - 16]! + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7]! + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, x] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (x + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i]! + v) | 0; });
  }
  const out = new Uint8Array(32); const o = new DataView(out.buffer);
  h.forEach((v, i) => o.setInt32(i * 4, v));
  return out;
}

const toBytes = (d: string | Uint8Array) => (typeof d === 'string' ? new TextEncoder().encode(d) : d);
const join = (a: Uint8Array, b: Uint8Array) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

class Hash {
  private data = new Uint8Array(0);
  constructor(private readonly finish: (d: Uint8Array) => Uint8Array) {}
  update(d: string | Uint8Array) { this.data = join(this.data, toBytes(d)) as Uint8Array<ArrayBuffer>; return this; }
  digest(_encoding?: string) { return hex(this.finish(this.data)); }
}
export const createHash = (_name: string) => new Hash(sha256);
export const createHmac = (_name: string, key: string | Uint8Array) => {
  let k = toBytes(key);
  if (k.length > 64) k = sha256(k);
  const pad = (x: number) => { const p = new Uint8Array(64).fill(x); k.forEach((v, i) => { p[i]! ^= v; }); return p; };
  return new Hash((d) => sha256(join(pad(0x5c), sha256(join(pad(0x36), d)))));
};
export const randomUUID = () => crypto.randomUUID();
export const randomBytes = (n: number) => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Object.assign(b, { toString: () => hex(b) });
};
export const randomInt = (max: number) => {
  // Draw again past the last whole multiple of max, so every number is as likely.
  const limit = 2 ** 32 - (2 ** 32 % max);
  let n: number;
  do { n = crypto.getRandomValues(new Uint32Array(1))[0]!; } while (n >= limit);
  return Math.floor((n / limit) * max);
};
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const no = () => { throw new Error('Connected accounts are off in the browser demo'); };
export const createCipheriv = no, createDecipheriv = no, createVerify = no;
export class X509Certificate { constructor() { no(); } }
export default { randomBytes };
