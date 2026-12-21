/**
 * @jest-environment jsdom
 */

/**
 * The public /babysitter page with only the WiFi network set up: it used to
 * say nothing was configured and hide the WiFi QR code.
 */

import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { BabysitterView } from '../BabysitterView';

const mockWifi = jest.fn();

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
jest.mock('@/components/layout', () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/components/auth/QuickPinModal', () => ({ QuickPinModal: () => null }));
jest.mock('@/components/babysitter-mode/BabysitterModeToggle', () => ({ BabysitterModeToggle: () => null }));
jest.mock('@/lib/hooks/useBabysitterInfo', () => ({
  useBabysitterInfo: () => ({ items: [], loading: false, error: null }),
}));
jest.mock('@/lib/hooks/useWifiConfig', () => ({
  useWifiConfig: () => mockWifi(),
}));
jest.mock('@/components/ui/WifiQRCode', () => ({
  WifiQRCode: ({ ssid }: { ssid: string }) => <div data-testid="wifi-qr">{ssid}</div>,
}));

describe('BabysitterView with no Babysitter Info entries', () => {
  it('shows the WiFi QR code when a network is set up', () => {
    mockWifi.mockReturnValue({
      config: { ssid: 'GuestNet' },
      qrString: 'WIFI:T:WPA;S:GuestNet;P:pw;H:false;;',
      hasConfig: true,
      loading: false,
    });
    render(<BabysitterView />);
    expect(screen.getByTestId('wifi-qr').textContent).toBe('GuestNet');
    expect(screen.queryByText('No babysitter information configured')).toBeNull();
  });

  it('says nothing is configured when there is no WiFi either', () => {
    mockWifi.mockReturnValue({ config: { ssid: '' }, qrString: null, hasConfig: false, loading: false });
    render(<BabysitterView />);
    expect(screen.queryByTestId('wifi-qr')).toBeNull();
    expect(screen.getByText('No babysitter information configured')).toBeTruthy();
  });
});
