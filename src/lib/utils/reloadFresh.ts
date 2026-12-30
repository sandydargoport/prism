import { serverBack } from './serverState';

/**
 * What Reload does: drops the browser's saved copy of the app, so the reload
 * brings the version the server has now. Settings and sign-in are kept.
 *
 * With no answer from the server it waits for one before reloading. When the
 * server is not healthy nothing is dropped: the saved copy may be all a wall
 * screen has until Prism is well again.
 */
export async function reloadFresh(reload: () => void = () => window.location.reload()): Promise<void> {
  const state = await serverBack();
  try {
    if (state === 'healthy') {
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
