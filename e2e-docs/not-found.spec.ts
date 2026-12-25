import { test, expect } from '@playwright/test';

// GitHub Pages shows 404.html for an address the site doesn't have. It has no
// menu page of its own, so pages.spec.ts does not visit it.
for (const [name, width] of [['phone', 360], ['laptop', 1280], ['desktop', 1618]] as const) {
  test(`a wrong address says so and offers a way on, on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The page's links start with the published site's path; this server has it at the root.
    await page.route('**/prism/**', (r) => r.continue({ url: r.request().url().replace('/prism/', '/') }));
    await page.goto('/404.html');
    const m = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const main = document.querySelector('.md-main')!;
      return { title: box('.md-content h1'), text: box('.md-content h1 ~ p'), top: main.getBoundingClientRect().top, band: parseFloat(getComputedStyle(main, '::before').height) };
    });
    expect(m.title.top).toBeGreaterThanOrEqual(m.top);
    expect(m.title.bottom).toBeLessThanOrEqual(m.top + m.band);
    expect(Math.abs(m.title.left - m.text.left)).toBeLessThanOrEqual(1);
    const links = page.locator('.md-content li a');
    await expect(links).toHaveCount(4);
    for (const href of await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) {
      expect((await page.request.get(href.replace('/prism/', '/'))).ok()).toBe(true);
    }
  });
}
