/**
 * @jest-environment jsdom
 */
/** Settings > About > Update Prism (#1584), for each way an install updates. */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UpdateCard } from '../UpdateCard';

type Info = { version: string; mode: string; status: { state: string } };
let info: Info;
const posts: string[] = [];
beforeEach(() => {
  posts.length = 0;
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push('update');
      info = { ...info, status: { state: 'requested' } };
      return { ok: true, status: 202, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => info };
  }) as unknown as typeof fetch;
});

describe('UpdateCard', () => {
  it('on Home Assistant, sends you to its Update button and offers no Update now', async () => {
    info = { version: '1.34.0', mode: 'ha', status: { state: 'idle' } };
    render(<UpdateCard />);
    expect(await screen.findByText(/Settings > Add-ons > Prism > Update/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update now' })).toBeNull();
  });

  it('without the host watcher, shows the command and how to set the watcher up', async () => {
    info = { version: '1.34.0', mode: 'manual', status: { state: 'idle' } };
    render(<UpdateCard />);
    expect(await screen.findByText('./scripts/update.sh')).toBeTruthy();
    expect(screen.getByText('sudo ./scripts/install-updater.sh')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update now' })).toBeNull();
  });

  it('in one container, shows the commands that replace it', async () => {
    info = { version: '1.34.0', mode: 'container', status: { state: 'idle' } };
    render(<UpdateCard />);
    expect(await screen.findByText(/docker pull ghcr\.io\/sandydargoport\/prism:all-in-one/)).toBeTruthy();
    expect(screen.getByText(/Your data stays/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update now' })).toBeNull();
  });

  it('with the watcher, Update now asks first, then starts the update', async () => {
    info = { version: '1.34.0', mode: 'watcher', status: { state: 'idle' } };
    render(<UpdateCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }));
    expect(posts).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Update' })); });
    expect(posts).toHaveLength(1);
    expect(await screen.findByText('Starting the update...')).toBeTruthy();
  });

  it('offers Reload once the server is on a new version', async () => {
    jest.useFakeTimers();
    try {
      info = { version: '1.34.0', mode: 'watcher', status: { state: 'running' } };
      render(<UpdateCard />);
      await act(async () => { await Promise.resolve(); });
      info = { version: '1.35.0', mode: 'watcher', status: { state: 'done' } };
      await act(async () => { jest.advanceTimersByTime(5000); });
      jest.useRealTimers();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy());
      expect(screen.getByText(/Updated to version 1.35.0/)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
