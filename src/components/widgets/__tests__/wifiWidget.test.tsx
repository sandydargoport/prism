/**
 * @jest-environment jsdom
 *
 * The WiFi widget draws the guest network's QR code from the network set up
 * under Settings > Babysitter Info, never prints the password, and has an
 * empty state when no network is set up.
 */
import * as React from 'react';
import { TextEncoder } from 'util';
import { render, screen } from '@testing-library/react';
import { WifiWidget } from '../WifiWidget';
import { WIDGET_REGISTRY } from '../widgetRegistry';

// jsdom has no TextEncoder, which the QR code library needs.
Object.assign(globalThis, { TextEncoder });

const mockWifi = jest.fn();
beforeEach(() => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => mockWifi() })) as unknown as typeof fetch;
});

describe('WifiWidget', () => {
  it('is in the widget registry and can hide when empty', () => {
    expect(WIDGET_REGISTRY.wifi).toMatchObject({ label: 'WiFi', canBeEmpty: true });
  });

  it('shows the QR code and the network name, but not the password', async () => {
    mockWifi.mockReturnValue({ ssid: 'GuestNet', qrString: 'WIFI:T:WPA;S:GuestNet;P:hunter2-example;H:false;;' });
    const { container } = render(<WifiWidget />);
    await screen.findByText(/Scan to join/);
    expect(global.fetch).toHaveBeenCalledWith('/api/settings/wifi/qr', expect.anything());
    expect(container.querySelector('[data-wifi-widget] svg')).toBeTruthy();
    expect(container.querySelector('[data-wifi-ssid]')?.textContent).toBe('Scan to join GuestNet');
    expect(container.textContent).not.toContain('hunter2-example');
  });

  it('says so when no network is set up', async () => {
    mockWifi.mockReturnValue({ ssid: null, qrString: null });
    const { container } = render(<WifiWidget />);
    expect(await screen.findByText(/No WiFi network set up/)).toBeTruthy();
    expect(container.querySelector('[data-wifi-widget]')).toBeNull();
  });
});
