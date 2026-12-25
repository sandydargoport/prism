import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

/**
 * Every page in the menu carries the front page's look (docs/stylesheets/extra.css):
 * its title on a band in the section's color, with the text below it.
 */
const nav = readFileSync('mkdocs.yml', 'utf8').split('\nnav:')[1]!.split('\n#')[0]!;
const pages = [...nav.matchAll(/: (\S+)\.md$/gm)].map(([, path]) => `/${path}/`).filter((path) => path !== '/index/');

for (const [name, width] of [['phone', 360], ['tablet', 800], ['laptop', 1440]] as const) {
  test(`every title fits its band on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const wrong: string[] = [];
    for (const path of pages) {
      await page.goto(path);
      const [title, top, band, text, sideways] = await page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const main = document.querySelector('.md-main')!;
        return [box('.md-content h1'), box('.md-main').top, parseFloat(getComputedStyle(main, '::before').height), box('.md-content h1 ~ :not(a)').top,
          document.documentElement.scrollWidth - document.documentElement.clientWidth];
      });
      if (title.top < top || title.bottom > top + band || title.bottom > text || sideways > 0) wrong.push(`${path} ${JSON.stringify({ title, top, band, text, sideways })}`);
    }
    expect(pages.length).toBeGreaterThan(20);
    expect(wrong).toEqual([]);
  });
}

test('each section of the menu has a color of its own, and the page asks no other site for a typeface', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (/font/.test(r.resourceType() + r.url()) && !r.url().startsWith('http://127.0.0.1')) outside.push(r.url()); });
  const colors: string[] = [];
  for (const path of ['/screenshots/', '/getting-started/install/', '/HELP/', '/integrations/', '/CHANGELOG/']) {
    await page.goto(path);
    colors.push(await page.evaluate(() => getComputedStyle(document.querySelector('.md-main')!, '::before').backgroundColor));
  }
  expect(new Set(colors).size).toBe(5);
  expect(outside).toEqual([]);
});

test('every page counts its visit once, sets no cookie, and says so', async ({ page, context }) => {
  for (const path of ['/', '/getting-started/install/', '/features/CHORES/']) {
    await page.goto(path);
    await expect(page.locator('script[data-cf-beacon*="token"]')).toHaveCount(1);
    await expect(page.locator('.md-footer')).toContainText('This site counts visits, without cookies.');
  }
  expect(await context.cookies()).toEqual([]);
});

test('scrolling leaves no menu line behind, and pointing at a title adds nothing to it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/integrations/');
  const tab = page.locator('.md-tabs__item--active');
  const title = page.locator('.md-content h1');
  await expect(tab).not.toHaveCSS('box-shadow', 'none');
  await title.hover();
  await expect(title.locator('.headerlink')).toBeHidden();
  await page.mouse.wheel(0, 40);
  await expect(page.locator('.md-tabs')).toHaveAttribute('hidden', '');
  await expect(tab).toHaveCSS('box-shadow', 'none');
});
