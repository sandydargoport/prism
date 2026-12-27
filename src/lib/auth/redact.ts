/**
 * What callers who may not change settings see of a calendar (#809): the
 * flags the screens use, not the server details a parent configured.
 */

/** Sync status without the raw error text, which can carry server details. */
export function withoutErrorText(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== 'object') return null;
  const { lastError: _lastError, previousError: _previousError, ...flags } = v as Record<string, unknown>;
  return flags;
}

/** Of a calendar's provider config, only the flag the screens read. */
export function lifeEventsOnly(v: unknown): Record<string, unknown> | null {
  const cfg = v as { lifeEventsCalendar?: unknown } | null;
  return cfg && typeof cfg === 'object' && 'lifeEventsCalendar' in cfg ? { lifeEventsCalendar: cfg.lifeEventsCalendar } : null;
}

/** Where a photo was taken and what its file was called: for a signed-in member. */
const PHOTO_ORIGIN = ['latitude', 'longitude', 'placeName', 'placeLookedUp', 'originalFilename', 'externalId'] as const;

/** A photo as the signed-out screens get it: what is needed to show it. */
export function withoutPhotoOrigin<T extends object>(photo: T): Omit<T, (typeof PHOTO_ORIGIN)[number]> {
  const kept = Object.entries(photo).filter(([key]) => !(PHOTO_ORIGIN as readonly string[]).includes(key));
  return Object.fromEntries(kept) as Omit<T, (typeof PHOTO_ORIGIN)[number]>;
}
