import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test';
import { dockSignButton } from './helpers/auth';
import { waitForQuiet } from './helpers/network';

/**
 * A browser that blocks cookies accepts a PIN and then asks for it again. The
 * sign-in page and both PIN prompts have to say why (#1641).
 */
const prompts: Array<{ name: string; open: (page: Page) => Promise<void> }> = [
  {
    name: 'the sign-in page',
    open: async (page) => {
      await page.goto('/login');
    },
  },
  {
    name: 'the quick PIN prompt',
    open: async (page) => {
      await page.goto('/');
      await waitForQuiet(page);
      await dockSignButton(page).click();
    },
  },
  {
    name: 'the Settings PIN prompt',
    open: async (page) => {
      await page.goto('/settings');
    },
  },
];

async function setCookiesBlocked(page: Page, disabled: boolean) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDocumentCookieDisabled', { disabled });
}

test.describe('Blocked cookies', () => {
  for (const prompt of prompts) {
    test(`${prompt.name} says so when cookies are blocked`, async ({ page }) => {
      await setCookiesBlocked(page, true);
      await prompt.open(page);

      const modal = page.getByTestId('pin-modal');
      await expect(modal.getByTestId('cookies-blocked')).toContainText(
        "This browser is blocking cookies, so Prism can't keep you signed in.",
      );
    });

    test(`${prompt.name} says nothing when cookies are allowed`, async ({ page }) => {
      await prompt.open(page);

      const modal = page.getByTestId('pin-modal');
      await expect(modal).toBeVisible();
      await expect(modal.getByTestId('cookies-blocked')).toHaveCount(0);
    });
  }
});
