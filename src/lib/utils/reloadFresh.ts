/** How long to wait for the server before settling for a plain reload. */
const ANSWER_MS = 3_000;

async function serverAnswers(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * What Reload does: drops the browser's saved copy of the app, so the reload
 * brings the version the server has now. Settings and sign-in are kept.
 *
 * With no healthy answer from the server nothing is dropped: the saved copy
 * may be all a wall screen has until Prism is back.
 */
export async function reloadFresh(reload: () => void = () => window.location.reload()): Promise<void> {
  try {
    if (await serverAnswers()) {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    }
  } catch {
    // Storage the browser will not open: the plain reload still happens.
  }
  reload();
}
