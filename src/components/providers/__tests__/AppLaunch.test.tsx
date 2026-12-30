/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react';
import manifest from '../../../../public/manifest.json';
import { AppLaunch } from '../AppLaunch';

/** Opening the installed app while it is already open (#1714). */
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

let launch: (params: { targetURL?: string | null }) => void;
const from = (path: string) => window.history.replaceState(null, '', path);
const open = (path: string) => launch({ targetURL: new URL(path, window.location.origin).href });

beforeEach(() => {
  push.mockReset();
  Object.assign(window, { launchQueue: { setConsumer: (c: typeof launch) => { launch = c; } } });
  render(<AppLaunch />);
});

it('the manifest has the browser bring the open window forward', () => {
  expect(manifest.launch_handler).toEqual({ client_mode: 'focus-existing' });
});

it('the icon leaves the open page as it was', () => {
  from('/chores');
  open(manifest.start_url);
  launch({ targetURL: null });
  expect(push).not.toHaveBeenCalled();
});

it.each(manifest.shortcuts.map((s) => s.url))('the shortcut to %s opens it in the open window', (url) => {
  from('/');
  open(url);
  expect(push).toHaveBeenCalledWith(url);
});

it('does nothing for the page it is already on, at sign-in, or for another site', () => {
  from('/tasks');
  open('/tasks');
  from('/login');
  open('/tasks');
  launch({ targetURL: 'https://example.com/tasks' });
  expect(push).not.toHaveBeenCalled();
});

it('does nothing in a browser without the feature', () => {
  delete (window as { launchQueue?: unknown }).launchQueue;
  expect(() => render(<AppLaunch />)).not.toThrow();
});
