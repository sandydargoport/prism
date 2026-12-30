/** How long to wait for the server before calling it down. */
const ANSWER_MS = 3_000;
const FIRST_WAIT_MS = 2_000;
const LONGEST_WAIT_MS = 15_000;

/**
 * Whether Prism answers. `up` is Prism saying it is not healthy (its database,
 * say). A proxy in front of a stopped Prism answers with its own HTML error
 * page, so only JSON counts as Prism. public/reconnecting.html asks the same.
 */
export async function serverState(): Promise<'healthy' | 'up' | 'down'> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) });
    if (res.ok) return 'healthy';
    return res.headers.get('content-type')?.includes('application/json') ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

let waiting: Promise<'healthy' | 'up'> | null = null;

/**
 * Resolves once the server answers. Until then "Reconnecting to Prism" covers
 * the page, so a reload never leaves a wall screen on the browser's own error
 * page (#1708). On a plain http address there is no service worker to show
 * public/reconnecting.html instead.
 */
export function serverBack(): Promise<'healthy' | 'up'> {
  waiting ??= waitForServer().finally(() => { waiting = null; });
  return waiting;
}

async function waitForServer(): Promise<'healthy' | 'up'> {
  let cover: HTMLElement | null = null;
  for (let wait = FIRST_WAIT_MS; ; wait = Math.min(wait * 1.5, LONGEST_WAIT_MS)) {
    const state = await serverState();
    if (state !== 'down') {
      cover?.remove();
      return state;
    }
    cover ??= showCover();
    await new Promise((r) => setTimeout(r, wait));
  }
}

function showCover(): HTMLElement {
  const cover = document.createElement('div');
  cover.setAttribute('role', 'status');
  cover.dataset.reconnecting = '';
  cover.className = 'fixed inset-0 z-[10000] flex flex-col items-center justify-center gap-2 bg-background p-6 text-center text-foreground';
  const title = document.createElement('p');
  title.className = 'text-2xl font-semibold';
  title.textContent = 'Reconnecting to Prism';
  const line = document.createElement('p');
  line.className = 'text-muted-foreground';
  line.textContent = 'This page reloads by itself when the server is back.';
  cover.append(title, line);
  document.body.append(cover);
  return cover;
}
