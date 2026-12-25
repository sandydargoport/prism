/**
 * What scripts/capture-front-page.ts records for the site's front page
 * (overrides/home.html), and the sample plans it shows. Kept apart from the
 * recorder, which launches a browser the moment it loads, so jest can read it
 * (src/lib/__tests__/frontPageClips.test.ts).
 */

/** Every clip, with the size of the file. Each also gets a .jpg to show before it plays. */
export const CLIPS = {
  split: [1600, 1000],
  chores: [1120, 840],
  recipe: [1120, 840],
  sophie: [1260, 840],
  cart: [1120, 840],
  stars: [1600, 900],
  winter: [480, 1080],
  spring: [480, 1080],
  summer: [480, 1080],
  autumn: [480, 1080],
} as const satisfies Record<string, readonly [width: number, height: number]>;
export type ClipName = keyof typeof CLIPS;

/** Pictures that do not move. */
export const STILLS = {
  wall: [2200, 1238],
  phone: [600, 1298],
} as const satisfies Record<string, readonly [width: number, height: number]>;

/** The page's color for each person. The family's own color is the page's coral, so nobody shares it. */
export const COLORS = {
  Family: '#FF7D68',
  Alex: '#3B82F6',
  Jordan: '#EC4899',
  Emma: '#10B981',
  Sophie: '#F59E0B',
} as const;
export type Who = keyof typeof COLORS;

/**
 * One busy week, in days from the fixed moment's Wednesday and local hours.
 * The seed's week is quiet, and the page's first clip is about a crowded day.
 * Every name is made up. Today carries what the page's words promise: soccer
 * at 4:00, ballet at 5:30 and movie night at 7:00.
 */
export const WEEK: ReadonlyArray<readonly [who: Who, title: string, day: number, from: number, to: number, place?: string]> = [
  ['Family', 'Pancakes with Grandpa Joe', -3, 9, 11],
  ['Emma', 'Swim Meet', -3, 13, 14.5],
  ['Sophie', 'Playdate with Mia', -3, 16, 17],
  ['Alex', 'Gym', -2, 8, 9],
  ['Jordan', 'Client Call', -2, 11, 12],
  ['Emma', 'Robotics Club', -2, 15.5, 17],
  ['Jordan', 'Morning Run', -1, 7.5, 8.5],
  ['Alex', 'Lunch with Sam', -1, 12, 13],
  ['Sophie', 'Ballet', -1, 17, 18],
  ['Family', 'Taco Night at the Lees', -1, 18.5, 20],

  ['Family', 'Pancake Breakfast', 0, 7, 8],
  ['Jordan', 'Camp Drop-off', 0, 8, 9],
  ['Alex', 'Gym', 0, 9, 10],
  ['Sophie', 'Piano Practice', 0, 9, 9.75],
  ['Jordan', 'Yoga', 0, 10, 11],
  ['Emma', 'Library Trip', 0, 10.5, 12],
  ['Alex', 'Dentist', 0, 12, 13],
  ['Sophie', 'Playdate with Mia', 0, 12.5, 14.5],
  ['Emma', 'Bake Cookies', 0, 13, 14.5],
  ['Jordan', 'Garden Center', 0, 14, 16],
  ['Alex', 'Pick Up Groceries', 0, 15, 16.5],
  ['Emma', 'Soccer Practice', 0, 16, 17.5, 'Community Park'],
  ['Sophie', 'Ballet Rehearsal', 0, 17.5, 18.5],
  ['Family', 'Family Movie Night', 0, 19, 21],

  ['Jordan', 'Lunch with Priya', 1, 12, 13.5],
  ['Emma', 'Swim Practice', 1, 15.5, 17],
  ['Sophie', 'Piano Recital', 1, 18, 19.5, 'School Auditorium'],
  ['Alex', 'Budget Review', 2, 9, 10.5],
  ['Sophie', 'Scouts', 2, 16, 17],
  ['Emma', 'Swim Meet', 3, 9, 10.5],
  ['Sophie', 'Birthday Party for Lucas', 3, 11.5, 13],
  ['Sophie', 'Piano Lesson', 3, 16, 16.75],
];

export type ClipEvent = {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  color: string;
  calendarSource: { id: string; name: string; color: string; provider: string };
  [field: string]: unknown;
};

const HOUR = 3_600_000;

/**
 * WEEK as /api/events answers it, on the seeded family's own calendars.
 * `today` is the fixed day's local midnight. No clip crosses a clock change.
 */
export function weekEvents(today: Date, calendars: Record<Who, { id: string; name: string }>): ClipEvent[] {
  return WEEK.map(([who, title, day, from, to, place], i) => {
    const at = (hour: number) => new Date(today.getTime() + (day * 24 + hour) * HOUR).toISOString();
    return {
      id: `front-page-${i}`,
      title,
      description: null,
      location: place ?? null,
      startTime: at(from),
      endTime: at(to),
      allDay: false,
      recurring: false,
      recurrenceRule: null,
      color: COLORS[who],
      reminderMinutes: null,
      inSeries: false,
      calendarSource: { ...calendars[who], color: COLORS[who], provider: 'local' },
      createdAt: today.toISOString(),
      updatedAt: today.toISOString(),
    };
  });
}

/** The idle screen in each season: a local afternoon or evening, and its weather in °F. */
export const SEASONS = {
  winter: { at: '2027-01-16T21:10:00Z', temp: 28, condition: 'snowy', description: 'Light snow' },
  spring: { at: '2027-04-18T20:10:00Z', temp: 63, condition: 'sunny', description: 'Clear' },
  summer: { at: '2027-07-11T02:25:00Z', temp: 74, condition: 'sunny', description: 'Clear' },
  autumn: { at: '2027-10-16T21:10:00Z', temp: 58, condition: 'partly-cloudy', description: 'Partly cloudy' },
} as const;
