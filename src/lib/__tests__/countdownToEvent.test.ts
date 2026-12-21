/**
 * Count down to this (#1593): the dashboard's Countdown counts to the event,
 * one is added when the dashboard has none, and the other widgets stay.
 */
import { countDownToEvent, pointCountdownAt } from '@/lib/countdownToEvent';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';

const TZ = 'America/Chicago';
const event = { id: 'ev-1', title: 'Science fair', startTime: new Date('2027-03-05T21:00:00Z'), allDay: false };
const clock: WidgetConfig = { i: 'clock', x: 0, y: 0, w: 16, h: 16, visible: true, settings: { seconds: true } };

describe('pointCountdownAt', () => {
  it('points a Countdown with no date at the event and keeps its other settings', () => {
    const countdown: WidgetConfig = { i: 'countdown', x: 20, y: 0, w: 10, h: 8, settings: { showTime: true } };
    const out = pointCountdownAt([clock, countdown], event, TZ);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(clock);
    expect(out[1]).toMatchObject({ i: 'countdown', x: 20, y: 0 });
    expect(out[1]!.settings).toEqual({ label: 'Science fair', date: '2027-03-05', time: '15:00', showTime: true, eventId: 'ev-1' });
  });

  it('keeps the date a Countdown already counts to and adds the event as one more (#1594)', () => {
    const countdown: WidgetConfig = { i: 'countdown', x: 20, y: 0, w: 10, h: 8, settings: { label: 'Vacation', date: '2027-01-01', showTime: true } };
    const out = pointCountdownAt([clock, countdown], event, TZ);
    expect(out[1]!.settings).toEqual({
      label: 'Vacation', date: '2027-01-01', showTime: true,
      more: [{ label: 'Science fair', date: '2027-03-05', time: '15:00', eventId: 'ev-1' }],
    });
    // Counting down to the same event again adds nothing.
    expect(pointCountdownAt(out, event, TZ)[1]!.settings).toEqual(out[1]!.settings);
  });

  it('adds a Countdown in a free place when the dashboard has none', () => {
    const out = pointCountdownAt([clock], { ...event, allDay: true, startTime: new Date('2027-03-05T00:00:00Z') }, TZ);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(clock);
    const added = out[1]!;
    expect(added).toMatchObject({ i: 'countdown', w: 10, h: 8, visible: true });
    expect(added.x >= 16 || added.y >= 16).toBe(true);
    expect(added.settings).toEqual({ label: 'Science fair', date: '2027-03-05', eventId: 'ev-1' });
  });
});

describe('countDownToEvent', () => {
  const layouts = [
    { id: 'home', name: 'Home', isDefault: true, widgets: [clock] },
    { id: 'kitchen', name: 'Kitchen', isDefault: false, widgets: [] },
  ];
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn(async (url: string) => (url === '/api/layouts'
      ? { ok: true, json: async () => ({ layouts }) }
      : { ok: true, json: async () => ({}) }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('saves to the dashboard this screen shows', async () => {
    expect(await countDownToEvent(event, TZ, 'kitchen')).toBe(true);
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('/api/layouts/kitchen');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body).widgets).toEqual([expect.objectContaining({ i: 'countdown', settings: expect.objectContaining({ eventId: 'ev-1' }) })]);
  });

  it('uses the household default dashboard when none is in use here', async () => {
    expect(await countDownToEvent(event, TZ)).toBe(true);
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('/api/layouts/home');
    expect(JSON.parse(init.body).widgets.map((w: WidgetConfig) => w.i)).toEqual(['clock', 'countdown']);
  });
});
