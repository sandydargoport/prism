/**
 *
 * Handles HTTP requests for calendar events.
 * Events can be synced from external sources (Google, Apple) or created locally.
 *
 * ENDPOINT: /api/events
 * - GET:  List events (with date range filtering)
 * - POST: Create a new event
 *
 * EVENT SOURCES:
 * Events can come from:
 * - Local creation (no external source)
 * - Google Calendar (synced via OAuth)
 * - Apple iCal (synced via CalDAV)
 * - Generic CalDAV
 *
 * For synced events, we store the externalEventId to track changes.
 *
 */

import { birthdayTitle, parseDisplayRules, type DisplayRules } from '@/lib/calendar/displayRules';
import { INVALID, badFilter, boolFilter, idFilter, intParam } from '@/lib/cache/listFilters';
import { floatingUtcToDateKey, todayKey } from '@/lib/utils/zonedDate';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireRole, getDisplayAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { events, calendarSources, users, calendarGroups, birthdays } from '@/lib/db/schema';
import { eq, and, or, gte, lte, asc, isNotNull, isNull } from 'drizzle-orm';
import { createEventSchema, validateRequest } from '@/lib/validations';
import { eventDescriptionToText } from '@/lib/utils/eventDescriptionText';
import { getCached } from '@/lib/cache/redis';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { createCalendarEvent, refreshAccessToken, toGoogleAllDayRange } from '@/lib/integrations/google-calendar';
import { decrypt, encrypt } from '@/lib/utils/crypto';
import { pushCalDAVEventCreate } from '@/lib/services/calendar-sync';
import { randomUUID } from 'crypto';
import { formatEventRow } from '@/lib/utils/formatters';
import { visibleEventsCondition } from '@/lib/services/hiddenEvents';
import { logActivity } from '@/lib/services/auditLog';
import { logError, oneLine } from '@/lib/utils/logError';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { normalizeAllDayRange } from '@/lib/utils/allDayRange';
import { MAX_CALENDAR_EVENTS } from '@/lib/utils/calendarRange';
import { expandSeries, isSeriesRow, occurrenceId } from '@/lib/utils/recurrence';

// Cache events for 5 minutes
const EVENTS_CACHE_TTL = 5 * 60;


import type { CalendarEventResponse as EventResponse } from '@/types/calendar';


/**
 * GET /api/events
 * Lists calendar events within a date range.
 *
 * QUERY PARAMETERS:
 * - startDate:  Start of date range (ISO string, required)
 * - endDate:    End of date range (ISO string, required)
 * - calendarId: Filter by specific calendar source ID
 * - allDay:     Filter by all-day events ("true" or "false")
 * - limit:      Maximum events to return (default: 100)
 * - offset:     Pagination offset
 *
 * EXAMPLE:
 * GET /api/events?startDate=2024-01-01&endDate=2024-01-31
 *
 * NOTE:
 * Always filter by date range to avoid returning huge datasets.
 * The calendar widget typically shows 3-7 days at a time.
 */
export async function GET(request: NextRequest) {
  const auth = await getDisplayAuth();
  if (!auth) {
    return NextResponse.json({ events: [], total: 0, dateRange: { start: '', end: '' }, limit: 100, offset: 0 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const startDateStr = searchParams.get('startDate');
    const endDateStr = searchParams.get('endDate');
    // Each filter is checked before it reaches the cache key (#1535).
    const calendarId = idFilter(searchParams.get('calendarId'));
    if (calendarId === INVALID) return badFilter('calendarId');
    const allDay = boolFilter(searchParams.get('allDay'));
    if (allDay === INVALID) return badFilter('allDay');
    const limit = intParam(searchParams.get('limit'), 100, 1, MAX_CALENDAR_EVENTS);
    const offset = intParam(searchParams.get('offset'), 0, 0, 100000);

    // Validate required date range
    if (!startDateStr || !endDateStr) {
      return NextResponse.json(
        { error: 'startDate and endDate are required' },
        { status: 400 }
      );
    }

    const startDate = new Date(startDateStr);
    const endDate = new Date(endDateStr);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return NextResponse.json(
        { error: 'Invalid date format. Use ISO 8601.' },
        { status: 400 }
      );
    }

    // Build filter conditions
    // Include events that:
    // 1. Start within the date range
    // 2. End within the date range
    // 3. Span the entire date range
    const dateRangeCondition = or(
      // Event starts within range
      and(gte(events.startTime, startDate), lte(events.startTime, endDate)),
      // Event ends within range
      and(gte(events.endTime, startDate), lte(events.endTime, endDate)),
      // Event spans the entire range
      and(lte(events.startTime, startDate), gte(events.endTime, endDate)),
      // A series row (#59) is stored once, at its first occurrence, so one
      // that began before the range is still in it.
      and(isNotNull(events.recurrenceRule), isNull(events.seriesKey), lte(events.startTime, endDate))
    );

    // A hidden event (#592) stays in the database so a sync cannot re-add it.
    const conditions = [dateRangeCondition, visibleEventsCondition()];

    if (calendarId) {
      conditions.push(eq(events.calendarSourceId, calendarId));
    }

    if (allDay !== null) {
      conditions.push(eq(events.allDay, allDay));
    }

    // Cache key includes query params for unique results per request
    const cacheKey = `events:${startDate.toISOString()}:${endDate.toISOString()}:${calendarId ?? 'all'}:${allDay ?? 'all'}:${limit}:${offset}`;

    const data = await getCached(cacheKey, async () => {
      // Fetch events with calendar source and user data
      // Only include events from:
      // 1. Enabled calendars
      // 2. Calendars assigned to a user OR marked as family calendars
      const results = await db
        .select({
          id: events.id,
          title: events.title,
          description: events.description,
          location: events.location,
          startTime: events.startTime,
          endTime: events.endTime,
          allDay: events.allDay,
          recurring: events.recurring,
          recurrenceRule: events.recurrenceRule,
          seriesKey: events.seriesKey,
          color: events.color,
          reminderMinutes: events.reminderMinutes,
          createdAt: events.createdAt,
          updatedAt: events.updatedAt,
          // Calendar source data
          calendarSourceId: calendarSources.id,
          calendarSourceName: calendarSources.dashboardCalendarName,
          calendarSourceColor: calendarSources.color,
          calendarSourceProvider: calendarSources.provider,
          calendarSourceEnabled: calendarSources.enabled,
          calendarSourceIsFamily: calendarSources.isFamily,
          calendarSourceUserId: calendarSources.userId,
          calendarSourceGroupId: calendarSources.groupId,
          calendarSourceDisplayRules: calendarSources.displayRules,
          // User data (for color)
          userName: users.name,
          userColor: users.color,
          // Group data (for color)
          groupColor: calendarGroups.color,
          groupName: calendarGroups.name,
        })
        .from(events)
        .leftJoin(calendarSources, eq(events.calendarSourceId, calendarSources.id))
        .leftJoin(users, eq(calendarSources.userId, users.id))
        .leftJoin(calendarGroups, eq(calendarSources.groupId, calendarGroups.id))
        .where(and(
          ...conditions,
          // Only enabled calendars
          or(
            eq(calendarSources.enabled, true),
            // Allow events without a calendar source (local events)
            isNull(events.calendarSourceId)
          ),
          // Include events from enabled calendars (assigned, family, grouped, or with color)
          or(
            isNotNull(calendarSources.userId),
            eq(calendarSources.isFamily, true),
            isNotNull(calendarSources.groupId),
            // Include enabled unassigned calendars (they use their source color)
            eq(calendarSources.enabled, true),
            // Allow events without a calendar source (local events)
            isNull(events.calendarSourceId)
          )
        ))
        .orderBy(asc(events.startTime))
        .limit(limit)
        .offset(offset);

      // If a fetch fills the row ceiling, events may be silently omitted — the
      // exact failure mode of #250. Surface it in logs rather than dropping
      // events quietly, so the cap can be raised or the fetch paginated.
      if (results.length >= limit) {
        console.warn(
          `[events] fetch hit the ${limit}-row ceiling for ${oneLine(startDateStr)}..${oneLine(endDateStr)}; some events may be omitted.`,
        );
      }

      // Format response
      // Color priority: event color > user color > calendar color > default
      // A series row becomes one event per occurrence in the range,
      // each under an id naming its start, so an edit or delete reaches the
      // series row (see recurrence.ts).
      const timeZone = await getHouseholdTimezone();
      // Per-calendar display rules (#877). Birthdays read the list only when a
      // calendar asks for it.
      const rulesBySource = new Map<string, DisplayRules>();
      for (const r of results) {
        const rules = r.calendarSourceId ? parseDisplayRules(r.calendarSourceDisplayRules) : null;
        if (rules) rulesBySource.set(r.calendarSourceId!, rules);
      }
      const needsBirthdays = [...rulesBySource.values()].some((r) => r.birthdays);
      const birthdayList = needsBirthdays
        ? await db.select({ name: birthdays.name, birthDate: birthdays.birthDate }).from(birthdays)
        : [];
      const expanded: EventResponse[] = results
        .flatMap((row) => {
          if (!isSeriesRow(row)) return [formatEventRow(row)];
          return expandSeries(row, startDate, endDate, timeZone).map(({ start, end }) => ({
            ...formatEventRow({ ...row, startTime: start, endTime: end, recurring: true }),
            id: occurrenceId(row.id, start),
          }));
        })
        .map((event) => {
          const rules = event.calendarSource ? rulesBySource.get(event.calendarSource.id) : undefined;
          if (!rules) return event;
          const start = new Date(event.startTime);
          const occursOn = event.allDay ? floatingUtcToDateKey(start) : todayKey(timeZone, start);
          return {
            ...event,
            ...(rules.busyOnly ? { title: 'Busy', description: null, location: null } : {}),
            ...(rules.birthdays && !rules.busyOnly ? { title: birthdayTitle(event.title, occursOn, birthdayList.map((b) => ({ name: b.name, birthDate: String(b.birthDate) }))) } : {}),
            ...(rules.hideAfter && event.calendarSource ? { calendarSource: { ...event.calendarSource, hideAfter: rules.hideAfter } } : {}),
          };
        })
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      if (expanded.length > limit) {
        console.warn(`[events] repeating events filled the ${limit}-event ceiling for ${oneLine(startDateStr)}..${oneLine(endDateStr)}; some events were omitted.`);
      }
      const formattedEvents = expanded.slice(0, limit);

      return {
        events: formattedEvents,
        total: formattedEvents.length,
        dateRange: {
          start: startDate.toISOString(),
          end: endDate.toISOString(),
        },
        limit,
        offset,
      };
    }, EVENTS_CACHE_TTL);

    // A Bearer token means the caller is not a browser: `scopes` is set only by
    // API-token auth. The one token consumer that exists hands this straight to
    // a language model, and there markup is an instruction channel rather than
    // an XSS risk, because a title attribute or an HTML comment is text a
    // person cannot see and a model still reads. Descriptions are stored
    // exactly as the invite sender wrote them (the sync path writes upstream
    // HTML to the row untouched), so this is the boundary that has to flatten
    // them. Done after the cache read so one cached payload serves both kinds
    // of caller.
    if (auth.scopes !== undefined) {
      return NextResponse.json({
        ...data,
        events: data.events.map((event) => ({
          ...event,
          description: event.description === null ? null : eventDescriptionToText(event.description),
        })),
      });
    }

    return NextResponse.json(data);
  } catch (error) {
    logError('Error fetching events:', error);
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500 }
    );
  }
}


/**
 * POST /api/events
 * Creates a new calendar event.
 *
 * REQUEST BODY:
 * {
 *   title: string (required)
 *   description?: string
 *   location?: string
 *   startTime: string (required, ISO 8601)
 *   endTime: string (required, ISO 8601)
 *   allDay?: boolean (default: false)
 *   calendarSourceId?: string (optional calendar to add to)
 *   recurring?: boolean
 *   recurrenceRule?: string (iCal RRULE format)
 *   color?: string (hex color, overrides calendar color)
 *   reminderMinutes?: number
 * }
 *
 * RECURRENCE RULES (iCal RRULE format):
 * - Daily: "FREQ=DAILY;COUNT=10"
 * - Weekly: "FREQ=WEEKLY;BYDAY=MO,WE,FR"
 * - Monthly: "FREQ=MONTHLY;BYMONTHDAY=15"
 * - Yearly: "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25"
 *
 * EXAMPLE:
 * POST /api/events
 * {
 *   "title": "Team Meeting",
 *   "startTime": "2024-01-31T09:00:00Z",
 *   "endTime": "2024-01-31T10:00:00Z",
 *   "location": "Conference Room A",
 *   "recurring": true,
 *   "recurrenceRule": "FREQ=WEEKLY;BYDAY=WE"
 * }
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  // PATCH and DELETE have always checked a role; POST never did, so a guest
  // account (canAddEvent: false) could put an event on the family display.
  const denied = requireRole(auth, 'canAddEvent');
  if (denied) return denied;

  const { rateLimitGuard } = await import('@/lib/cache/rateLimit');
  const limited = await rateLimitGuard(auth.userId, 'events', 30, 60);
  if (limited) return limited;

  try {
    const body = await request.json();

    // Validate request body with Zod schema
    const validation = validateRequest(createEventSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.issues },
        { status: 400 }
      );
    }

    const {
      title,
      description,
      location,
      startTime: startTimeStr,
      endTime: endTimeStr,
      allDay,
      calendarSourceId,
      recurring,
      recurrenceRule,
      color,
      reminderMinutes,
    } = validation.data;

    // Convert ISO strings to Date objects. An all-day range is stored in the
    // floating form (see allDayRange.ts), whatever shape the caller sent.
    let startTime = new Date(startTimeStr);
    let endTime = new Date(endTimeStr);
    if (allDay) {
      ({ start: startTime, end: endTime } =
        normalizeAllDayRange(startTime, endTime, await getHouseholdTimezone()));
    }

    // The rule the event repeats by, if any, without Google's `RRULE:` prefix.
    const rule = recurrenceRule?.trim().replace(/^RRULE:/i, '') || null;

    let externalEventId: string | null = null;
    let caldavHref: string | null = null;
    let caldavEtag: string | null = null;
    let pushWarning: string | null = null;
    let calendarSource = null;

    // Validate calendarSourceId if provided and push to external calendar
    if (calendarSourceId) {
      const [calendar] = await db
        .select()
        .from(calendarSources)
        .where(eq(calendarSources.id, calendarSourceId));

      if (!calendar) {
        return NextResponse.json(
          { error: 'Calendar source not found' },
          { status: 400 }
        );
      }

      calendarSource = calendar;

      // If it's a Google Calendar, push the event to Google
      if (calendar.provider === 'google' && calendar.accessToken) {
        try {
          let accessToken = decrypt(calendar.accessToken);

          // Check if token needs refresh
          if (calendar.tokenExpiresAt && calendar.tokenExpiresAt <= new Date()) {
            if (!calendar.refreshToken) {
              return NextResponse.json(
                { error: 'Google Calendar token expired. Please re-authenticate.' },
                { status: 401 }
              );
            }
            const refreshToken = decrypt(calendar.refreshToken);
            const newTokens = await refreshAccessToken(refreshToken);
            accessToken = newTokens.access_token;

            // Update stored tokens
            await db
              .update(calendarSources)
              .set({
                accessToken: encrypt(newTokens.access_token),
                refreshToken: newTokens.refresh_token ? encrypt(newTokens.refresh_token) : calendar.refreshToken,
                tokenExpiresAt: new Date(Date.now() + newTokens.expires_in * 1000),
                updatedAt: new Date(),
              })
              .where(eq(calendarSources.id, calendarSourceId));
          }

          const timeZone = await getHouseholdTimezone();
          const allDayRange = allDay ? toGoogleAllDayRange(startTime, endTime, timeZone) : null;

          // Create event on Google Calendar. A repeating one carries its
          // RRULE and the zone it repeats in, which Google requires for a
          // timed series (#59).
          const googleEvent = await createCalendarEvent(
            accessToken,
            calendar.sourceCalendarId,
            {
              summary: title.trim(),
              description: description?.trim() || undefined,
              location: location?.trim() || undefined,
              start: allDay
                ? allDayRange!.start
                : { dateTime: startTime.toISOString(), ...(rule ? { timeZone } : {}) },
              end: allDay
                ? allDayRange!.end
                : { dateTime: endTime.toISOString(), ...(rule ? { timeZone } : {}) },
              ...(rule ? { recurrence: [`RRULE:${rule}`] } : {}),
            }
          );

          externalEventId = googleEvent.id;
        } catch (error) {
          logError('Failed to create event on Google Calendar:', error);
          // A scope failure is permanent — the token cannot write, and retrying
          // will fail identically. Saying "could not be synced" invites a retry
          // that cannot work, so name the cause and the fix instead.
          const msg = error instanceof Error ? error.message : '';
          pushWarning = /insufficient|forbidden|\b403\b/i.test(msg)
            ? 'Event saved locally. This Google connection is read-only, so it was not added to Google Calendar. ' +
              'Reconnect with the calendar.events scope to create events there.'
            : 'Event was saved locally but could not be synced to Google Calendar.';
        }
      }

      // A CalDAV calendar gets the event as a new object named by its UID.
      // The UID is stored as the external id and the href and ETag beside it,
      // so the next sync matches this row instead of adding a second copy,
      // and later edits and deletes can address it. A repeating one is
      // written in the household zone so its wall time holds (#59).
      if (calendar.provider === 'caldav') {
        const uid = randomUUID();
        const result = await pushCalDAVEventCreate(calendar.id, {
          uid,
          title: title.trim(),
          description: description?.trim() || null,
          location: location?.trim() || null,
          startTime,
          endTime,
          allDay,
          ...(rule ? { recurrence: { rule, timeZone: await getHouseholdTimezone() } } : {}),
        });
        if (result.ok) {
          externalEventId = uid;
          caldavHref = result.href;
          caldavEtag = result.etag;
        } else {
          logError('Failed to create event on CalDAV server:', result.message);
          pushWarning = result.reason === 'forbidden'
            ? 'Event saved in Prism only. This calendar is read-only, so it was not added there.'
            : 'Event was saved in Prism but could not be added to the calendar.';
        }
      }
    }

    // Insert the event into local database
    const [newEvent] = await db
      .insert(events)
      .values({
        title: title.trim(),
        description: description?.trim() || null,
        location: location?.trim() || null,
        startTime,
        endTime,
        allDay,
        calendarSourceId: calendarSourceId || null,
        externalEventId,
        caldavHref,
        caldavEtag,
        recurring: recurring || Boolean(rule),
        recurrenceRule: rule,
        color: color || null,
        reminderMinutes: reminderMinutes ?? null,
        // The author is the signed-in caller, never a body field (#1535).
        createdBy: auth.userId,
      })
      .returning();

    if (!newEvent) {
      return NextResponse.json(
        { error: 'Failed to create event' },
        { status: 500 }
      );
    }

    // Fetch with calendar source data
    const [eventWithSource] = await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        location: events.location,
        startTime: events.startTime,
        endTime: events.endTime,
        allDay: events.allDay,
        recurring: events.recurring,
        recurrenceRule: events.recurrenceRule,
        color: events.color,
        reminderMinutes: events.reminderMinutes,
        createdAt: events.createdAt,
        updatedAt: events.updatedAt,
        calendarSourceId: calendarSources.id,
        calendarSourceName: calendarSources.dashboardCalendarName,
        calendarSourceColor: calendarSources.color,
        calendarSourceProvider: calendarSources.provider,
      })
      .from(events)
      .leftJoin(calendarSources, eq(events.calendarSourceId, calendarSources.id))
      .where(eq(events.id, newEvent.id));

    if (!eventWithSource) {
      return NextResponse.json(
        { error: 'Event created but could not be retrieved' },
        { status: 500 }
      );
    }

    const response: EventResponse = formatEventRow(eventWithSource);

    // Invalidate events cache
    await invalidateEntity('events');

    logActivity({
      userId: auth.userId,
      action: 'create',
      entityType: 'event',
      entityId: newEvent.id,
      summary: `Created event: ${newEvent.title}`,
    });

    return NextResponse.json(
      pushWarning ? { ...response, warning: pushWarning } : response,
      { status: 201 }
    );
  } catch (error) {
    logError('Error creating event:', error);
    return NextResponse.json(
      { error: 'Failed to create event' },
      { status: 500 }
    );
  }
}
