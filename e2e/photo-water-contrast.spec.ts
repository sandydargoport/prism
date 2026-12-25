import { test, expect } from './helpers/test';
import type { Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { getSeededParentId } from './helpers/auth';

/**
 * Photo look cards are lighter, clearer water (#1179). Over each bundled photo
 * a Glass card is drawn as a thin warm tint: thinner than the old rule gave
 * (solved to 4.8:1 with a floor of 0.18), and its text still reads at 4.5:1
 * over the brightest part of the photo under the page's dim.
 *
 * New file: no existing spec reads the water card's colour over a photo.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const SCENERY = path.join(__dirname, '..', 'public', 'scenery');
const PHOTOS = fs.readdirSync(SCENERY).filter((f) => f.endsWith('.webp'));
/** The dim over a household photo in the lighter mode (PHOTO_DIM.photos.light). */
const DIM = 0.6;

const channel = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]: number[]) => 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const grey = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255;
const over = (top: number[], under: number[], a: number) => top.map((c, i) => c * a + under[i]! * (1 - a));
const rgba = (s: string) => { const m = s.match(/[\d.]+/g)!.map(Number); return { rgb: m.slice(0, 3), a: m[3] ?? 1 }; };

/** The card's background over the photo's brightest tone under the dim. */
function ground(card: { rgb: number[]; a: number }, lMax: number) {
  const g = grey(lMax);
  return over(card.rgb, over([0, 0, 0], [g, g, g], DIM), card.a);
}

/** What the card was before #1179: the smallest alpha from 0.18 that reached 4.8:1. */
function oldAlpha(card: number[], ink: number[], lMax: number) {
  for (let a = 0.18; a <= 0.6 + 1e-9; a += 0.01) {
    if (ratio(lum(ink), lum(ground({ rgb: card, a }, lMax))) >= 4.8) return Math.round(a * 100) / 100;
  }
  return 0.6;
}

async function showPhoto(page: Page, file: string, widget = 'tasks') {
  await page.setViewportSize({ width: 1920, height: 1080 });
  expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' } })).ok()).toBe(true);
  await page.addInitScript(() => {
    localStorage.setItem('prism-wallpaper-enabled', 'true');
    localStorage.setItem('prism-wallpaper-interval', '60');
    localStorage.setItem('prism-new-look-offer-dismissed', '1');
  });
  await page.route('**/api/photos?*', (route) => route.fulfill({ json: { photos: [{ id: 'water-photo', filename: 'w.webp', originalFilename: 'w.webp', mimeType: 'image/webp', width: 1920, height: 1080, orientation: 'landscape', usage: 'wallpaper' }], total: 1 } }));
  await page.route('**/api/photos/water-photo/file', (route) => route.fulfill({ path: path.join(SCENERY, file), contentType: 'image/webp' }));
  const layout = await (await page.request.post('/api/layouts', { data: {
    name: `Water ${Date.now()}`,
    widgets: [{ i: widget, x: 12, y: 8, w: 20, h: 16, backgroundColor: 'glass' }],
  } })).json();
  await page.goto(`/d/${layout.slug}`);
  return () => page.request.delete(`/api/layouts/${layout.id}`);
}

test.describe('Photo look cards over each bundled photo (#1179)', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(90_000);

  // The card's inks turn light over a photo; the badge kept the light theme's
  // dark one on a badge that had gone dark.
  test('a shopping amount reads on its badge, in light mode', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('prism-theme', 'light'));
    await page.route('**/api/shopping-lists*', (route) => route.fulfill({ json: { lists: [{ id: 'l1', name: 'Groceries', items: [
      { id: 'i1', listId: 'l1', name: 'Bread', quantity: 2, unit: 'loaves', category: 'bakery', checked: false },
    ] }] } }));
    await page.route('**/api/shopping-items*', (route) => route.fulfill({ json: { items: [
      { id: 'i1', listId: 'l1', name: 'Bread', quantity: 2, unit: 'loaves', category: 'bakery', checked: false },
    ] } }));
    const cleanup = await showPhoto(page, PHOTOS[0]!, 'shopping');
    try {
      await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'photo', { timeout: 60_000 });
      const badge = page.locator('.widget-cell[data-widget="shopping"][data-fill="glass"]').getByText('2 loaves');
      await expect(badge).toBeVisible({ timeout: 60_000 });
      const look = await badge.evaluate((e) => {
        const cs = getComputedStyle(e);
        // The hover ink, read the same way through a throwaway element.
        const probe = document.createElement('span');
        probe.style.color = 'hsl(var(--accent-foreground))';
        probe.style.backgroundColor = 'hsl(var(--accent))';
        e.append(probe);
        const p = getComputedStyle(probe);
        const out = { ink: cs.color, bg: cs.backgroundColor, accentInk: p.color, accent: p.backgroundColor };
        probe.remove();
        return out;
      });
      const reads = (ink: string, bg: string) => ratio(lum(rgba(ink).rgb), lum(rgba(bg).rgb));
      expect(reads(look.ink, look.bg), 'the amount on its badge').toBeGreaterThanOrEqual(4.5);
      expect(reads(look.accentInk, look.accent), 'text on a highlighted row').toBeGreaterThanOrEqual(4.5);
    } finally { await cleanup(); }
  });

  for (const file of PHOTOS) {
    test(`a water card over ${file} is thinner than before and its text reads at 4.5:1`, async ({ page }) => {
      const cleanup = await showPhoto(page, file);
      try {
        await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'photo', { timeout: 60_000 });
        const cell = page.locator('.widget-cell[data-widget="tasks"][data-fill="glass"]');
        await expect(cell).toBeVisible({ timeout: 60_000 });
        // Wait for the photo's tone to be read, so the card holds its solved alpha.
        await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--ds-water-alpha')), { timeout: 30_000 }).not.toBe('');
        await page.waitForTimeout(500);

        // The brightest cell of the photo, drawn small as the page samples it.
        const lMax = await page.evaluate(async (src) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const w = 48, h = Math.max(1, Math.round((48 * img.naturalHeight) / img.naturalWidth));
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, w, h);
          const d = ctx.getImageData(0, 0, w, h).data;
          const ch = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
          let max = 0;
          for (let i = 0; i < d.length; i += 4) max = Math.max(max, 0.2126 * ch(d[i]!) + 0.7152 * ch(d[i + 1]!) + 0.0722 * ch(d[i + 2]!));
          return max;
        }, '/api/photos/water-photo/file');

        const look = await cell.evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, ink: getComputedStyle(e).color }));
        const card = rgba(look.bg);
        const ink = rgba(look.ink).rgb;

        expect(card.a, 'the card is see-through').toBeLessThan(1);
        expect(ratio(lum(ink), lum(ground(card, lMax))), 'text reads over the brightest part').toBeGreaterThanOrEqual(4.5);
        expect(card.a, 'lighter than the old water card').toBeLessThan(oldAlpha(card.rgb, ink, lMax));
      } finally { await cleanup(); }
    });
  }
});
