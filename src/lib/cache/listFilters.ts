import { NextResponse } from 'next/server';
import { isSafePathId } from '@/lib/utils/safePathId';

/**
 * Read list-route filters into checked values (#1535). A list route builds its
 * cache key from these only, never from the raw query string, so a caller
 * cannot fill the cache with keys of its own making.
 *
 * Each reader returns null when the filter is absent, the checked value when
 * it is valid, and INVALID when it was sent but is not valid; the route
 * answers that with badFilter().
 */
export const INVALID = Symbol('invalid filter');
export type Filter<T> = T | null | typeof INVALID;

/** A member, calendar or other row id: a UUID. */
export function idFilter(raw: string | null): Filter<string> {
  if (raw === null || raw === '') return null;
  return isSafePathId(raw) ? raw.toLowerCase() : INVALID;
}

/** "true" or "false". */
export function boolFilter(raw: string | null): Filter<boolean> {
  if (raw === null || raw === '') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return INVALID;
}

/** One of a fixed set of words. */
export function oneOfFilter<T extends string>(raw: string | null, allowed: readonly T[]): Filter<T> {
  if (raw === null || raw === '') return null;
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : INVALID;
}

/** A calendar date, YYYY-MM-DD, that exists. */
export function dateFilter(raw: string | null): Filter<string> {
  if (raw === null || raw === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return INVALID;
  const d = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : INVALID;
}

/** A whole number from `min` to `max`; the fallback when absent or not a number. */
export function intParam(raw: string | null, fallback: number, min: number, max: number): number {
  const n = raw === null ? NaN : parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function badFilter(name: string): NextResponse {
  return NextResponse.json({ error: `Invalid ${name} filter` }, { status: 400 });
}
