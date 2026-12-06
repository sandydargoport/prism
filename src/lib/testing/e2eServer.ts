/**
 * The server the browser tests run against.
 *
 * By default, a production build: `npm run build` first, then `next start`.
 * The tests used to run on `next dev --webpack`, which compiles each page and
 * API route the first time it is asked for. That made the first test to open
 * a page wait on the compile, and time out now and then on CI, and the dev
 * server grew to about 4.3 GB over a full run (Turbopack too: its compiles
 * are native memory). Measured 2026-12-06 on the 39 specs of CI's page jobs:
 * `next start` peaked at 0.46 GB and the run took 7 minutes.
 *
 * E2E_SERVER=dev runs the webpack dev server instead, for working on a spec
 * against code that changes under it.
 */
export function usesDevServer(env: Record<string, string | undefined>): boolean {
  return env.E2E_SERVER === 'dev';
}

/** Idle connections stay open this long, not Node's 5 seconds (see e2e/keep-alive.js). */
export const KEEP_ALIVE_MS = 600_000;

export function e2eServerCommand(env: Record<string, string | undefined>, port: string): string {
  return usesDevServer(env)
    ? `npm run dev:webpack -- -p ${port} -H localhost`
    : `npm run start -- -p ${port} -H localhost --keepAliveTimeout ${KEEP_ALIVE_MS}`;
}
