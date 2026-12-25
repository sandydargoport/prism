/**
 * The demo seed (init/demo/seed.sql) writes the first dashboard the demo
 * instance shows. It is plain SQL, so nothing type-checks it against
 * the layout grid. It once carried a layout in the old four-column units,
 * which the load-time migration in useLayouts scales up to a tall 48x72 grid
 * that letterboxes and overflows a landscape screen.
 *
 * These checks pin it to DEFAULT_TEMPLATE, in current units, inside the
 * landscape canvas.
 */
import fs from 'fs';
import path from 'path';
import { NEW_INSTALL_HIDDEN_HOURS } from '@/lib/calendar/hiddenHours';
import { DEFAULT_TEMPLATE } from '@/lib/constants/layoutTemplates';

type Widget = { i: string; x: number; y: number; w: number; h: number };

function seedDefaultLayoutWidgets(): Widget[] {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'init', 'demo', 'seed.sql'), 'utf8');
  const match = sql.match(/\('Default Dashboard',[^']*'landscape',\s*'(\[[^']*\])'/);
  if (!match?.[1]) throw new Error("demo/seed.sql: 'Default Dashboard' insert not found in the expected shape");
  return JSON.parse(match[1]) as Widget[];
}

describe('demo seed default layout', () => {
  const widgets = seedDefaultLayoutWidgets();

  it('matches DEFAULT_TEMPLATE', () => {
    expect(widgets).toEqual(DEFAULT_TEMPLATE.widgets);
  });

  it('is in current 48-column units, so the legacy migration never rescales it', () => {
    // useLayouts treats a layout at most 12 columns wide as old units.
    expect(Math.max(...widgets.map((w) => w.x + w.w))).toBeGreaterThan(12);
  });

  it('fits the 48x27 landscape canvas', () => {
    expect(Math.max(...widgets.map((w) => w.x + w.w))).toBeLessThanOrEqual(48);
    expect(Math.max(...widgets.map((w) => w.y + w.h))).toBeLessThanOrEqual(27);
  });
});

describe('demo seed settings', () => {
  // Without these a PRISM_DEMO_SEED=true install opened the setup wizard
  // instead of the demo family (isSetupComplete in lib/setup.ts).
  it('marks setup as finished, as the wizard does', () => {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'init', 'demo', 'seed.sql'), 'utf8');
    expect(sql).toMatch(/\('setupComplete', jsonb_build_object\('completedAt', now\(\)\)\)/);
    expect(sql).toMatch(/\('displayUserId', to_jsonb\(alex_id::text\)\)/);
  });

  it('hides the empty hours, as setup does for a new install', () => {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'init', 'demo', 'seed.sql'), 'utf8');
    const value = sql.match(/\('calendarHiddenHours', '([^']+)'\)/)?.[1];
    expect(JSON.parse(value ?? 'null')).toEqual(NEW_INSTALL_HIDDEN_HOURS);
  });
});

// The demo opened on a nearly empty calendar: three events in all.
describe('demo seed calendar', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'init', 'demo', 'seed.sql'), 'utf8');
  it('has something on each of the three days before today and the week after', () => {
    const days = [...sql.matchAll(/, (-?\d), TIME '\d\d:\d\d', TIME '\d\d:\d\d', '#\w{6}', \w+_id\)/g)].map((m) => Number(m[1]));
    expect(new Set(days)).toEqual(new Set([-3, -2, -1, 0, 1, 2, 3, 4, 5, 6]));
  });
});
