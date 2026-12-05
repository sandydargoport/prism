/**
 * Where a dashboard list opens when it is too long for its widget (#1369,
 * #1370): at the next item, with the items that are over above it.
 *
 * Entries come in the order the list draws them, each tagged with the group
 * (day) it sits in. The list opens on the first group (day) holding anything
 * that is not over, all-day events included, so a day of only all-day events
 * is never skipped (#1453). Within that day, the next item is the first entry
 * that is not over and is allowed to be the start. It opens at:
 *
 * - the group (the day heading), when nothing over sits before that item in
 *   the group, or when the day has no such item (only all-day events left);
 * - the item itself, when items that are over sit between the heading and it.
 *
 * When everything is over the list opens at its end, so the most recent items
 * show; an empty list has nowhere to go.
 */
export type StartEntry = {
  /** The item's anchor key. */
  key: string;
  /** The group's anchor key (its day). */
  group: string;
  /** The item is over (greyed above the start). */
  over: boolean;
  /** Whether the item may be the start. Defaults to true; all-day events, for
   *  example, are the day's backdrop and never the next thing. */
  candidate?: boolean;
};

/** The anchor that means "the end of the list". */
export const START_AT_END = '__end__';

export function startAnchor(entries: StartEntry[]): string | null {
  if (entries.length === 0) return null;
  const first = entries.findIndex((e) => !e.over);
  if (first === -1) return START_AT_END;
  const group = entries[first]!.group;
  let overBefore = entries.slice(0, first).some((e) => e.group === group && e.over);
  for (let i = first; i < entries.length && entries[i]!.group === group; i++) {
    const e = entries[i]!;
    if (!e.over && e.candidate !== false) return overBefore ? e.key : group;
    if (e.over) overBefore = true;
  }
  return group;
}
