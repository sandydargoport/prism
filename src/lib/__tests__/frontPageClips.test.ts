/**
 * The docs site's front page (overrides/home.html) and the script that records
 * its clips (scripts/capture-front-page.ts) have to name the same files, at the
 * same sizes, and the sample day has to be the one the page describes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CLIPS, COLORS, STILLS, WEEK, weekEvents, type Who } from '../../../scripts/front-page-specs';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '../../..', p), 'utf8');
const page = read('overrides/home.html');

describe('the front page and its recorder', () => {
  it('records every clip the page plays, at the size the page reserves', () => {
    const played = [...page.matchAll(/<video src="\{\{ img \}\}(\w+)\.mp4" poster="\{\{ img \}\}(\w+)\.jpg" width="(\d+)" height="(\d+)"/g)]
      .map(([, clip, poster, w, h]) => [clip, poster, Number(w), Number(h)]);
    expect(played.sort()).toEqual(Object.entries(CLIPS).map(([name, [w, h]]) => [name, name, w, h]).sort());
  });

  it('takes every picture the page shows, at the size the page reserves', () => {
    const shown = [...page.matchAll(/<img src="\{\{ img \}\}(\w+)\.jpg" width="(\d+)" height="(\d+)"/g)]
      .map(([, name, w, h]) => [name, Number(w), Number(h)]);
    expect(shown.sort()).toEqual(Object.entries(STILLS).map(([name, [w, h]]) => [name, w, h]).sort());
  });

  it('runs in the screenshot workflow after the screenshots, and its files go in the pull request', () => {
    const workflow = read('.github/workflows/refresh-screenshots.yml');
    const stills = workflow.indexOf('npm run screenshots:capture');
    expect(stills).toBeGreaterThan(0);
    expect(workflow.indexOf('npm run screenshots:front')).toBeGreaterThan(stills);
    expect(workflow).toMatch(/add-paths: \|\n\s+docs\/demos\/\*\.png\n\s+docs\/demos\/front\/\*\n/);
    expect(workflow).toMatch(/apt-get install .*\bffmpeg\b/);
  });

  it('refuses to run against anything but a declared test database', () => {
    const script = read('scripts/capture-front-page.ts');
    const gate = script.indexOf("process.env.E2E_HAS_TEST_DB !== '1'");
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(script.indexOf('const BASE_URL'));
  });
});

describe('the sample week', () => {
  const calendars = Object.fromEntries(Object.keys(COLORS).map((who) => [who, { id: who, name: who }])) as Record<Who, { id: string; name: string }>;
  const today = new Date('2026-06-17T05:00:00Z'); // midnight in Chicago
  const events = weekEvents(today, calendars);
  const start = (title: string) => events.find((e) => e.title === title && e.startTime >= today.toISOString())?.startTime;

  it('has the plans the page mentions, at the times it gives', () => {
    expect(page).toMatch(/Emma<small>Soccer at 4:00/);
    expect(start('Soccer Practice')).toBe('2026-06-17T21:00:00.000Z');
    expect(page).toMatch(/Sophie<small>Ballet at 5:30/);
    expect(start('Ballet Rehearsal')).toBe('2026-06-17T22:30:00.000Z');
    expect(page).toMatch(/Everyone<small>Movie night at 7:00/);
    expect(start('Family Movie Night')).toBe('2026-06-18T00:00:00.000Z');
  });

  it('gives everyone a plan today, and nobody two at once', () => {
    for (const who of Object.keys(COLORS)) {
      const today = WEEK.filter(([w, , day]) => w === who && day === 0).sort((a, b) => a[3] - b[3]);
      expect(today.length).toBeGreaterThan(0);
      today.slice(1).forEach((plan, i) => expect(plan[3]).toBeGreaterThanOrEqual(today[i]![4]));
    }
  });

  it('gives each person a color nobody else has', () => {
    expect(new Set(Object.values(COLORS)).size).toBe(Object.keys(COLORS).length);
    for (const e of events) expect(e.color).toBe(COLORS[e.calendarSource.id as Who]);
  });
});
