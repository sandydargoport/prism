/**
 * next/headers without a server. A service worker cannot set cookies on a
 * response it makes up, so the demo keeps its own jar; the ones a page may
 * read are passed to the page, which writes them to document.cookie.
 */
type Options = { httpOnly?: boolean; maxAge?: number; expires?: Date | number };
const jar = new Map<string, string>();
let current = new Headers();
let tell: (name: string, value: string | null) => void = () => {};

export const setRequestHeaders = (h: Headers) => { current = h; };
export const onPageCookie = (f: typeof tell) => { tell = f; };
export const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');

const store = {
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  has: (name: string) => jar.has(name),
  set(a: string | ({ name: string; value: string } & Options), b?: string, c?: Options) {
    const [name, value, o] = typeof a === 'string' ? [a, b ?? '', c ?? {}] : [a.name, a.value, a];
    const gone = o.maxAge === 0 || (o.expires !== undefined && +new Date(o.expires) <= Date.now());
    if (gone) jar.delete(name); else jar.set(name, value);
    if (!o.httpOnly) tell(name, gone ? null : value);
    return store;
  },
  delete(a: string | { name: string }) {
    const name = typeof a === 'string' ? a : a.name;
    jar.delete(name); tell(name, null);
    return store;
  },
};
export const cookies = async () => store;
export const headers = async () => current;
