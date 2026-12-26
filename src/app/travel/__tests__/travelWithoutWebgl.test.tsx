/**
 * @jest-environment jsdom
 *
 * A browser that cannot draw 3D graphics makes MapLibre throw as the map
 * starts. That took the whole Travel page with it (#1668). The page now opens
 * on the list of places and says why there is no map.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('@/lib/map/maplibreSetup', () => ({
  MAP_STYLE_URL: 'style',
  maplibregl: {
    Map: class { constructor() { throw new Error('Failed to initialize WebGL'); } },
  },
}));
jest.mock('@/components/layout/PageWrapper', () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('../components/PinDetail', () => ({
  PinDetail: ({ pin }: { pin: { name: string } }) => <div data-testid="detail">{pin.name}</div>,
}));
jest.mock('../useTravelData', () => {
  const pin = {
    id: 'p1', name: 'Lighthouse Point', latitude: 44, longitude: -68, placeName: null, pinType: 'location',
    parentId: null, tripId: null, status: 'want_to_go', isBucketList: false, isHub: false, tags: [], stops: [],
    nationalParks: [], sortOrder: 0, photoRadiusKm: 50,
  };
  const data = { pins: [pin], trips: [], loading: false };
  return { useTravelData: () => data, TravelAuthError: class extends Error {} };
});

import { TravelView } from '../TravelView';

describe('Travel in a browser without WebGL', () => {
  beforeEach(() => { jest.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('opens on the places, says why there is no map, and still opens a place', async () => {
    render(<TravelView />);

    expect((await screen.findAllByText(/this browser can.t show 3D graphics/)).length).toBeGreaterThan(0);
    const place = screen.getByText('Lighthouse Point');
    expect(place.closest('.invisible')).toBeNull();
    expect(screen.queryByText('Sub-locations')).toBeNull();

    fireEvent.click(place);
    const detail = screen.getByTestId('detail');
    expect(detail.textContent).toBe('Lighthouse Point');
    expect(detail.closest('.invisible')).toBeNull();
  });
});
