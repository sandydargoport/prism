/**
 * @jest-environment jsdom
 */

/**
 * With only the WiFi network set up and no other Babysitter Info, the
 * overlay used to say "No information configured" and hide the WiFi QR code
 * that was set up. The QR code is information too.
 */

import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { BabysitterModeOverlay } from '../BabysitterModeOverlay';

const mockWifi = jest.fn();

jest.mock('@/lib/hooks/useBabysitterMode', () => ({
  useBabysitterMode: () => ({ isActive: true, toggle: jest.fn() }),
}));
jest.mock('@/lib/hooks/useBabysitterInfo', () => ({
  useBabysitterInfo: () => ({ items: [] }),
}));
jest.mock('@/lib/hooks/useWifiConfig', () => ({
  useWifiConfig: (...args: unknown[]) => mockWifi(...args),
}));
jest.mock('@/components/providers', () => ({
  useTimeFormat: () => ({ timeFormat: '12h', displayTimezone: 'UTC' }),
}));
jest.mock('../ExitBabysitterModeModal', () => ({ ExitBabysitterModeModal: () => null }));
jest.mock('../GuestNoteBox', () => ({ GuestNoteBox: () => null }));
jest.mock('../GuestMealsCard', () => ({ GuestMealsCard: () => null }));
jest.mock('@/components/ui/WifiQRCode', () => ({
  WifiQRCode: ({ ssid }: { ssid: string }) => <div data-testid="wifi-qr">{ssid}</div>,
}));

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
});

describe('BabysitterModeOverlay with no Babysitter Info entries', () => {
  it('shows the WiFi QR code when a network is set up', () => {
    mockWifi.mockReturnValue({
      config: { ssid: 'GuestNet' },
      qrString: 'WIFI:T:WPA;S:GuestNet;P:pw;H:false;;',
      hasConfig: true,
    });
    render(<BabysitterModeOverlay />);
    expect(screen.getByTestId('wifi-qr').textContent).toBe('GuestNet');
    expect(screen.queryByText('No information configured')).toBeNull();
  });

  it('says nothing is configured when there is no WiFi either', () => {
    mockWifi.mockReturnValue({ config: { ssid: '' }, qrString: null, hasConfig: false });
    render(<BabysitterModeOverlay />);
    expect(screen.queryByTestId('wifi-qr')).toBeNull();
    expect(screen.getByText('No information configured')).toBeTruthy();
  });
});
