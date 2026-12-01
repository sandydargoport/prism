import { Page, expect } from '@playwright/test';
import { waitForQuiet } from './network';
import { runTestDb } from './testDb';

export interface FamilyMember {
  id: string;
  name: string;
  role: string;
  /**
   * Present on the unauthenticated `/api/family` response. Used as a fallback
   * for `loginViaAPI` when the caller has no session yet — the public response
   * intentionally redacts real UUIDs (id is '') and exposes loginIndex instead.
   */
  loginIndex?: number;
}

/**
 * Signed out, /api/family hides member ids (id is ''), and these helpers are
 * called before a spec signs in. A spec that sends the id (createdBy,
 * completedBy) needs the real one: on the seeded test database, read it by
 * name. Without a test database the member is returned as it came.
 */
export function withSeededId(member: FamilyMember): FamilyMember {
  if (member.id || process.env.E2E_HAS_TEST_DB !== '1') return member;
  const name = member.name.replace(/'/g, "''");
  const id = runTestDb(`SELECT id FROM users WHERE name = '${name}' ORDER BY created_at LIMIT 1`, { tuplesOnly: true });
  return id ? { ...member, id } : member;
}

/**
 * Get all family members from the API.
 */
export async function getFamilyMembers(page: Page): Promise<FamilyMember[]> {
  const response = await page.request.get('/api/family');
  const data = await response.json();
  return Array.isArray(data) ? data : data.members;
}

/**
 * Find a family member by name.
 */
async function findMember(page: Page, name: string): Promise<FamilyMember> {
  const members = await getFamilyMembers(page);
  const member = members.find((m: FamilyMember) => m.name === name);
  if (!member) throw new Error(`Member "${name}" not found in: ${members.map(m => m.name).join(', ')}`);
  return member;
}

/**
 * Get the first parent member.
 */
export async function getFirstParent(page: Page): Promise<FamilyMember> {
  const members = await getFamilyMembers(page);
  const parent = members.find((m: FamilyMember) => m.role === 'parent');
  if (!parent) throw new Error('No parent found');
  return withSeededId(parent);
}

/**
 * Get the first child member.
 */
export async function getFirstChild(page: Page): Promise<FamilyMember> {
  const members = await getFamilyMembers(page);
  const child = members.find((m: FamilyMember) => m.role === 'child');
  if (!child) throw new Error('No child found');
  return withSeededId(child);
}

/** Default PIN — override via E2E_PIN environment variable. */
const DEFAULT_PIN = process.env.E2E_PIN || '1234';

/** Locator for the QuickPinModal overlay (rendered via portal). */
const MODAL_SELECTOR = '[data-testid="pin-modal"]';

/**
 * The dock's own sign button on a wide screen: "Sign in" while signed out,
 * the member's name while signed in (a phone has it in More instead).
 */
export function dockSignButton(page: Page) {
  return page.locator('nav[data-dock] > button[data-dock-sign]');
}

/**
 * Login via the UI: clicks the dock's "Sign in", selects member, enters PIN digit by digit.
 */
export async function loginViaUI(page: Page, name: string, pin = DEFAULT_PIN) {
  await page.goto('/');
  await waitForQuiet(page);

  await dockSignButton(page).click();

  // QuickPinModal opens (title is "Login" when triggered from nav)
  const modal = page.locator(MODAL_SELECTOR);
  await expect(modal).toBeVisible({ timeout: 5000 });

  // Select the member — scoped to the modal to avoid matching other buttons
  const memberBtn = modal.locator(`button:has-text("${name}")`);
  await memberBtn.click();

  // Type PIN digit by digit using keyboard
  for (const digit of pin) {
    await page.keyboard.press(digit);
    await page.waitForTimeout(150);
  }

  // Wait for modal to close and auth state to settle
  await page.waitForTimeout(1500);
}

/**
 * Build the credential payload both PIN endpoints accept.
 *
 * The public /api/family response redacts real UUIDs and returns loginIndex
 * instead — fall back to memberIndex when we don't have a real id.
 */
async function pinCredentials(page: Page, name: string, pin: string) {
  const member = await findMember(page, name);
  const data: Record<string, unknown> = { pin };
  if (member.id) data.userId = member.id;
  else if (typeof member.loginIndex === 'number') data.memberIndex = member.loginIndex;
  else throw new Error(`Member "${name}" has neither id nor loginIndex`);
  return { member, data };
}

/**
 * Login via API — fast, sets cookies directly without showing PIN pad.
 */
export async function loginViaAPI(page: Page, name: string, pin = DEFAULT_PIN) {
  const { member, data } = await pinCredentials(page, name, pin);

  const response = await page.request.post('/api/auth/login', { data });

  if (!response.ok()) {
    throw new Error(`Login failed for ${name}: ${response.status()}`);
  }

  return member;
}

/**
 * Clear the settings PIN gate via API.
 *
 * `/settings` is behind a SECOND gate on top of the session: SettingsPinGate
 * asks /api/auth/settings-verified and shows the "Parent PIN Required" prompt
 * unless the session has been verified within the last 10 minutes. A plain
 * `loginViaAPI` does not set that flag, so a test that only logs in lands on
 * the prompt rather than on settings.
 *
 * POST /api/auth/verify-pin sets it (and creates a session if there isn't one
 * yet), which makes this a superset of `loginViaAPI` for parents.
 */
export async function verifySettingsPinViaAPI(page: Page, name: string, pin = DEFAULT_PIN) {
  const { member, data } = await pinCredentials(page, name, pin);

  const response = await page.request.post('/api/auth/verify-pin', { data });

  if (!response.ok()) {
    throw new Error(`Settings PIN verification failed for ${name}: ${response.status()}`);
  }

  return member;
}

/**
 * Logout via API — clears session cookies.
 */
export async function logout(page: Page) {
  await page.request.post('/api/auth/logout');
}

/**
 * Query the seeded parent's id straight from the DB.
 *
 * `getFamilyMembers` reads /api/family, which redacts ids for unauthenticated
 * callers, so a spec that has no session yet cannot find a parent through the
 * API. Two execution paths, because dev and CI hold the database differently:
 *
 *   - CI: postgres is a service container and the runner has `psql`, so use
 *     DATABASE_URL.
 *   - Local: set DATABASE_URL, or E2E_DB_CONTAINER to the test container.
 *     There is no default container (#1360), see `testDb.ts`.
 *
 * Only call this behind `E2E_HAS_TEST_DB=1`. It assumes a seeded database.
 */
export function getSeededParentId(): string {
  const out = runTestDb("SELECT id FROM users WHERE role = 'parent' ORDER BY created_at LIMIT 1", { tuplesOnly: true });
  if (!out) throw new Error('No seeded parent in DB: did seeds run?');
  return out;
}
