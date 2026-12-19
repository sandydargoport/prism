/**
 * Chore categories (#841).
 *
 * Seven categories are built in. A household can add its own and pick the
 * emoji every category wears, built-in ones too. The `chore_categories`
 * table holds only what differs from the built-ins: a row whose key is a
 * built-in key overrides that category's emoji, and any other row is a
 * custom category. A chore stores the category key, so renaming a custom
 * category changes its label and leaves its chores where they are.
 */

export type ChoreCategory = {
  key: string;
  label: string;
  emoji: string;
  builtIn: boolean;
}

/** A stored row, as the API reads it from `chore_categories`. */
export type ChoreCategoryRow = {
  key: string;
  label: string;
  emoji: string;
  sortOrder?: number | null;
}

export const FALLBACK_CATEGORY = 'other';
const FALLBACK_EMOJI = '✨';

export const BUILT_IN_CHORE_CATEGORIES: readonly ChoreCategory[] = [
  { key: 'cleaning', label: 'Cleaning', emoji: '🧹', builtIn: true },
  { key: 'laundry', label: 'Laundry', emoji: '🧺', builtIn: true },
  { key: 'dishes', label: 'Dishes', emoji: '🍽️', builtIn: true },
  { key: 'yard', label: 'Yard', emoji: '🌿', builtIn: true },
  { key: 'pets', label: 'Pets', emoji: '🐾', builtIn: true },
  { key: 'trash', label: 'Trash', emoji: '🗑️', builtIn: true },
  { key: 'other', label: 'Other', emoji: FALLBACK_EMOJI, builtIn: true },
];

const BUILT_IN_KEYS = new Set(BUILT_IN_CHORE_CATEGORIES.map((c) => c.key));

export function isBuiltInChoreCategory(key: string): boolean {
  return BUILT_IN_KEYS.has(key);
}

/** The key a new category gets from its name: "Car Care" becomes "car-care". */
export function choreCategoryKey(label: string): string {
  const dashed = label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  // Trim the dashes at each end by index, not a regex, so a long run of
  // dashes costs one pass (CodeQL js/polynomial-redos).
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === '-') start++;
  while (end > start && dashed[end - 1] === '-') end--;
  return dashed.slice(start, end).slice(0, 50);
}

/**
 * The full list: built-ins in their fixed order with any emoji override,
 * then custom categories by sort order and name. "Other" stays last, since
 * it is where chores go when their category is deleted.
 */
export function mergeChoreCategories(rows: readonly ChoreCategoryRow[]): ChoreCategory[] {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const builtIns = BUILT_IN_CHORE_CATEGORIES.map((c) => {
    const o = byKey.get(c.key);
    return o?.emoji ? { ...c, emoji: o.emoji } : { ...c };
  });
  const custom = rows
    .filter((r) => !BUILT_IN_KEYS.has(r.key))
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.label.localeCompare(b.label))
    .map((r) => ({ key: r.key, label: r.label, emoji: r.emoji || FALLBACK_EMOJI, builtIn: false }));
  const other = builtIns.filter((c) => c.key === FALLBACK_CATEGORY);
  return [...builtIns.filter((c) => c.key !== FALLBACK_CATEGORY), ...custom, ...other];
}

/** The emoji a chore row shows for its category. */
export function choreCategoryEmoji(key: string, categories: readonly ChoreCategory[] = BUILT_IN_CHORE_CATEGORIES): string {
  return categories.find((c) => c.key === key)?.emoji
    ?? BUILT_IN_CHORE_CATEGORIES.find((c) => c.key === key)?.emoji
    ?? FALLBACK_EMOJI;
}

/** The name a chore row shows for its category. */
export function choreCategoryLabel(key: string, categories: readonly ChoreCategory[] = BUILT_IN_CHORE_CATEGORIES): string {
  return categories.find((c) => c.key === key)?.label ?? key;
}
