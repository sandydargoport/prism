/**
 * One-click update (#1584). Prism never updates itself: on a Docker install a
 * small watcher on the host (scripts/install-updater.sh) runs the update when
 * Prism writes an empty request file to data/update/. The app gets no Docker
 * access, so the most a request can do is run the official update script.
 * A Home Assistant add-on updates through Home Assistant instead.
 */
import fs from 'fs/promises';
import path from 'path';
import { getDataRoot, isHaMode } from '@/lib/config/runtime';

/**
 * ha: update in Home Assistant. container: replace the one container.
 * watcher: Update now works. manual: show the command.
 */
export type UpdateMode = 'ha' | 'container' | 'watcher' | 'manual';
export type UpdateState = {
  state: 'idle' | 'requested' | 'running' | 'done' | 'failed';
  startedAt?: string;
  finishedAt?: string;
};

/** An update still "running" after this long is taken to have died with the host. */
export const STALE_RUN_MS = 60 * 60 * 1000;

export function updateDir(): string {
  return path.join(getDataRoot(), 'update');
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function getUpdateMode(): Promise<UpdateMode> {
  if (isHaMode()) return 'ha';
  if (process.env.PRISM_ALL_IN_ONE === '1') return 'container';
  return (await exists(path.join(updateDir(), 'watcher'))) ? 'watcher' : 'manual';
}

export async function readUpdateState(now = new Date()): Promise<UpdateState> {
  if (await exists(path.join(updateDir(), 'request'))) return { state: 'requested' };
  let raw: unknown;
  try {
    raw = JSON.parse(await fs.readFile(path.join(updateDir(), 'status.json'), 'utf8'));
  } catch {
    return { state: 'idle' };
  }
  if (!raw || typeof raw !== 'object') return { state: 'idle' };
  const r = raw as Record<string, unknown>;
  const startedAt = typeof r.startedAt === 'string' && r.startedAt ? r.startedAt : undefined;
  const finishedAt = typeof r.finishedAt === 'string' && r.finishedAt ? r.finishedAt : undefined;
  if (r.state === 'running') {
    const began = startedAt ? Date.parse(startedAt) : NaN;
    if (Number.isFinite(began) && now.getTime() - began > STALE_RUN_MS) return { state: 'failed', startedAt };
    return { state: 'running', startedAt };
  }
  if (r.state === 'done' || r.state === 'failed') return { state: r.state, startedAt, finishedAt };
  return { state: 'idle' };
}

/** Asks the host to update. Only an empty file is written; the host decides what runs. */
export async function requestUpdate(now = new Date()): Promise<'requested' | 'busy' | 'unavailable'> {
  if ((await getUpdateMode()) !== 'watcher') return 'unavailable';
  const { state } = await readUpdateState(now);
  if (state === 'requested' || state === 'running') return 'busy';
  try {
    await fs.writeFile(path.join(updateDir(), 'request'), '', { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return 'busy';
    throw err;
  }
  return 'requested';
}
