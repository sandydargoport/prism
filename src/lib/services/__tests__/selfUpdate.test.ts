/**
 * @jest-environment node
 */
/**
 * One-click update (#1584): how an install updates, and the request file the
 * host's watcher acts on. The host-side runner is driven for real too.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { getUpdateMode, readUpdateState, requestUpdate, STALE_RUN_MS } from '../selfUpdate';

let root: string;
let dir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-update-'));
  dir = path.join(root, 'update');
  process.env.PRISM_DATA_ROOT = root;
  delete process.env.PRISM_HA_MODE;
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  delete process.env.PRISM_DATA_ROOT;
  delete process.env.PRISM_HA_MODE;
  delete process.env.PRISM_ALL_IN_ONE;
});
const installWatcher = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'watcher'), ''); };

describe('how this install updates', () => {
  it('a Home Assistant add-on updates in Home Assistant, even with a watcher file', async () => {
    installWatcher();
    process.env.PRISM_HA_MODE = '1';
    expect(await getUpdateMode()).toBe('ha');
    expect(await requestUpdate()).toBe('unavailable');
    expect(fs.existsSync(path.join(dir, 'request'))).toBe(false);
  });

  it('one container is replaced, even with a watcher file', async () => {
    installWatcher();
    process.env.PRISM_ALL_IN_ONE = '1';
    expect(await getUpdateMode()).toBe('container');
    expect(await requestUpdate()).toBe('unavailable');
  });

  it('without the host watcher, it shows the command and asks for nothing', async () => {
    expect(await getUpdateMode()).toBe('manual');
    expect(await requestUpdate()).toBe('unavailable');
  });

  it('with the watcher, Update now writes one empty request and refuses a second', async () => {
    installWatcher();
    expect(await getUpdateMode()).toBe('watcher');
    expect(await requestUpdate()).toBe('requested');
    expect(fs.readFileSync(path.join(dir, 'request'), 'utf8')).toBe('');
    expect(await readUpdateState()).toEqual({ state: 'requested' });
    expect(await requestUpdate()).toBe('busy');
  });

  it('a run left "running" for over an hour counts as failed, so Update now works again', async () => {
    installWatcher();
    const now = new Date('2026-12-19T12:00:00Z');
    const started = new Date(now.getTime() - STALE_RUN_MS - 1000).toISOString();
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state: 'running', startedAt: started, finishedAt: '' }));
    expect((await readUpdateState(now)).state).toBe('failed');
    expect(await requestUpdate(now)).toBe('requested');
  });

  it('a recent run stays running and blocks a second request', async () => {
    installWatcher();
    const now = new Date('2026-12-19T12:00:00Z');
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state: 'running', startedAt: '2026-12-19T11:58:00Z', finishedAt: '' }));
    expect(await readUpdateState(now)).toEqual({ state: 'running', startedAt: '2026-12-19T11:58:00Z' });
    expect(await requestUpdate(now)).toBe('busy');
  });
});

describe('the host-side runner', () => {
  const runner = path.join(__dirname, '..', '..', '..', '..', 'scripts', 'updater', 'run-requested-update.sh');
  const run = (cmd: string) => execFileSync('bash', [runner], { env: { ...process.env, PRISM_UPDATE_DIR: dir, PRISM_UPDATE_CMD: cmd } });
  const stub = (body: string) => { const p = path.join(root, 'stub.sh'); fs.writeFileSync(p, `#!/bin/bash\n${body}\n`, { mode: 0o755 }); return p; };

  it('takes the request, runs the update, and the app reads it as done', async () => {
    installWatcher();
    await requestUpdate();
    run(stub('echo pulled'));
    expect(fs.existsSync(path.join(dir, 'request'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'last.log'), 'utf8')).toContain('pulled');
    const state = await readUpdateState();
    expect(state.state).toBe('done');
    expect(state.finishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('a failing update is reported as failed', async () => {
    installWatcher();
    await requestUpdate();
    run(stub('exit 3'));
    expect((await readUpdateState()).state).toBe('failed');
  });

  it('does nothing without a request, and never runs what the request file says', async () => {
    installWatcher();
    const marker = path.join(root, 'ran');
    run(stub(`touch ${marker}`));
    expect(fs.existsSync(marker)).toBe(false);
    fs.writeFileSync(path.join(dir, 'request'), `touch ${path.join(root, 'injected')}`);
    run(stub('true'));
    expect(fs.existsSync(path.join(root, 'injected'))).toBe(false);
  });
});
