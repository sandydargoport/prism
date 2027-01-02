/**
 * Tests for GET and PATCH /api/settings
 *
 * Covers:
 * - GET: requires display auth, returns key-value map
 * - PATCH: requires parent auth, validates body, upserts setting, invalidates cache
 */

import { NextRequest, NextResponse } from 'next/server';

// --- DB mock ---
const mockSelect = jest.fn();
const mockFrom = jest.fn();
const mockWhere = jest.fn();
const mockInsert = jest.fn();
const mockUpdate = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: {
    select: (...a: unknown[]) => mockSelect(...a),
    insert: (...a: unknown[]) => mockInsert(...a),
    update: (...a: unknown[]) => mockUpdate(...a),
  },
}));

jest.mock('@/lib/db/schema', () => ({
  settings: { key: 'key', value: 'value' },
  auditLogs: {},
}));

// --- Auth mock ---
const mockGetDisplayAuth = jest.fn();
const mockRequireAuth = jest.fn();
const mockRequireRole = jest.fn();

jest.mock('@/lib/auth', () => ({
  getDisplayAuth: () => mockGetDisplayAuth(),
  requireAuth: () => mockRequireAuth(),
  requireRole: (...a: unknown[]) => mockRequireRole(...a),
}));

// --- Cache mock ---
const mockInvalidateEntity = jest.fn();

jest.mock('@/lib/cache/cacheKeys', () => ({
  invalidateEntity: (...a: unknown[]) => mockInvalidateEntity(...a),
  invalidateEntities: (...a: unknown[]) => a.forEach((e) => mockInvalidateEntity(e)),
}));

// --- Other mocks ---
const mockLogActivity = jest.fn();
jest.mock('@/lib/services/auditLog', () => ({ logActivity: (...a: unknown[]) => mockLogActivity(...a) }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('drizzle-orm', () => ({ eq: jest.fn() }));
jest.mock('@/lib/setup', () => ({ setupWindowOpen: async () => !(await jest.requireMock('@/lib/setup').isSetupComplete()),  isSetupComplete: jest.fn() }));

const mockRequireSettingsPin = jest.fn();
jest.mock('@/lib/auth/settingsAuth', () => ({
  requireSettingsPin: (...a: unknown[]) => mockRequireSettingsPin(...a),
}));

import { GET, PATCH } from '../route';
import { isSetupComplete } from '@/lib/setup';

const mockIsSetupComplete = isSetupComplete as jest.Mock;

const parentAuth = { userId: 'parent-1', role: 'parent' };

function makePatchRequest(body: object) {
  return new NextRequest('http://localhost:3000/api/settings', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GET /api/settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetDisplayAuth.mockResolvedValue(parentAuth);
    mockSelect.mockReturnValue({ from: mockFrom });
    mockFrom.mockResolvedValue([
      { key: 'theme', value: 'dark' },
      { key: 'language', value: 'en' },
    ]);
  });

  it('returns 401 when no display auth', async () => {
    mockGetDisplayAuth.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns settings as key-value map', async () => {
    mockRequireRole.mockReturnValue(null);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.settings.theme).toBe('dark');
    expect(body.settings.language).toBe('en');
  });

  // #809: the wall, children and any other caller who may not change
  // settings get only what the screens need.
  describe('who may read what (#809)', () => {
    const rows = [
      { key: 'theme', value: 'dark' },
      { key: 'credentials.google', value: { clientId: 'enc', clientSecret: 'enc' } },
      { key: 'wifiConfig', value: { ssid: 'Example', password: 'enc' } },
      { key: 'telemetry.instanceId', value: 'abc' },
      { key: 'busGmailLabel', value: 'Bus' },
      { key: 'mapboxToken', value: 'token' },
      { key: 'displayUserId', value: 'u1' },
      { key: 'security', value: { requirePinForEveryChange: false, pinLength: 4 } },
    ];

    it('a caller who may not change settings gets no credentials, Wi-Fi, ids or tokens, and only the PIN switch of security', async () => {
      mockGetDisplayAuth.mockResolvedValue({ userId: 'display', role: 'guest' });
      mockRequireRole.mockReturnValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
      mockFrom.mockResolvedValue(rows);
      const body = await (await GET()).json();
      expect(Object.keys(body.settings).sort()).toEqual(['security', 'theme']);
      expect(body.settings.security).toEqual({ requirePinForEveryChange: false });
    });

    // #1224: an allowlist, so a key nobody listed stays private.
    it('a caller who may not change settings gets only the keys the screens read', async () => {
      const wallKeys = [
        'theme', 'locale', 'timeFormat', 'timezone', 'weekStartsOn', 'hiddenPages', 'dockPages',
        'calendarHiddenHours', 'calendarPastEvents', 'input.tapCompletesTask', 'shoppingCategories', 'wallpaperScenery', 'photoCaptionDate',
        'photoCaptionPlace', 'photoOnThisDay', 'input.virtualKeyboardEnabled',
        'scanner.soundEnabled', 'scanner.soundStyle',
      ];
      const privateKeys = [
        'location', 'busDriverNames', 'someKeyAddedLater', 'scanner.defaultListId', 'weather',
      ];
      mockGetDisplayAuth.mockResolvedValue({ userId: 'display', role: 'guest' });
      mockRequireRole.mockReturnValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
      mockFrom.mockResolvedValue([...wallKeys, ...privateKeys].map((key) => ({ key, value: 'x' })));
      const body = await (await GET()).json();
      expect(Object.keys(body.settings).sort()).toEqual([...wallKeys].sort());
    });

    it('a parent still reads every setting', async () => {
      mockRequireRole.mockReturnValue(null);
      mockFrom.mockResolvedValue(rows);
      const body = await (await GET()).json();
      expect(Object.keys(body.settings)).toHaveLength(rows.length);
      expect(body.settings.security).toEqual({ requirePinForEveryChange: false, pinLength: 4 });
    });
  });
});

describe('PATCH /api/settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequireAuth.mockResolvedValue(parentAuth);
    mockRequireRole.mockReturnValue(null);
    mockRequireSettingsPin.mockResolvedValue(null);
    mockInvalidateEntity.mockResolvedValue(undefined);

    // Default: setting does not yet exist → insert path
    mockSelect.mockReturnValue({ from: mockFrom });
    mockFrom.mockReturnValue({ where: mockWhere });
    mockWhere.mockResolvedValue([]);

    mockInsert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        onConflictDoUpdate: jest.fn().mockResolvedValue(undefined),
        returning: jest.fn().mockResolvedValue([{ key: 'theme', value: 'light' }]),
      }),
    });
  });

  it('returns 401 when not authenticated', async () => {
    mockRequireAuth.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    const res = await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
    expect(res.status).toBe(401);
  });

  it('returns 403 when non-parent tries to update settings', async () => {
    mockRequireRole.mockReturnValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
    const res = await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
    expect(res.status).toBe(403);
  });

  it('returns 400 when key is missing', async () => {
    const res = await PATCH(makePatchRequest({ value: 'dark' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when value is missing', async () => {
    const res = await PATCH(makePatchRequest({ key: 'theme' }));
    expect(res.status).toBe(400);
  });

  it('upserts an existing setting successfully', async () => {
    // Existing setting → update path
    mockWhere.mockResolvedValue([{ key: 'theme', value: 'dark' }]);
    mockUpdate.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(undefined),
      }),
    });

    const res = await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.value).toBe('light');
  });

  it('invalidates weather cache when location setting changes', async () => {
    mockWhere.mockResolvedValue([{ key: 'location', value: 'New York' }]);
    mockUpdate.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(undefined),
      }),
    });

    await PATCH(makePatchRequest({ key: 'location', value: 'London' }));
    expect(mockInvalidateEntity).toHaveBeenCalledWith('weather');
  });

  // Weekly goal and point totals start on the week-start day, and event days
  // and chore due dates are worked out in the household zone (#1226).
  it('drops cached goals and points when the week start changes', async () => {
    mockWhere.mockResolvedValue([]);
    const res = await PATCH(makePatchRequest({ key: 'weekStartsOn', value: '1' }));
    expect(res.status).toBe(200);
    expect(mockInvalidateEntity).toHaveBeenCalledWith('goals');
    expect(mockInvalidateEntity).toHaveBeenCalledWith('points');
    expect(mockInvalidateEntity).not.toHaveBeenCalledWith('events');
  });

  it('drops cached events and chores when the household time zone changes', async () => {
    mockWhere.mockResolvedValue([]);
    const res = await PATCH(makePatchRequest({ key: 'timezone', value: 'Asia/Kolkata' }));
    expect(res.status).toBe(200);
    expect(mockInvalidateEntity).toHaveBeenCalledWith('events');
    expect(mockInvalidateEntity).toHaveBeenCalledWith('chores');
  });

  it('drops none of them for an unrelated setting', async () => {
    mockWhere.mockResolvedValue([]);
    await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
    expect(mockInvalidateEntity).not.toHaveBeenCalled();
  });

  describe('unauthenticated setup-bootstrap exception for pinLength', () => {
    beforeEach(() => {
      // No session/parent account exists yet — requireAuth() 401s.
      mockRequireAuth.mockResolvedValue(
        NextResponse.json({ error: 'Authentication required' }, { status: 401 })
      );
    });

    it('allows writing pinLength before setup is complete', async () => {
      // setup not complete -> bootstrap write allowed. The remaining select()
      // is the "does this setting already exist" lookup (no row -> insert).
      mockIsSetupComplete.mockResolvedValue(false);
      mockWhere.mockResolvedValueOnce([]);

      const res = await PATCH(makePatchRequest({ key: 'pinLength', value: '5' }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ key: 'pinLength', value: '5' });
      expect(mockInsert).toHaveBeenCalled();
      // No parent session exists yet, so this write must not be attributed to a user.
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it('rejects writing pinLength once setup is already complete', async () => {
      // setup is done -> bootstrap no longer applies, unauthenticated write 401s.
      mockIsSetupComplete.mockResolvedValue(true);

      const res = await PATCH(makePatchRequest({ key: 'pinLength', value: '5' }));
      expect(res.status).toBe(401);
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('rejects unauthenticated writes to every other setting key', async () => {
      const res = await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
      expect(res.status).toBe(401);
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    // The household step and the Done step of the wizard write these before
    // any parent session exists. They were refused, and the screen still
    // showed the choice as made.
    it.each([
      ['timezone', 'America/Chicago'],
      ['weekStartsOn', '1'],
      ['location', { lat: 41.9, lon: -87.6, displayName: 'Springfield' }],
      ['location', null],
      ['telemetry.enabled', false],
      ['firstLook', 'night'], // the wizard's Pick a look step (#808)
    ])('allows writing %s before setup is complete', async (key, value) => {
      mockIsSetupComplete.mockResolvedValue(false);
      mockWhere.mockResolvedValueOnce([]);

      const res = await PATCH(makePatchRequest({ key, value }));
      expect(res.status).toBe(200);
      expect(mockInsert).toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it.each([
      ['timezone', 'America/Chicago'],
      ['telemetry.enabled', false],
    ])('rejects writing %s once setup is complete', async (key, value) => {
      mockIsSetupComplete.mockResolvedValue(true);

      const res = await PATCH(makePatchRequest({ key, value }));
      expect(res.status).toBe(401);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it.each([
      ['location', 'Springfield'],
      ['location', { lat: 200, lon: 0, displayName: 'x' }],
      ['telemetry.enabled', 'false'],
      ['firstLook', 'neon'],
    ])('rejects a malformed %s on the setup path', async (key, value) => {
      mockIsSetupComplete.mockResolvedValue(false);

      const res = await PATCH(makePatchRequest({ key, value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });

  describe('value checks that apply to every caller', () => {
    it.each(['Not/AZone', '', 42])('rejects the time zone %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'timezone', value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('accepts a real IANA time zone', async () => {
      const res = await PATCH(makePatchRequest({ key: 'timezone', value: 'Asia/Kolkata' }));
      expect(res.status).toBe(200);
    });

    it.each(['2', 1, 'monday'])('rejects the week start %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'weekStartsOn', value }));
      expect(res.status).toBe(400);
    });

    it.each(['true', 1, null])('rejects the aurora switch %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'nightSkyAurora', value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    // Placed in the first-paint script by the root layout, so only the four
    // known words may be stored (#808, #1415).
    it.each(['sepia', "dark';alert(1)//", 1, null])('rejects the default mode %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'defaultThemeMode', value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it.each(['light', 'dark', 'system', 'dark-at-night'])('accepts the default mode %s', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'defaultThemeMode', value }));
      expect(res.status).toBe(200);
    });

    it('accepts the aurora switch on', async () => {
      const res = await PATCH(makePatchRequest({ key: 'nightSkyAurora', value: true }));
      expect(res.status).toBe(200);
    });

    it.each(['shown', 'hidden', '', true, 1])('rejects the past events mode %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'calendarPastEvents', value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it.each(['dim', 'hide'])('accepts the past events mode %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'calendarPastEvents', value }));
      expect(res.status).toBe(200);
    });

    // New and unnamed screens' idle and night look (#1351): every unnamed browser reads it.
    it.each([
      'photos',
      { day: 'photos', night: 'photos', switch: { by: 'sun', duskOffset: 30, dawnOffset: -30 }, nightLevel: 40 },
      { day: 'lamp', night: 'photos', switch: { by: 'sun', duskOffset: 30, dawnOffset: -30 }, nightLevel: 0 },
      { day: 'photos', night: 'photos', switch: { by: 'clock', from: '21:00', to: '21:00' }, nightLevel: 0 },
    ])('refuses the starting idle and night look %p', async (value) => {
      const res = await PATCH(makePatchRequest({ key: 'screenStartingDay', value }));
      expect(res.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('accepts a starting idle and night look', async () => {
      const res = await PATCH(makePatchRequest({
        key: 'screenStartingDay',
        value: { day: 'photos', night: 'off', switch: { by: 'sun', duskOffset: 30, dawnOffset: -30 }, nightLevel: 50 },
      }));
      expect(res.status).toBe(200);
    });

    it('refuses "show", which the agenda no longer offers', async () => {
      const res = await PATCH(makePatchRequest({ key: 'calendarPastEvents', value: 'show' }));
      expect(res.status).toBe(400);
    });
  });
});

// #1529: the settings that decide who can do what need the Settings PIN.
describe('PATCH /api/settings and the Settings PIN', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequireAuth.mockResolvedValue(parentAuth);
    mockRequireRole.mockReturnValue(null);
    mockRequireSettingsPin.mockResolvedValue(NextResponse.json({ settingsPinRequired: true }, { status: 403 }));
    mockSelect.mockReturnValue({ from: mockFrom });
    mockFrom.mockReturnValue({ where: mockWhere });
    mockWhere.mockResolvedValue([]);
    mockInsert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        onConflictDoUpdate: jest.fn().mockResolvedValue(undefined),
        returning: jest.fn().mockResolvedValue([{ key: 'theme', value: 'light' }]),
      }),
    });
  });

  it.each(['security', 'displayUserId'])('refuses %s without a recent Settings PIN', async (key) => {
    const res = await PATCH(makePatchRequest({ key, value: key === 'security' ? {} : 'parent-1' }));
    expect(res.status).toBe(403);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('lets the theme, written from outside Settings too, through without it', async () => {
    const res = await PATCH(makePatchRequest({ key: 'theme', value: 'light' }));
    expect(res.status).toBe(200);
    expect(mockRequireSettingsPin).not.toHaveBeenCalled();
  });
});
