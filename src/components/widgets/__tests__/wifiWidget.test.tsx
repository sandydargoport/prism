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
jest.mock('@/lib/hooks/useWifiConfig', () => ({
  useWifiConfig: () => mockWifi(),
}));

describe('WifiWidget', () => {
  it('is in the widget registry and can hide when empty', () => {
    expect(WIDGET_REGISTRY.wifi).toMatchObject({ label: 'WiFi', canBeEmpty: true });
  });

  it('shows the QR code and the network name, but not the password', () => {
    mockWifi.mockReturnValue({
      config: { ssid: 'GuestNet', password: 'hunter2-example' },
      qrString: 'WIFI:T:WPA;S:GuestNet;P:hunter2-example;H:false;;',
      hasConfig: true,
      loading: false,
    });
    const { container } = render(<WifiWidget />);
    expect(container.querySelector('[data-wifi-widget] svg')).toBeTruthy();
    expect(container.querySelector('[data-wifi-ssid]')?.textContent).toBe('Scan to join GuestNet');
    expect(container.textContent).not.toContain('hunter2-example');
  });

  it('says so when no network is set up', () => {
    mockWifi.mockReturnValue({ config: { ssid: '' }, qrString: null, hasConfig: false, loading: false });
    const { container } = render(<WifiWidget />);
    expect(container.querySelector('[data-wifi-widget]')).toBeNull();
    expect(screen.getByText(/No WiFi network set up/)).toBeTruthy();
  });
});
