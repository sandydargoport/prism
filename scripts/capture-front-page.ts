/**
 * Record the clips and pictures on the docs site's front page into
 * docs/demos/front/. The Refresh Screenshots workflow runs this after
 * scripts/capture-screenshots.ts, on the same throwaway seeded instance.
 *
 *   npm run screenshots:front                 # everything
 *   npm run screenshots:front -- split cart   # just these
 *
 * Needs ffmpeg, a freshly seeded instance (recording ticks off a chore and
 * three hardware items for real, so a second run finds them already done) and
 * PRISM_SEED_NOW, the moment the seed was drawn for.
 *
 * It refuses to run without E2E_HAS_TEST_DB=1, for the reason given in
 * capture-screenshots.ts: what lands in docs/demos/ is published, and no
 * scanner here can read a picture. The plans on the calendar are the made-up
 * week in front-page-specs.ts, never the target's own events.
 *
 * How a clip is made: the page's clock is stopped, then moved on by one frame
 * at a time with a picture taken at each step. A slow machine therefore takes
 * longer, but every clip comes out equally smooth.
 */

import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { LOOKS } from '../src/lib/looks';
import { SCENERY } from '../src/lib/scenery';
import { dayWindowUtc, todayKey } from '../src/lib/utils/zonedDate';
import { CLIPS, COLORS, SEASONS, STILLS, WEEK, weekEvents, type ClipEvent, type ClipName, type Who } from './front-page-specs';
import { freezeWeather } from './frozen-weather';
import { scenerySource } from './screenshot-specs';

if (process.env.E2E_HAS_TEST_DB !== '1') {
  console.error('capture-front-page: refusing to run without E2E_HAS_TEST_DB=1. See the note at the top of this file.');
  process.exit(1);
}
if (!process.env.PRISM_SEED_NOW) {
  console.error('capture-front-page: set PRISM_SEED_NOW to the moment the database was seeded for.');
  process.exit(1);
}

const BASE_URL = process.env.PRISM_URL || 'http://localhost:3010';
const PIN = '1234';
const NOW = process.env.PRISM_SEED_NOW;
const TIMEZONE = process.env.TZ || 'America/Chicago';
const OUT_DIR = path.resolve(__dirname, '..', 'docs', 'demos', 'front');
const FPS = 30;
const PLACE = { location: 'Springfield, IL', timezone: 'America/Chicago', lat: 39.78, lon: -89.65, units: { temperature: 'F', windSpeed: 'mph', precipitation: 'in' } };

const run = promisify(execFile);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// ─── The page being filmed ──────────────────────────────────────────────────

type Widget = { i: string; x: number; y: number; w: number; h: number; [option: string]: unknown };
type Json = Record<string, unknown>;

type Scene = {
  url: string;
  /** Who is signed in. Leave out for a wall nobody is signed in on. */
  as?: Who;
  size: readonly [width: number, height: number];
  /** Pixels in the picture per pixel on the page. */
  scale: number;
  at?: string;
  dark?: boolean;
  phone?: boolean;
  photo?: string;
  weather?: Json;
  storage?: Record<string, string>;
  /** Change the default dashboard on its way to the page. The database keeps its own. */
  layout?: Json;
  settings?: Json;
  /** The landscape behind the idle screen. */
  idlePhoto?: string;
};

/** A new install's colors, and a day that runs from seven in the morning to nine at night. */
const SETTINGS: Json = {
  theme: { mode: 'light', paletteId: LOOKS.photo.paletteId },
  calendarHiddenHours: { mode: 'manual', startHour: 21, endHour: 7, bufferHours: 1, enabled: true },
};

/** Alex picks spaghetti on this page, so tonight is the seed's spaghetti dinner instead of its leftovers. */
function spaghettiTonight(meals: Json[]): Json[] {
  const today = todayKey(TIMEZONE, new Date(NOW));
  const spaghetti = meals.find((m) => /^Spaghetti/.test(String(m.name)));
  return meals.map((m) => (spaghetti && m.date === today && m.mealType === 'dinner' ? { ...m, name: spaghetti.name, recipeId: spaghetti.recipeId } : m));
}

const widget = (i: string, x: number, y: number, w: number, h: number, options: Json = {}): Widget => ({
  i, x, y, w, h, visible: true, showWhenIdle: i === 'clock' || i === 'weather', ...options,
});

/** Show where a finger lands, so a silent clip explains itself. */
function showTaps() {
  window.addEventListener('pointerdown', (e) => {
    const dot = document.createElement('div');
    dot.style.cssText =
      `position:fixed;z-index:99999;pointer-events:none;left:${e.clientX - 26}px;top:${e.clientY - 26}px;` +
      'width:52px;height:52px;border-radius:50%;background:rgba(240,80,60,.45);box-shadow:0 0 0 3px rgba(255,255,255,.8)';
    document.body.append(dot);
    dot.animate([{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(1.25)', opacity: 0 }], { duration: 650, easing: 'ease-out' })
      .onfinish = () => dot.remove();
  }, true);
}

async function signIn(page: Page, who: Who) {
  const family = await (await page.request.get('/api/family')).json();
  const members: Array<{ name: string; id?: string; loginIndex?: number }> = family.members ?? family;
  const member = members.find((m) => m.name === who);
  if (!member) throw new Error(`${who} is not in /api/family. Was the database seeded?`);
  const answer = await page.request.post('/api/auth/login', {
    data: member.id ? { pin: PIN, userId: member.id } : { pin: PIN, memberIndex: member.loginIndex },
  });
  if (!answer.ok()) throw new Error(`Signing in as ${who} failed: ${answer.status()}`);
}

/** Answer a GET with the server's own reply, changed. Anything else goes through untouched. */
async function rewrite(context: BrowserContext, url: RegExp, change: (body: Json, url: URL) => Json) {
  await context.route(url, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    await route.fulfill({ response, json: change(await response.json(), new URL(route.request().url())) });
  });
}

/** The made-up week, on the seed's own calendars. Read once, signed in, before anything is filmed. */
async function sampleWeek(browser: Browser): Promise<ClipEvent[]> {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  await signIn(page, 'Alex');
  // The first request for the groups creates them and ties each calendar to
  // one. A calendar read before that belongs to nobody, and Split leaves its
  // events out.
  await page.request.get('/api/calendar-groups');
  const { calendars } = (await (await page.request.get('/api/calendars')).json()) as {
    calendars: Array<{ id: string; dashboardCalendarName: string }>;
  };
  await context.close();
  const own = Object.fromEntries((Object.keys(COLORS) as Who[]).map((who) => {
    const name = who === 'Family' ? 'Family' : `${who}'s`;
    const calendar = calendars.find((c) => c.dashboardCalendarName === name);
    if (!calendar) throw new Error(`The seeded calendar "${name}" is missing from /api/calendars`);
    return [who, { id: calendar.id, name }];
  })) as Record<Who, { id: string; name: string }>;
  const now = new Date(NOW);
  return weekEvents(dayWindowUtc(todayKey(TIMEZONE, now), TIMEZONE).start, own);
}

async function open(browser: Browser, week: ClipEvent[], scene: Scene): Promise<Page> {
  const at = scene.at ?? NOW;
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: scene.size[0], height: scene.size[1] },
    deviceScaleFactor: scene.scale,
    isMobile: Boolean(scene.phone),
    hasTouch: true,
    timezoneId: TIMEZONE,
    reducedMotion: 'no-preference',
    colorScheme: scene.dark ? 'dark' : 'light',
    // It would answer from its own cache, out of reach of the routes below.
    serviceWorkers: 'block',
  });
  await context.addInitScript(showTaps);
  await context.addInitScript((storage) => {
    try { for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value); } catch { /* storage blocked */ }
  }, {
    'prism:not-a-screen': '1',
    'prism-new-look-offer-dismissed': '1',
    'prism-chores-group-by-user': 'true',
    ...scene.storage,
  });

  await context.route('**/api/weather**', (route) =>
    route.fulfill({ json: { ...freezeWeather(PLACE, at), ...scene.weather } }));
  await rewrite(context, /\/api\/events(\?|$)/, (body, url) => {
    const from = url.searchParams.get('startDate') ?? '';
    const to = url.searchParams.get('endDate') ?? '9';
    const events = week.filter((e) => Date.parse(e.endTime) >= Date.parse(from) && Date.parse(e.startTime) <= Date.parse(to));
    return { ...body, events, total: events.length };
  });
  // The seed gives the family Sophie's yellow and Jordan's pink; the page needs one color each.
  const colored = (list: unknown, isFamily: (item: Json) => boolean) =>
    (list as Json[]).map((item) => (isFamily(item) ? { ...item, color: COLORS.Family } : item));
  await rewrite(context, /\/api\/calendar-groups(\?|$)/, (body) => ({ ...body, groups: colored(body.groups, (g) => g.type === 'family') }));
  await rewrite(context, /\/api\/calendars(\?|$)/, (body) => ({ ...body, calendars: colored(body.calendars, (c) => c.isFamily === true) }));
  await rewrite(context, /\/api\/settings(\?|$)/, (body) => ({ ...body, settings: { ...(body.settings as Json), ...SETTINGS, ...scene.settings } }));
  await rewrite(context, /\/api\/meals(\?|$)/, (body) => ({ ...body, meals: spaghettiTonight(body.meals as Json[]) }));
  if (scene.layout) {
    await rewrite(context, /\/api\/layouts(\?|$)/, (body) => ({
      ...body,
      layouts: (body.layouts as Json[]).map((l) => (l.isDefault ? { ...l, view: 'grid', ...scene.layout } : l)),
    }));
  }
  if (scene.photo) await context.route(`**${SCENERY[0]!.src}`, (route) => route.fulfill({ path: scenerySource(scene.photo!) }));
  if (scene.idlePhoto) {
    const photo = { id: 'front', filename: 'front.webp', originalFilename: 'front.webp', mimeType: 'image/webp', width: 3840, height: 2160, orientation: 'landscape', usage: 'screensaver', takenAt: null };
    await context.route(/\/api\/photos(\?|$)/, (route) => route.fulfill({ json: { photos: [photo], total: 1 } }));
    await context.route(/\/api\/photos\/front\/file/, (route) => route.fulfill({ path: scenerySource(scene.idlePhoto!), contentType: 'image/webp' }));
  }

  const page = await context.newPage();
  await page.clock.install({ time: new Date(at) });
  if (scene.as) await signIn(page, scene.as);
  await go(page, scene.url);
  return page;
}

async function go(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  // The dev server's own badge and error box.
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForFunction(() => {
    const text = document.body.innerText.trim();
    return text && text !== 'Prism' && !/Loading[\s\w]*(\.\.\.|…)/i.test(text)
      && !document.querySelector('[class*="animate-pulse"], [class*="animate-spin"], [class*="skeleton"]');
  }, null, { timeout: 60_000 });
  await page.waitForTimeout(2000);
}

// ─── Filming ────────────────────────────────────────────────────────────────

/** Stop the page's clock, so nothing moves until the camera says so. */
async function freeze(page: Page) {
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
}

/** Move the page's timers and its CSS animations on together. */
async function advance(page: Page, ms: number) {
  await page.clock.runFor(ms);
  await page.evaluate((ms) => {
    const w = window as unknown as { seen?: WeakSet<Animation> };
    const seen = (w.seen ??= new WeakSet());
    for (const a of document.getAnimations()) {
      try {
        if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; continue; }
        const end = Number(a.effect!.getComputedTiming().endTime);
        const next = Number(a.currentTime ?? 0) + ms;
        if (next >= end) a.finish(); else a.currentTime = next;
      } catch { /* the animation ended with its element */ }
    }
  }, ms);
}

type Cue = readonly [atMs: number, act: () => Promise<unknown>];
type Clip = { width: number; height: number; x: number; y: number };

/** Film the page for a while, doing each cue when its moment comes. */
async function film(page: Page, dir: string, seconds: number, cues: readonly Cue[] = [], clip?: Clip) {
  fs.mkdirSync(dir, { recursive: true });
  const waiting = [...cues];
  const frames = Math.round(seconds * FPS);
  for (let f = 0; f < frames; f++) {
    const at = Math.round((f * 1000) / FPS);
    while (waiting.length > 0 && waiting[0]![0] <= at) {
      await waiting.shift()![1]();
      await pause(400); // the server's answer comes in real time
    }
    await advance(page, Math.round(((f + 1) * 1000) / FPS) - at);
    await page.screenshot({ path: path.join(dir, `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 93, animations: 'allow', clip });
  }
}

const frame = (dir: string, n: number) => path.join(dir, `${String(n).padStart(4, '0')}.jpg`);
const moving = (dir: string) => ['-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg')];
const still = (file: string, seconds: number) => ['-loop', '1', '-t', String(seconds), '-framerate', String(FPS), '-i', file];

/** Write one clip, and the picture shown before it plays. */
async function write(name: ClipName, inputs: string[], poster: string, chain?: string) {
  const [w, h] = CLIPS[name];
  const size = `scale=${w}:${h}:flags=lanczos,format=yuv420p,settb=AVTB,fps=${FPS}`;
  const filter = chain ? chain.replaceAll('SIZE', size) : `[0]${size}`;
  await run('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filter, '-c:v', 'libx264', '-crf', name === 'stars' ? '27' : '23',
    '-preset', 'slow', '-pix_fmt', 'yuv420p', '-map_metadata', '-1', '-movflags', '+faststart', '-an', path.join(OUT_DIR, `${name}.mp4`)]);
  await picture(poster, path.join(OUT_DIR, `${name}.jpg`), CLIPS[name]);
}

async function picture(from: string, to: string, [w, h]: readonly [number, number]) {
  await run('ffmpeg', ['-v', 'error', '-y', '-i', from, '-vf', `scale=${w}:${h}:flags=lanczos`, '-frames:v', '1', '-q:v', '4', '-map_metadata', '-1', to]);
}

/** Cut from the clip to a second screen, sliding it in. */
const slideTo = (atSeconds: number) => `[0]SIZE[a];[1]SIZE[b];[a][b]xfade=transition=slideleft:duration=0.4:offset=${atSeconds}`;
/** Fade the end into the beginning, so the loop has no jump. */
const loop = (atSeconds: number, fade: number) => `[0]SIZE[a];[1]SIZE[b];[a][b]xfade=transition=fade:duration=${fade}:offset=${atSeconds}`;

// ─── The scenes ─────────────────────────────────────────────────────────────

const SMALL = { size: [960, 720], scale: 1120 / 960 } as const;
const chip = (page: Page, name: string) => () => page.getByRole('button', { name, exact: true }).last().click();
const tap = (page: Page, text: string) => () => page.getByText(text, { exact: true }).first().click();

type Shoot = (open: (scene: Scene) => Promise<Page>, dir: string) => Promise<void>;
const PANEL = { backgroundColor: '#ffffff', backgroundOpacity: 0.97 };
const CLEAR = { backgroundColor: 'transparent' };

const SCENES: Record<ClipName | keyof typeof STILLS, Shoot> = {
  /** Everyone's day in one tangle, then a column each. */
  split: async (open, dir) => {
    const page = await open({ url: '/calendar', as: 'Alex', size: [1440, 900], scale: 1600 / 1440, storage: { 'prism-calendar-view-type': 'day' } });
    await page.getByRole('button', { name: /^Merge/ }).click();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(800);
    await freeze(page);
    await film(page, dir, 4.2, [[1100, () => page.getByRole('button', { name: /^Split/ }).click()]]);
    // Nobody may see this picture before it is published, so look for a missing column here.
    for (const [who, title, day] of WEEK) {
      if (day === 0 && !(await page.getByText(title).first().isVisible())) throw new Error(`${who}'s "${title}" is missing after Split`);
    }
    await write('split', [...moving(dir), ...still(frame(dir, 0), 0.5)], frame(dir, 110), loop(3.8, 0.4));
  },

  /** Emma's chore, then what it did for her points. */
  chores: async (open, dir) => {
    const page = await open({ url: '/chores?perf=full', as: 'Emma', ...SMALL });
    await page.waitForTimeout(500);
    await freeze(page);
    await film(page, dir, 3.2, [[700, tap(page, 'Empty dishwasher')]]);
    const goals = await open({ url: '/goals?perf=full', as: 'Emma', ...SMALL });
    await goals.screenshot({ path: `${dir}-after.png` });
    await write('chores', [...moving(dir), ...still(`${dir}-after.png`, 3)], frame(dir, 0), slideTo(2.7));
  },

  /** A recipe's ingredients go to the grocery list. */
  recipe: async (open, dir) => {
    const page = await open({ url: '/recipes', as: 'Alex', ...SMALL });
    await freeze(page);
    await film(page, dir, 5.2, [
      [500, tap(page, 'Classic Spaghetti and Meatballs')],
      [1900, () => page.getByRole('button', { name: /Add to Shopping List/ }).click()],
      [2900, () => page.getByText('Grocery', { exact: true }).last().click()],
    ]);
    const list = await open({ url: '/shopping', as: 'Alex', ...SMALL });
    await list.getByRole('button', { name: /Grocery/ }).first().click();
    await list.getByText('1 lb spaghetti').first().scrollIntoViewIfNeeded();
    await list.waitForTimeout(500);
    await list.screenshot({ path: `${dir}-after.png` });
    await write('recipe', [...moving(dir), ...still(`${dir}-after.png`, 3)], frame(dir, 60), slideTo(4.7));
  },

  /** The whole family's week, down to Sophie's yellow. */
  sophie: async (open, dir) => {
    const page = await open({
      url: '/calendar', as: 'Sophie', size: [1200, 800], scale: 1260 / 1200,
      storage: { 'prism-calendar-view-type': 'week' },
    });
    await page.waitForTimeout(500);
    await freeze(page);
    await film(page, dir, 5, [[900, chip(page, 'Family')], [1300, chip(page, 'Alex')], [1700, chip(page, 'Jordan')], [2100, chip(page, 'Emma')]]);
    await write('sophie', moving(dir), frame(dir, 0));
  },

  /** The last thing on Jordan's list, and the parade. */
  cart: async (open, dir) => {
    const page = await open({ url: '/shopping?perf=full', as: 'Jordan', ...SMALL });
    await page.getByRole('button', { name: /Hardware/ }).first().click();
    await page.waitForTimeout(1200);
    await freeze(page);
    await film(page, dir, 5.6, [[600, tap(page, 'Furnace filter')], [1300, tap(page, 'Lightbulbs')], [2000, tap(page, 'Sink washers')]]);
    await write('cart', moving(dir), frame(dir, 110));
  },

  /** The idle screen's fireworks: one panel bursts and another takes its place. */
  stars: async (open, dir) => {
    const page = await open({
      url: '/?perf=full', size: [1920, 1080], scale: 1, dark: true,
      at: new Date(Date.parse(NOW) + 350 * 60_000).toISOString(),
      idlePhoto: 'lake-clouds',
      settings: { screenStartingDay: { day: 'sky', night: 'sky', switch: { by: 'sun', dawnOffset: -30, duskOffset: 30 }, nightLevel: 0 } },
      layout: { screensaverWidgets: [widget('calendar', 3, 3, 22, 20), widget('clock', 31, 3, 14, 7), widget('meals', 31, 12, 12, 10)] },
      storage: {
        'prism-screensaver-outlines': 'off', 'prism-screensaver-drift': 'off',
        'prism-calendar-view:screensaver': 'day',
        'prism-screensaver-motion': 'fireworks', 'prism-screensaver-motion-v2': '1',
        'prism-screensaver-motion-interval': '5', 'prism-screensaver-speed': '0.5',
        'prism-screensaver-min-widgets': '2', 'prism-screensaver-max-widgets': '2',
      },
    });
    await freeze(page);
    // The slow glow looks like a fault this close up.
    await page.addStyleTag({ content: '.prism-breath{animation:none!important}' });
    await page.evaluate(() => {
      // Which panels go is chance. Zero for the first draws of each moment picks
      // the same ones every time; the sparks, drawn later, stay random.
      const random = Math.random;
      let drawn = 0;
      let last = 0;
      Math.random = () => {
        const now = Date.now();
        if (now !== last) { last = now; drawn = 0; }
        return ++drawn > 60 ? random() : 0;
      };
      window.dispatchEvent(new Event('prism:screensaver'));
    });
    await settle(page, 8000);
    for (let ms = 0; ms < 8700; ms += 50) await advance(page, 50);
    await film(page, dir, 6.2);
    await write('stars', [...moving(dir), ...still(frame(dir, 0), 1.6)], frame(dir, 18), loop(5.5, 0.7));
  },

  winter: (open, dir) => season('winter', open, dir),
  spring: (open, dir) => season('spring', open, dir),
  summer: (open, dir) => season('summer', open, dir),
  autumn: (open, dir) => season('autumn', open, dir),

  /** The kitchen wall. */
  wall: async (open, dir) => {
    const page = await open({
      url: '/', size: [1920, 1080], scale: 2, photo: 'lake-clouds',
      storage: { 'prism-calendar-view': 'day' },
      settings: { wallpaperScenery: true },
      layout: {
        idleBackground: { source: 'dashboard' },
        widgets: [
          widget('clock', 0, 0, 16, 6, CLEAR), widget('weather', 34, 0, 14, 6, CLEAR),
          widget('calendar', 0, 6, 34, 21, PANEL), widget('meals', 34, 6, 14, 10, PANEL), widget('points', 34, 16, 14, 11, PANEL),
        ],
      },
    });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${dir}.png` });
    await picture(`${dir}.png`, path.join(OUT_DIR, 'wall.jpg'), STILLS.wall);
  },

  /** The same day in a pocket. */
  phone: async (open, dir) => {
    const page = await open({ url: '/calendar', as: 'Alex', size: [390, 844], scale: 2, phone: true });
    // From what is on now, down through tonight to tomorrow.
    await page.getByText('Pick Up Groceries').first().evaluate((e) => {
      let list: HTMLElement | null = e.parentElement;
      while (list && !(list.scrollHeight > list.clientHeight + 80 && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement;
      (list ?? document.scrollingElement!).scrollTop += e.getBoundingClientRect().top - 146;
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}.png` });
    await picture(`${dir}.png`, path.join(OUT_DIR, 'phone.jpg'), STILLS.phone);
  },
};

/** Run the idle screen's opening: jump the entrances to their end, leave the endless motion alone. */
async function settle(page: Page, ms: number) {
  for (let t = 0; t < ms; t += 100) {
    await advance(page, 100);
    if (t % 1000 === 0) await pause(120);
  }
}

async function season(name: keyof typeof SEASONS, open: Parameters<Shoot>[0], dir: string) {
  const { at, temp, condition, description } = SEASONS[name];
  const base = freezeWeather(PLACE, at) as { current: Json };
  const page = await open({
    url: '/?perf=full', size: [960, 540], scale: 2, dark: true, at,
    weather: { current: { ...base.current, temperature: temp, condition, description } },
    settings: { screenStartingDay: { day: 'seasons', night: 'seasons', switch: { by: 'sun', dawnOffset: -30, duskOffset: 30 }, nightLevel: 0 } },
    layout: { screensaverWidgets: [widget('clock', 2, 17, 22, 8)] },
    storage: { 'prism-screensaver-outlines': 'off', 'prism-screensaver-motion': 'off', 'prism-screensaver-motion-v2': '1', 'prism-screensaver-drift': 'off' },
  });
  await freeze(page);
  await page.evaluate(() => window.dispatchEvent(new Event('prism:screensaver')));
  await settle(page, 6000);
  await film(page, dir, 6.4, [], { x: 152, y: 0, width: 240, height: 540 });
  // Play from 0.8 s and fade into the first 0.8 s, so the snow never jumps.
  await write(name, moving(dir), frame(dir, 24),
    '[0]SIZE,split[a][b];[a]trim=start_frame=24:end_frame=190,setpts=PTS-STARTPTS[x];[b]trim=end_frame=24,setpts=PTS-STARTPTS[y];[x][y]xfade=transition=fade:duration=0.8:offset=4.73');
}

// ─── Running it ─────────────────────────────────────────────────────────────

/**
 * Side by side where it is safe: a lane runs in order. The wall comes before
 * the chore, and the cart before the recipe, because those change the seed.
 */
const LANES: ReadonlyArray<ReadonlyArray<keyof typeof SCENES>> = [
  ['wall', 'phone', 'chores', 'cart', 'recipe'],
  ['split', 'sophie', 'winter', 'spring', 'summer', 'autumn'],
  ['stars'],
];

async function main() {
  const only = process.argv.slice(2);
  const unknown = only.filter((name) => !(name in SCENES));
  if (unknown.length > 0) throw new Error(`No such clip: ${unknown.join(', ')}. There are ${Object.keys(SCENES).join(', ')}.`);

  await run('ffmpeg', ['-version']).catch(() => { throw new Error('ffmpeg is not installed'); });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-front-'));
  // A touch screen, set at launch: see DEVICES in screenshot-specs.ts.
  const browser = await chromium.launch({ args: ['--blink-settings=primaryPointerType=2,availablePointerTypes=2'] });
  const failed: string[] = [];
  try {
    const week = await sampleWeek(browser);
    await Promise.all(LANES.map(async (lane) => {
      for (const name of lane) {
        if (only.length > 0 && !only.includes(name)) continue;
        const pages: Page[] = [];
        const started = Date.now();
        try {
          await SCENES[name](async (scene) => {
            const page = await open(browser, week, scene);
            pages.push(page);
            return page;
          }, path.join(work, name));
          console.log(`  ✓ ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
        } catch (err) {
          failed.push(name);
          console.error(`  ✗ ${name}: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          for (const page of pages) await page.context().close().catch(() => {});
        }
      }
    }));
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
  if (failed.length > 0) throw new Error(`Not recorded: ${failed.join(', ')}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
