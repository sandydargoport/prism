/**
 * @jest-environment node
 *
 * Weather and location search take the standard rate limit (#1535): past it,
 * the answer is 429 and no call goes out.
 */
const mockGuard = jest.fn();
const mockFetchWeather = jest.fn();

jest.mock('@/lib/cache/rateLimit', () => ({
  rateLimitGuard: (...a: unknown[]) => mockGuard(...a),
}));
jest.mock('@/lib/auth', () => ({ optionalAuth: () => Promise.resolve(null) }));
jest.mock('@/lib/integrations/weather', () => ({ fetchWeatherData: (...a: unknown[]) => mockFetchWeather(...a) }));
jest.mock('@/lib/cache/redis', () => ({ getCached: (_k: string, fn: () => unknown) => fn() }));
jest.mock('@/lib/db/client', () => ({ db: {} }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { NextRequest, NextResponse } from 'next/server';
import { GET as weather } from '../weather/route';
import { GET as locationSearch } from '../location-search/route';

const tooMany = () => NextResponse.json({ error: 'Too many requests' }, { status: 429 });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn() as unknown as typeof fetch;
});

it('weather answers 429 past the limit, without fetching', async () => {
  mockGuard.mockResolvedValue(tooMany());
  const res = await weather(new NextRequest('http://localhost/api/weather?location=Springfield'));
  expect(res.status).toBe(429);
  expect(mockGuard).toHaveBeenCalledWith('anonymous', 'weather');
  expect(mockFetchWeather).not.toHaveBeenCalled();
});

it('location search answers 429 past the limit, without fetching', async () => {
  mockGuard.mockResolvedValue(tooMany());
  const res = await locationSearch(new NextRequest('http://localhost/api/location-search?q=Springfield'));
  expect(res.status).toBe(429);
  expect(mockGuard).toHaveBeenCalledWith('anonymous', 'location-search');
  expect(global.fetch).not.toHaveBeenCalled();
});
