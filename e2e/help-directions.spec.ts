/**
 * Every Help direction leads to a real control (#1423).
 *
 * Help writes the way to a control as the steps a person takes, such as
 * More > Edit layout > Screen > When idle, and marks each one with <Go>. This
 * reads every <Go> in the Help section files and follows it in the app: the first step
 * opens a place (Settings, More, Calendar), each later step must be on the
 * screen as a control, heading or label, and the steps before the last are
 * pressed. A step that is renamed, moved or removed fails here, naming the
 * direction and the step.
 */
import fs from 'fs';
import path from 'path';
import { test, expect, type Locator, type Page } from './helpers/test';
import { getFirstParent, verifySettingsPinViaAPI, type FamilyMember } from './helpers/auth';
import { openDock } from './helpers/dock';
import { waitForQuiet } from './helpers/network';

type Direction = { steps: string[]; text: string; phone: boolean };

const HELP_DIR = path.join(__dirname, '..', 'src', 'app', 'help', 'sections');

const decode = (s: string) => s
  // The only markup inside a <Go> is <strong>.
  .replace(/<\/?strong>/g, '')
  .replace(/&gt;/g, '>')
  .replace(/&apos;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

/** Every <Go> in Help, with the steps its sentence leaves out put back in front. */
export function readDirections(source: string): Direction[] {
  const out = new Map<string, Direction>();
  for (const m of source.matchAll(/<Go\b((?:"[^"]*"|[^>"])*)>([\s\S]*?)<\/Go>/g)) {
    const attrs = m[1] ?? '';
    if (/\boutside\b/.test(attrs)) continue;
    const from = attrs.match(/from="([^"]*)"/)?.[1];
    const text = decode(m[2] ?? '');
    const steps = [...(from ? from.split('>') : []), ...text.split('>')].map(s => s.trim()).filter(Boolean);
    const phone = /\bphone\b/.test(attrs);
    const key = `${phone}|${steps.join(' > ')}`;
    if (!out.has(key)) out.set(key, { steps, text: steps.join(' > '), phone });
  }
  return [...out.values()];
}

const directions = readDirections(
  fs.readdirSync(HELP_DIR).filter(f => f.endsWith('.tsx')).sort()
    .map(f => fs.readFileSync(path.join(HELP_DIR, f), 'utf8')).join('\n'),
);

/** Steps Help names by what they are rather than by their words. */
const ALIASES: Record<string, string> = {
  'the header menu': '[data-dashboard-jobs], button[aria-label="More options"]',
  'header menu': '[data-dashboard-jobs], button[aria-label="More options"]',
};

const PRESSABLE = ['tab', 'button', 'link', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'switch', 'checkbox', 'radio', 'option'] as const;

const PRESSABLE_XPATH = ['self::button', 'self::a[@href]', ...PRESSABLE.map(r => `@role="${r}"`)].join(' or ');

const escape =(s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function firstVisible(candidates: Locator[]): Promise<Locator | null> {
  for (const c of candidates) {
    const l = c.filter({ visible: true }).first();
    if (await l.count()) return l;
  }
  return null;
}

/** The control, heading or label a step names, and whether it is pressed to go on. */
async function findStep(page: Page, step: string): Promise<{ at: Locator; press: boolean } | null> {
  const alias = ALIASES[step.toLowerCase()];
  if (alias) {
    const at = await firstVisible([page.locator(alias)]);
    return at ? { at, press: true } : null;
  }
  for (const name of [new RegExp(`^\\s*${escape(step)}\\s*$`, 'i'), new RegExp(`^\\s*${escape(step)}\\b`, 'i')]) {
    const pressable = await firstVisible(PRESSABLE.map(role => page.getByRole(role, { name })));
    if (pressable) return { at: pressable, press: true };
    const seen = await firstVisible([page.getByRole('heading', { name }), page.getByText(name)]);
    if (seen) {
      // Words on a control whose accessible name says more ("View" on the
      // button named "View options") are that control.
      const control = seen.locator(`xpath=ancestor-or-self::*[${PRESSABLE_XPATH}][1]`);
      if (await control.count()) return { at: control, press: true };
      return { at: seen, press: false };
    }
  }
  return null;
}

async function open(page: Page, place: string): Promise<void> {
  switch (place) {
    case 'Settings':
      await page.goto('/settings');
      break;
    case 'Calendar':
      await page.goto('/calendar');
      break;
    case 'Chores':
      await page.goto('/chores');
      break;
    case 'More':
      await page.goto('/');
      await openDock(page);
      await page.locator('nav[data-dock] [data-dock-more]').click();
      await expect(page.locator('[data-dock-more-panel]')).toBeVisible();
      return;
    default:
      throw new Error(`Help starts a direction at "${place}", which this check cannot open`);
  }
  await waitForQuiet(page);
}

async function follow(page: Page, d: Direction): Promise<void> {
  const [first, ...rest] = d.steps;
  await open(page, first!);
  for (const [i, step] of rest.entries()) {
    let found: Awaited<ReturnType<typeof findStep>> = null;
    await expect
      .poll(async () => (found = await findStep(page, step)) !== null, {
        message: `"${d.text}": no "${step}" on the page after ${[first, ...rest.slice(0, i)].join(' > ')}`,
        timeout: 10_000,
      })
      .toBe(true);
    const last = i === rest.length - 1;
    if (!last && found!.press) await found!.at.click();
  }
}

let parent: FamilyMember;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  parent = await getFirstParent(page);
  await page.close();
});

test.beforeEach(async ({ page }) => {
  await verifySettingsPinViaAPI(page, parent.name);
});

test('Help has directions to follow', () => {
  expect(directions.length).toBeGreaterThan(40);
});

test.describe('on the wall', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  for (const d of directions.filter(x => !x.phone)) {
    test(d.text, async ({ page }) => follow(page, d));
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  for (const d of directions.filter(x => x.phone)) {
    test(d.text, async ({ page }) => follow(page, d));
  }
});
