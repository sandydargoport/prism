/**
 * Fetch and parse an iCal feed (#809). The fetch goes through safeFetch, so
 * every redirect hop is re-checked and each host's resolved addresses must be
 * public; node-ical's own fromURL followed redirects unchecked.
 *
 * A feed comes from outside, so it has limits (#1525): a time limit for the
 * whole fetch, a size limit on the body, and a cap on the number of events.
 * Each limit ends in an error that the calendar sync shows as the sync error.
 */
import { async as icalAsync, type CalendarResponse } from 'node-ical';
import { safeFetch } from '@/lib/utils/safeFetch';
import { readTextCapped } from '@/lib/utils/readCapped';

export const ICAL_LIMITS = {
  timeoutMs: 30_000,
  maxBytes: 10 * 1024 * 1024,
  maxEvents: 20_000,
};

export async function fetchIcal(url: string, limits = ICAL_LIMITS): Promise<CalendarResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limits.timeoutMs);
  let text: string;
  try {
    const res = await safeFetch(url, {
      headers: { Accept: 'text/calendar, text/plain, */*' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await readTextCapped(res, limits.maxBytes);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`The feed did not finish within ${Math.round(limits.timeoutMs / 1000)} seconds`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  // Count before parsing, so a feed past the cap is never expanded in full.
  let events = 0;
  for (let i = text.indexOf('BEGIN:VEVENT'); i !== -1; i = text.indexOf('BEGIN:VEVENT', i + 12)) {
    if (++events > limits.maxEvents) {
      throw new Error(`The feed has more than ${limits.maxEvents.toLocaleString('en-US')} events`);
    }
  }

  return icalAsync.parseICS(text);
}
