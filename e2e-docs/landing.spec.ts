import { test, expect, type Page } from '@playwright/test';

// The docs site front page (overrides/home.html). Measures what a visitor
// sees: the headline and the install button without scrolling, each person's
// name on their own color, no sideways scroll, clips that play while they are
// on screen and stop on request, and links that lead somewhere.

const SHOTS = process.env.DOCS_SHOTS_DIR;
const PEOPLE = ['emma', 'alex', 'sophie', 'jordan', 'everyone'];

async function open(page: Page, width: number, height: number, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

for (const [label, width, height] of [['desktop', 1280, 800], ['tablet', 900, 1000], ['phone', 390, 844]] as const) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${label}, ${scheme}: headline and install button without scrolling, and no sideways scroll`, async ({ page }) => {
      await open(page, width, height, scheme);
      await expect(page.locator('.pl-title')).toBeInViewport();
      await expect(page.locator('.pl-hero .pl-btn')).toBeInViewport({ ratio: 1 });
      const demo = page.getByRole('link', { name: 'Try it in your browser' });
      await expect(demo).toBeInViewport({ ratio: 1 });
      // Nothing drawn in the hero sits on top of the link.
      expect(await demo.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      // The docs layout (sidebar + article) is not drawn on the front page.
      await expect(page.locator('.md-main')).toBeHidden();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/landing-${label}-${scheme}.png`, fullPage: true });
    });
  }
}

for (const [label, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]] as const) {
  test(`${label}: each name sits on its own color, which is the color of its section`, async ({ page }) => {
    await open(page, width, height);
    const rays = page.locator('.pl-rays a');
    expect(await rays.evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).hash))).toEqual(PEOPLE.map((p) => `#${p}`));
    for (const [i, id] of PEOPLE.entries()) {
      const found = await rays.nth(i).evaluate((el, wide) => {
        const own = getComputedStyle(el).backgroundColor;
        if (!wide) return own;
        // On a desktop the color is the ray drawn behind the end of the name.
        const text = el.querySelector('small')!.getBoundingClientRect();
        const ray = document.elementsFromPoint(text.right - 4, text.top + text.height / 2).find((e) => e.closest('.pl-fan--h') && e.tagName === 'polygon');
        return ray ? getComputedStyle(ray).fill : null;
      }, label === 'desktop');
      expect(found, id).toBe(await page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).backgroundColor));
    }
  });
}

test('a clip plays while it is on screen, and one button stops them', async ({ page }) => {
  await open(page, 1280, 800);
  const clip = page.locator('.pl-week video');
  const paused = () => clip.evaluate((v: HTMLVideoElement) => v.paused);
  expect(await paused()).toBe(true);
  await clip.scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);
  await page.getByRole('button', { name: 'Pause clips' }).click();
  await expect.poll(paused).toBe(true);
  await page.getByRole('button', { name: 'Play clips' }).click();
  await expect.poll(paused).toBe(false);
});

test('clips still play after coming back from another page', async ({ page }) => {
  await open(page, 1280, 800);
  await page.locator('.md-tabs__link', { hasText: 'Screenshots' }).click();
  await expect(page.locator('.pl')).toHaveCount(0);
  await page.locator('.md-tabs__link', { hasText: 'Home' }).click();
  const clip = page.locator('.pl-week video');
  await clip.scrollIntoViewIfNeeded();
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
});

test('nothing moves by itself for someone who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 1280, 800);
  await page.locator('.pl-week video').scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Play clips' })).toBeVisible();
  expect(await page.locator('.pl video').evaluateAll((vs) => vs.every((v) => (v as HTMLVideoElement).paused))).toBe(true);
});

test('every picture and clip exists, and every link on the site opens', async ({ page, request }) => {
  await open(page, 1280, 800);
  const urls = await page.locator('.pl').evaluate((el) => [
    ...[...el.querySelectorAll('img, video')].map((e) => (e as HTMLImageElement).src),
    ...[...el.querySelectorAll('video')].map((e) => e.poster),
    ...[...el.querySelectorAll('a')].map((e) => e.href.split('#')[0]!),
  ]);
  for (const url of new Set(urls.filter((u) => new URL(u).origin === new URL(page.url()).origin))) {
    expect((await request.head(url)).status(), url).toBe(200);
  }
});

test('top nav has no insider tabs', async ({ page }) => {
  await open(page, 1280, 800);
  const tabs = page.locator('.md-tabs__link');
  await expect(tabs.first()).toBeVisible();
  const names = (await tabs.allInnerTexts()).map((n) => n.trim());
  expect(names).not.toContain('Credits');
  expect(names).not.toContain('Repo Traffic');
});
