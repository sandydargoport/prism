/** Moves the made-up family in: Prism's own sample data, then the way the demo likes the house set up. */
import { eq } from 'drizzle-orm';
import { calendarSources, events, users } from '@/lib/db/schema';
import { db } from './shims/db-client';

type Call = (url: string, init?: RequestInit) => Promise<Response>;

/** A full day for everyone, so whatever hour a visitor arrives the calendar has something to say. */
const TODAY: [who: string, title: string, from: number, to: number][] = [
  ['Family', 'Pancake Breakfast', 7, 8],
  ['Alex', 'Gym', 9, 10],
  ['Alex', 'Pick Up Groceries', 15, 16.5],
  ['Jordan', 'Yoga', 10, 11],
  ['Jordan', 'Client Call', 14, 15.5],
  ['Emma', 'Library Trip', 10.5, 12],
  ['Emma', 'Robotics Club', 13, 14.5],
  ['Sophie', 'Playdate with Mia', 12.5, 14.5],
  ['Sophie', 'Ballet', 17.5, 18.5],
];
const FAMILY_COLOR = '#FF7D68';

async function fillToday(): Promise<void> {
  const people = await db.select({ id: users.id, name: users.name, color: users.color }).from(users);
  const sources = await db.select({ id: calendarSources.id, name: calendarSources.dashboardCalendarName, isFamily: calendarSources.isFamily }).from(calendarSources);
  // The sample data gives Family and Jordan the same pink.
  const family = sources.find((s) => s.isFamily)!.id;
  await db.update(calendarSources).set({ color: FAMILY_COLOR }).where(eq(calendarSources.id, family));
  await db.update(events).set({ color: FAMILY_COLOR }).where(eq(events.calendarSourceId, family));
  const at = (hour: number) => { const d = new Date(); d.setHours(Math.floor(hour), (hour % 1) * 60, 0, 0); return d; };
  await db.insert(events).values(TODAY.flatMap(([who, title, from, to]) => {
    const person = people.find((p) => p.name === who);
    const source = sources.find((s) => s.name.startsWith(who));
    return source ? [{ calendarSourceId: source.id, title, startTime: at(from), endTime: at(to), color: person?.color ?? FAMILY_COLOR }] : [];
  }));
}

export async function arrange(call: Call): Promise<void> {
  const { seeded } = await import('demo:seed');
  await seeded;
  const send = async (method: string, url: string, body: unknown) => {
    const r = await call(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) console.error('[demo] arranging', url, r.status, await r.clone().text());
  };
  const setting = (key: string, value: unknown) => send('PATCH', '/api/settings', { key, value });
  // Signed in as Alex, a parent, so every tap works from the start.
  await send('POST', '/api/auth/login', { memberIndex: 0, pin: '1234' });
  // Reading the groups the first time makes one per person, and puts their calendars in them.
  const { groups } = (await (await call('/api/calendar-groups')).json()) as { groups: { id: string; type: string }[] };
  await send('PATCH', `/api/calendar-groups/${groups.find((g) => g.type === 'family')!.id}`, { color: FAMILY_COLOR });
  await fillToday();
  await setting('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
  await setting('wallpaperScenery', true);
  await setting('calendarHiddenHours', { mode: 'auto-fit', startHour: 0, endHour: 6, bufferHours: 0, enabled: true });
  // Left alone, the screen shows the season by day and the stars at night.
  await setting('screenStartingDay', { day: 'seasons', night: 'sky', switch: { by: 'sun', duskOffset: 30, dawnOffset: -30 }, nightLevel: 0 });

  const { layouts } = (await (await call('/api/layouts')).json()) as { layouts: { id: string; isDefault: boolean }[] };
  // No cards and no lines. Chores sit low, where the first photo is dark.
  const clear = { visible: true, backgroundColor: 'transparent', outlineColor: 'transparent' };
  // The clock and weather leave their color to Prism, whose small text shows up better against the sky.
  const white = { ...clear, textColor: '#ffffff', gridLineOpacity: 0 };
  await send('PATCH', `/api/layouts/${layouts.find((l) => l.isDefault)!.id}`, {
    name: 'Kitchen',
    widgets: [
      { i: 'clock', x: 0, y: 0, w: 16, h: 6, ...clear },
      { i: 'weather', x: 34, y: 0, w: 14, h: 6, ...clear },
      { i: 'calendar', x: 0, y: 6, w: 34, h: 21, ...white },
      { i: 'chores', x: 34, y: 15, w: 14, h: 12, ...white },
    ],
  });
}
