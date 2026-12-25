import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  decimal,
  doublePrecision,
  real,
  jsonb,
  date,
  index,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import type { IdleBackground } from '../idleBackground';
import type { ScreenSwitch } from '../screenSwitches';


export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 100 }).notNull(),

  role: varchar('role', { length: 20 }).notNull()
    .$type<'parent' | 'child' | 'guest'>(),

  // Color for calendar/task display (hex format: "#3B82F6")
  color: varchar('color', { length: 7 }).notNull(),

  // Nullable because guests don't have PINs
  pin: varchar('pin', { length: 255 }),

  // Per-member PIN length (4/5/6) — each member's PIN pad requires exactly
  // this many digits. Defaults to 4; new installs' family-wide "PIN length"
  // setting seeds this value when a member is created.
  pinLength: integer('pin_length').default(4).notNull(),
  /** 'digits' (a PIN) or 'passcode' (lowercase letters and numbers), #1197. */
  pinKind: varchar('pin_kind', { length: 16 }).default('digits').notNull(),

  email: varchar('email', { length: 255 }),

  avatarUrl: text('avatar_url'),

  // Flexible schema for future additions
  preferences: jsonb('preferences').default({}).notNull(),

  // Display order in the PIN login pad and profile lists (lower = first)
  sortOrder: integer('sort_order').default(0).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  emailIdx: index('users_email_idx').on(table.email),
}));


export const calendarGroups = pgTable('calendar_groups', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),

  color: varchar('color', { length: 7 }).notNull().default('#3B82F6'),

  // Type: 'user' (auto-created for a user) or 'custom' (manually created)
  type: varchar('type', { length: 20 }).notNull().default('custom'),

  // If type='user', link to the user
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),

  sortOrder: integer('sort_order').default(0).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  typeIdx: index('calendar_groups_type_idx').on(table.type),
  // One group per person and one Family, however many requests create them at once.
  userUnique: uniqueIndex('calendar_groups_user_unique').on(table.userId).where(sql`type = 'user'`),
  familyUnique: uniqueIndex('calendar_groups_family_unique').on(table.type).where(sql`type = 'family'`),
}));


export const calendarSources = pgTable('calendar_sources', {
  id: uuid('id').defaultRandom().primaryKey(),

  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),

  // Calendar provider ("google", "apple", "microsoft", "caldav")
  provider: varchar('provider', { length: 50 }).notNull(),

  // ID of the calendar in the external system
  sourceCalendarId: varchar('source_calendar_id', { length: 255 }).notNull(),

  // Dashboard calendar name this maps to (e.g., "Alex's Calendar", "Family Calendar")
  dashboardCalendarName: varchar('dashboard_calendar_name', { length: 255 }).notNull(),

  displayName: varchar('display_name', { length: 255 }),

  // Override color (if different from user color)
  color: varchar('color', { length: 7 }),

  enabled: boolean('enabled').default(true).notNull(),

  // Whether this calendar appears in the "Add Event" modal for creating events
  // Subscription/read-only calendars should have this set to false
  showInEventModal: boolean('show_in_event_modal').default(true).notNull(),

  // Display rules (#877): busy only, hide after a time, birthdays as name and age.
  displayRules: jsonb('display_rules').$type<import('@/lib/calendar/displayRules').DisplayRules>(),

  // Whether this is a family-shared calendar (vs personal or unassigned)
  isFamily: boolean('is_family').default(false).notNull(),

  groupId: uuid('group_id').references(() => calendarGroups.id, { onDelete: 'set null' }),

  // OAuth tokens (encrypted in application layer)
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // OAuth account email this source is wired to (from the id_token "email"
  // claim at token exchange; null for non-OAuth sources like CalDAV/iCal).
  // Surfaced as "Connected as <email>" in the Integrations cards. See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  // iCal subscription URL (used when provider='ical'; null otherwise)
  icalUrl: text('ical_url'),

  lastSynced: timestamp('last_synced'),
  // syncErrors carries actual error state ({ needsReauth, lastError, timestamp })
  // for Google + similar OAuth flows. Historically also stored CalDAV
  // connection config (server URL, username, supportsEvents/Tasks,
  // taskListId, contactBirthdaysEnabled) which was semantically muddy.
  // Migrated to providerConfig in v1.8.4. See feat/caldav-followups.
  syncErrors: jsonb('sync_errors'),
  // Stable per-provider configuration: serverUrl + username for CalDAV,
  // supportsEvents/supportsTasks/taskListId/contactBirthdaysEnabled flags,
  // anything else that's "what this source is" rather than "what went
  // wrong recently". Read at sync time; never mutated by error handlers.
  providerConfig: jsonb('provider_config'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('calendar_sources_user_id_idx').on(table.userId),
  enabledIdx: index('calendar_sources_enabled_idx').on(table.enabled),
}));


export const events = pgTable('events', {
  id: uuid('id').defaultRandom().primaryKey(),

  calendarSourceId: uuid('calendar_source_id')
    .references(() => calendarSources.id, { onDelete: 'cascade' }),

  // ID from external system (for sync tracking)
  externalEventId: varchar('external_event_id', { length: 255 }),

  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  location: text('location'),

  startTime: timestamp('start_time').notNull(),
  endTime: timestamp('end_time').notNull(),
  allDay: boolean('all_day').default(false).notNull(),

  recurring: boolean('recurring').default(false).notNull(),
  recurrenceRule: text('recurrence_rule'), // iCal RRULE format

  // Who created this event (for locally-created events)
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),

  // Display color (inherits from calendar if not set)
  color: varchar('color', { length: 7 }),

  reminderMinutes: integer('reminder_minutes'),

  lastSynced: timestamp('last_synced'),

  // Set when sync finds this synced event gone from its source. Instead of
  // deleting silently, it's flagged pending so the user reviews the removal
  // (deletes-only review). Null = not pending.
  pendingDeletion: timestamp('pending_deletion'),

  // Set when a parent hides the event in Prism (#592). The event stays in its
  // source calendar and every read path leaves it out. The sync upserts name
  // the columns they overwrite, so a sync never unhides it. Null = shown.
  hiddenAt: timestamp('hidden_at'),

  // The recurring series this row is an occurrence of, as the source names it:
  // Google's recurringEventId, or the master VEVENT's UID for an iCal feed.
  // Null for a one-off event and for Prism-created rows. A hidden series
  // (hiddenEventSeries) matches on (calendarSourceId, seriesKey). CalDAV rows
  // stay null until edited occurrences carry their master's UID (#593).
  seriesKey: varchar('series_key', { length: 255 }),

  // CalDAV calendar-object href + ETag, captured at sync time. A CalDAV DELETE
  // targets the object by href (not UID), so we need it to propagate a local
  // delete upstream to the source server (single-event scope; recurring events
  // share one parent object and are excluded from write-back).
  caldavHref: varchar('caldav_href', { length: 1024 }),
  caldavEtag: varchar('caldav_etag', { length: 255 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  startTimeIdx: index('events_start_time_idx').on(table.startTime),
  endTimeIdx: index('events_end_time_idx').on(table.endTime),
  calendarSourceIdx: index('events_calendar_source_idx').on(table.calendarSourceId),
  // Unique constraint to prevent duplicate synced events
  sourceExternalUnique: uniqueIndex('events_source_external_unique')
    .on(table.calendarSourceId, table.externalEventId),
  sourceSeriesIdx: index('events_source_series_idx').on(table.calendarSourceId, table.seriesKey),
}));

/**
 * Recurring series hidden in Prism (#592). Every occurrence whose
 * (calendarSourceId, seriesKey) matches is left out of the read paths,
 * including occurrences that sync in later. The title is a copy for the
 * Settings list, which must name the series even when no occurrence is in the
 * sync window. Cascade-deletes with the source.
 */
export const hiddenEventSeries = pgTable('hidden_event_series', {
  id: uuid('id').defaultRandom().primaryKey(),
  calendarSourceId: uuid('calendar_source_id')
    .notNull()
    .references(() => calendarSources.id, { onDelete: 'cascade' }),
  seriesKey: varchar('series_key', { length: 255 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  hiddenSeriesSourceKeyUnique: uniqueIndex('hidden_event_series_source_key_unique')
    .on(table.calendarSourceId, table.seriesKey),
}));

/**
 * Tombstones for synced events the user deleted locally. A one-way pull sync
 * would otherwise re-add them from the source on the next run. The sync skips
 * any (calendarSourceId, externalEventId) listed here. Cascade-deletes with the
 * source. (Google deletes propagate upstream too; CalDAV/iCal rely on this.)
 */
export const dismissedEvents = pgTable('dismissed_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  calendarSourceId: uuid('calendar_source_id')
    .notNull()
    .references(() => calendarSources.id, { onDelete: 'cascade' }),
  externalEventId: varchar('external_event_id', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  dismissedSourceExternalUnique: uniqueIndex('dismissed_events_source_external_unique')
    .on(table.calendarSourceId, table.externalEventId),
}));


export const taskLists = pgTable('task_lists', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),

  color: varchar('color', { length: 7 }),

  // Sort order for display
  sortOrder: integer('sort_order').default(0).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const taskSources = pgTable('task_sources', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Which user connected this source
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),

  // Provider: "microsoft_todo", "todoist", "apple_reminders", etc.
  provider: varchar('provider', { length: 50 }).notNull(),

  // External list ID in the provider's system
  externalListId: varchar('external_list_id', { length: 255 }).notNull(),

  // External list name (for display/debugging)
  externalListName: varchar('external_list_name', { length: 255 }),

  // Which Prism task list this syncs to
  taskListId: uuid('task_list_id').references(() => taskLists.id, { onDelete: 'cascade' }).notNull(),

  // Sync enabled/disabled
  syncEnabled: boolean('sync_enabled').default(true).notNull(),

  // OAuth tokens (encrypted in application layer)
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // OAuth account email this source is wired to. See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  lastSyncAt: timestamp('last_sync_at'),
  lastSyncError: text('last_sync_error'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userProviderIdx: index('task_sources_user_provider_idx').on(table.userId, table.provider),
  taskListIdx: index('task_sources_task_list_idx').on(table.taskListId),
}));


export const tasks = pgTable('tasks', {
  id: uuid('id').defaultRandom().primaryKey(),

  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),

  // Which list this task belongs to (null = default/inbox)
  listId: uuid('list_id').references(() => taskLists.id, { onDelete: 'cascade' }),

  // The task this one is a subtask of (#1200): a Google Tasks subtask or a
  // To Do step. Deleting the parent deletes its subtasks, as Google does.
  parentId: uuid('parent_id').references((): AnyPgColumn => tasks.id, { onDelete: 'cascade' }),

  assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),

  // Due date and optional wall-clock time, like a chore's nextDue and
  // nextDueTime. A calendar date, not an instant (src/lib/utils/taskDue.ts).
  dueDate: date('due_date'),
  dueTime: varchar('due_time', { length: 5 }),

  priority: varchar('priority', { length: 20 })
    .$type<'high' | 'medium' | 'low'>(),

  category: varchar('category', { length: 100 }),

  completed: boolean('completed').default(false).notNull(),
  completedAt: timestamp('completed_at'),
  completedBy: uuid('completed_by').references(() => users.id, { onDelete: 'set null' }),

  // How it repeats (#1495): an RRULE, as a repeating event stores. Ticking it
  // makes the next task, which names this one in repeatOfId.
  recurrenceRule: text('recurrence_rule'),
  repeatOfId: uuid('repeat_of_id').references((): AnyPgColumn => tasks.id, { onDelete: 'set null' }),

  // External sync tracking
  taskSourceId: uuid('task_source_id').references(() => taskSources.id, { onDelete: 'set null' }),
  externalId: varchar('external_id', { length: 255 }),
  externalUpdatedAt: timestamp('external_updated_at'),
  lastSynced: timestamp('last_synced'),

  /**
   * Set when the remote dropped this task and the deletion is awaiting the
   * user's decision. The task stays visible meanwhile. Mirrors
   * events.pendingDeletion — see the pending-deletions review route.
   */
  pendingDeletion: timestamp('pending_deletion'),

  /**
   * The user chose to keep this task after the remote deleted it, so the
   * reconciler must ignore it in both directions.
   *
   * Detaching alone is not enough: the reconciler pushes any local task in a
   * synced list with no external id to the provider, which would recreate a
   * kept task on the remote it was just deleted from.
   */
  syncExempt: boolean('sync_exempt').default(false).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  listIdIdx: index('tasks_list_id_idx').on(table.listId),
  assignedToIdx: index('tasks_assigned_to_idx').on(table.assignedTo),
  dueDateIdx: index('tasks_due_date_idx').on(table.dueDate),
  repeatOfIdx: index('tasks_repeat_of_id_idx').on(table.repeatOfId),
  completedIdx: index('tasks_completed_idx').on(table.completed),
  taskSourceIdx: index('tasks_task_source_idx').on(table.taskSourceId),
  externalIdIdx: index('tasks_external_id_idx').on(table.externalId),
}));


/**
 * Pets (#996): a name, a kind and a colour. Not household members, which are
 * accounts with a role, PIN and sign-in; a chore or reminder can be for one.
 */
export const pets = pgTable('pets', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  kind: varchar('kind', { length: 20 }).default('other').notNull().$type<'cat' | 'dog' | 'other'>(),
  color: varchar('color', { length: 7 }).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type Pet = typeof pets.$inferSelect;

export const chores = pgTable('chores', {
  id: uuid('id').defaultRandom().primaryKey(),

  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),

  // A built-in key (cleaning, laundry, ...) or a chore_categories key (#841).
  category: varchar('category', { length: 50 }).notNull(),

  // Null = anyone can do it
  assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),

  frequency: varchar('frequency', { length: 20 }).notNull()
    .$type<'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'semi-annually' | 'annually' | 'custom'>(),

  // For custom frequencies: number of days between occurrences
  customIntervalDays: integer('custom_interval_days'),

  // Start day override: 0=Sunday, 1=Monday, ..., 6=Saturday
  // For weekly: which day of the week the chore resets
  // For monthly: 1-28 (day of month)
  // For annually: MM-DD string (e.g., "03-15" for March 15)
  startDay: varchar('start_day', { length: 10 }),

  lastCompleted: timestamp('last_completed'),
  nextDue: date('next_due'),
  // The day the waiting round was normally due, while it is postponed
  // (#1185). The round after it is counted from this day. Null otherwise.
  roundDue: date('round_due'),
  // Optional time-of-day for the chore (HH:mm). Null = "top of day" / floats.
  // Used by time-grid calendar views to place the chore at a specific hour.
  nextDueTime: varchar('next_due_time', { length: 5 }),
  // A daily chore done more than once a day (#1107): due today until ticked
  // this many times today.
  timesPerDay: integer('times_per_day').default(1).notNull(),
  // A reminder (#1109): a chore with a time, no points and no approval.
  kind: varchar('kind', { length: 20 }).default('chore').notNull().$type<'chore' | 'reminder'>(),
  // Who it is for, when that is a pet (#996). Removing the pet clears it.
  petId: uuid('pet_id').references(() => pets.id, { onDelete: 'set null' }),

  pointValue: integer('point_value').default(0).notNull(),

  requiresApproval: boolean('requires_approval').default(true).notNull(),

  enabled: boolean('enabled').default(true).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  nextDueIdx: index('chores_next_due_idx').on(table.nextDue),
  assignedToIdx: index('chores_assigned_to_idx').on(table.assignedTo),
}));


export const choreCompletions = pgTable('chore_completions', {
  id: uuid('id').defaultRandom().primaryKey(),

  choreId: uuid('chore_id')
    .references(() => chores.id, { onDelete: 'cascade' })
    .notNull(),

  completedBy: uuid('completed_by')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  completedAt: timestamp('completed_at').defaultNow().notNull(),

  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at'),

  // Points awarded (might differ from chore default)
  pointsAwarded: integer('points_awarded'),

  photoUrl: text('photo_url'),

  notes: text('notes'),
}, (table) => ({
  choreIdIdx: index('chore_completions_chore_id_idx').on(table.choreId),
  completedAtIdx: index('chore_completions_completed_at_idx').on(table.completedAt),
  approvedByIdx: index('chore_completions_approved_by_idx').on(table.approvedBy),
  choreApprovedByIdx: index('chore_completions_chore_approved_by_idx').on(table.choreId, table.approvedBy),
}));


/**
 * A chore round postponed or skipped (#1185), for History. Kept apart from
 * chore_completions: neither counts as done, earns points or needs approval.
 */
export const choreRoundEvents = pgTable('chore_round_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  choreId: uuid('chore_id').references(() => chores.id, { onDelete: 'cascade' }).notNull(),
  action: varchar('action', { length: 20 }).notNull().$type<'postponed' | 'skipped'>(),
  byUser: uuid('by_user').references(() => users.id, { onDelete: 'set null' }),
  dueWas: date('due_was').notNull(),
  dueNow: date('due_now').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  createdAtIdx: index('chore_round_events_created_at_idx').on(table.createdAt),
  choreIdIdx: index('chore_round_events_chore_id_idx').on(table.choreId),
}));

export const shoppingListSources = pgTable('shopping_list_sources', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Which user connected this source
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),

  // Provider: "microsoft_todo", "todoist", etc.
  provider: varchar('provider', { length: 50 }).notNull(),

  // External list ID in the provider's system
  externalListId: varchar('external_list_id', { length: 255 }).notNull(),

  // External list name (for display/debugging)
  externalListName: varchar('external_list_name', { length: 255 }),

  // Which Prism shopping list this syncs to
  shoppingListId: uuid('shopping_list_id').references(() => shoppingLists.id, { onDelete: 'cascade' }).notNull(),

  // Sync enabled/disabled
  syncEnabled: boolean('sync_enabled').default(true).notNull(),

  // OAuth tokens (encrypted in application layer)
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // OAuth account email this source is wired to. See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  lastSyncAt: timestamp('last_sync_at'),
  lastSyncError: text('last_sync_error'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userProviderIdx: index('shopping_list_sources_user_provider_idx').on(table.userId, table.provider),
  shoppingListIdx: index('shopping_list_sources_shopping_list_idx').on(table.shoppingListId),
}));


export const shoppingLists = pgTable('shopping_lists', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 100 }).notNull(),

  description: text('description'),

  icon: varchar('icon', { length: 50 }),

  color: varchar('color', { length: 7 }),

  // List type: 'grocery' | 'hardware' | 'general' | 'other' - determines layout style
  listType: varchar('list_type', { length: 20 }).default('grocery').notNull()
    .$type<'grocery' | 'hardware' | 'general' | 'other'>(),

  sortOrder: integer('sort_order').default(0).notNull(),

  // Per-list category visibility — null means show all categories
  visibleCategories: jsonb('visible_categories').$type<string[] | null>(),

  // Null means anyone can check off items (family list)
  assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const shoppingItems = pgTable('shopping_items', {
  id: uuid('id').defaultRandom().primaryKey(),

  listId: uuid('list_id')
    .references(() => shoppingLists.id, { onDelete: 'cascade' })
    .notNull(),

  name: varchar('name', { length: 255 }).notNull(),
  quantity: integer('quantity'),
  unit: varchar('unit', { length: 50 }), // "lbs", "oz", "gallon", "count"
  category: varchar('category', { length: 50 }),

  checked: boolean('checked').default(false).notNull(),

  // Source tracking (for sync)
  source: varchar('source', { length: 50 }).default('internal').notNull(),
  sourceId: varchar('source_id', { length: 255 }),

  recurring: boolean('recurring').default(false).notNull(),
  recurrenceInterval: varchar('recurrence_interval', { length: 20 }), // "weekly", "monthly"

  addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),

  notes: text('notes'),

  // External sync tracking
  shoppingListSourceId: uuid('shopping_list_source_id').references(() => shoppingListSources.id, { onDelete: 'set null' }),
  externalId: varchar('external_id', { length: 255 }),
  externalUpdatedAt: timestamp('external_updated_at'),
  lastSynced: timestamp('last_synced'),

  // Cached Kroger productId from the last time this item was sent to the
  // Kroger cart — pre-selects the same SKU on subsequent sends so weekly
  // staples become one-tap.
  krogerProductId: varchar('kroger_product_id', { length: 50 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  listIdIdx: index('shopping_items_list_id_idx').on(table.listId),
  categoryIdx: index('shopping_items_category_idx').on(table.category),
  checkedIdx: index('shopping_items_checked_idx').on(table.checked),
  shoppingListSourceIdx: index('shopping_items_source_idx').on(table.shoppingListSourceId),
  externalIdIdx: index('shopping_items_external_id_idx').on(table.externalId),
}));

// ============================================================================
// KROGER CART INTEGRATION
// ============================================================================

/**
 * Per-user Kroger OAuth tokens. Unlike Microsoft / Google integrations which
 * are scoped to a Prism list (shopping_list_sources), Kroger is account-level
 * — one connection per user, used to push items into that user's online cart.
 *
 * Tokens are encrypted at the application layer with ENCRYPTION_KEY.
 */
export const userKrogerConnections = pgTable('user_kroger_connections', {
  id: uuid('id').defaultRandom().primaryKey(),

  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),

  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // Optional — Kroger's "favorite store" id if the user picked one. Lets us
  // search products with location-specific pricing.
  preferredLocationId: varchar('preferred_location_id', { length: 50 }),
  preferredLocationName: varchar('preferred_location_name', { length: 255 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('user_kroger_connections_user_id_idx').on(table.userId),
}));


/**
 * A connected recipe server (Tandoor / Mealie). Recipes pulled from it carry
 * recipes.sourceId + externalId so the review-and-approve sync can match,
 * update, and (opt-in) remove them. The API token is encrypted at the app
 * layer (AES-256-GCM via lib/utils/crypto), like other source credentials.
 */
export const recipeSources = pgTable('recipe_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: varchar('provider', { length: 50 }).notNull()
    .$type<'tandoor' | 'mealie'>(),
  name: varchar('name', { length: 255 }),
  serverUrl: text('server_url').notNull(),
  accessToken: text('access_token'),
  enabled: boolean('enabled').default(true).notNull(),
  lastSynced: timestamp('last_synced'),
  syncErrors: jsonb('sync_errors'),
  providerConfig: jsonb('provider_config'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  enabledIdx: index('recipe_sources_enabled_idx').on(table.enabled),
}));

export const recipes = pgTable('recipes', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  // Source URL (for scraped recipes)
  url: text('url'),

  // Where did this recipe come from?
  sourceType: varchar('source_type', { length: 50 }).default('manual').notNull()
    .$type<'manual' | 'url_import' | 'paprika_import' | 'tandoor_import'>(),

  // Sync-source linkage (for recipes pulled from a Tandoor/Mealie source).
  // (sourceId, externalId) keys the review-and-approve sync; externalUpdatedAt
  // is the remote's last-modified time, used for last-write-wins. All null for
  // locally-created recipes.
  sourceId: uuid('source_id').references(() => recipeSources.id, { onDelete: 'set null' }),
  externalId: varchar('external_id', { length: 255 }),
  externalUpdatedAt: timestamp('external_updated_at'),

  // Structured ingredients (JSON array of {name, amount, unit, notes})
  ingredients: jsonb('ingredients').default([]).notNull(),

  // Instructions (can be plain text or JSON array of steps)
  instructions: text('instructions'),

  prepTime: integer('prep_time'), // minutes
  cookTime: integer('cook_time'), // minutes
  servings: integer('servings'),

  // Categorization
  tags: jsonb('tags').default([]).notNull(), // ["quick", "vegetarian", "kid-friendly"]
  cuisine: varchar('cuisine', { length: 100 }), // "Italian", "Mexican", etc.
  category: varchar('category', { length: 100 }), // "Main Dish", "Dessert", etc.

  // Image (URL or local path)
  imageUrl: text('image_url'),

  // Ratings and notes
  rating: integer('rating'), // 1-5 stars
  notes: text('notes'),

  // How often we've made this
  timesMade: integer('times_made').default(0).notNull(),
  lastMadeAt: timestamp('last_made_at'),

  // Favorite for quick access
  isFavorite: boolean('is_favorite').default(false).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  nameIdx: index('recipes_name_idx').on(table.name),
  favoriteIdx: index('recipes_favorite_idx').on(table.isFavorite),
  sourceTypeIdx: index('recipes_source_type_idx').on(table.sourceType),
  // Upsert/match key for synced recipes. (null, null) local rows don't collide
  // — Postgres treats NULLs as distinct in a unique index.
  sourceExternalUnique: uniqueIndex('recipes_source_external_unique').on(table.sourceId, table.externalId),
}));


export const meals = pgTable('meals', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),

  description: text('description'),

  // Link to a saved recipe (optional - can also have inline recipe data)
  recipeId: uuid('recipe_id').references(() => recipes.id, { onDelete: 'set null' }),

  // Inline recipe data (for quick entries or when not using saved recipes)
  recipe: text('recipe'),
  recipeUrl: text('recipe_url'),

  prepTime: integer('prep_time'), // minutes
  cookTime: integer('cook_time'), // minutes
  servings: integer('servings'),

  ingredients: text('ingredients'),

  weekOf: date('week_of').notNull(),

  // Absolute calendar date of this meal. `(week_of, day_of_week)` is a
  // week-RELATIVE key that shifts when the user changes their "week starts on"
  // preference — which orphaned whole meal plans (they became unfindable under
  // the new week boundary). `date` is the stable identity the week views now
  // query by (a 7-day date range), so toggling the preference only re-windows.
  // week_of is retained and kept in sync for backward compatibility.
  date: date('date').notNull(),

  dayOfWeek: varchar('day_of_week', { length: 20 }).notNull()
    .$type<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>(),

  mealType: varchar('meal_type', { length: 20 }).notNull()
    .$type<'breakfast' | 'lunch' | 'dinner' | 'snack'>(),

  // Optional time-of-day (HH:mm) for time-grid calendar placement. When null,
  // the UI substitutes a default based on mealType (breakfast 07:00, lunch
  // 12:00, snack 15:00, dinner 18:00). Stored separately so a user-set time
  // survives mealType changes.
  mealTime: varchar('meal_time', { length: 5 }),

  cookedAt: timestamp('cooked_at'),
  cookedBy: uuid('cooked_by').references(() => users.id, { onDelete: 'set null' }),

  // Source tracking (for Paprika sync)
  source: varchar('source', { length: 50 }).default('internal').notNull(),
  sourceId: varchar('source_id', { length: 255 }),

  // The series a repeating meal was made by (#1572); null for a one-off.
  seriesId: uuid('series_id').references((): AnyPgColumn => mealSeries.id, { onDelete: 'set null' }),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  seriesIdx: index('meals_series_id_idx').on(table.seriesId),
  weekOfIdx: index('meals_week_of_idx').on(table.weekOf),
  dayOfWeekIdx: index('meals_day_of_week_idx').on(table.dayOfWeek),
  dateIdx: index('meals_date_idx').on(table.date),
}));


/**
 * A repeating meal (#1572): the rule, the date it counts from, the meal's
 * fields, and the last date meals have been made through. Meals are made
 * ahead as a date range is read (src/lib/services/mealSeries.ts).
 */
export const mealSeries = pgTable('meal_series', {
  id: uuid('id').defaultRandom().primaryKey(),
  rule: text('rule').notNull(),
  startDate: date('start_date').notNull(),
  madeThrough: date('made_through').notNull(),
  template: jsonb('template').notNull().$type<MealSeriesTemplate>(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  madeThroughIdx: index('meal_series_made_through_idx').on(table.madeThrough),
}));

/** The fields each meal of a series is made with. */
export interface MealSeriesTemplate {
  name: string;
  description: string | null;
  recipe: string | null;
  recipeUrl: string | null;
  recipeId: string | null;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  ingredients: string | null;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  mealTime: string | null;
}

export const familyMessages = pgTable('family_messages', {
  id: uuid('id').defaultRandom().primaryKey(),

  message: text('message').notNull(),

  // Null for a note from someone without an account (#497); guestKind then
  // says who it was and guestName is the name they gave, if any.
  authorId: uuid('author_id')
    .references(() => users.id, { onDelete: 'cascade' }),

  guestKind: varchar('guest_kind', { length: 20 }).$type<'babysitter'>(),

  guestName: varchar('guest_name', { length: 40 }),

  pinned: boolean('pinned').default(false).notNull(),

  important: boolean('important').default(false).notNull(),

  // When should this message auto-delete? (null = never)
  expiresAt: timestamp('expires_at'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  createdAtIdx: index('family_messages_created_at_idx').on(table.createdAt),
  expiresAtIdx: index('family_messages_expires_at_idx').on(table.expiresAt),
}));


export const maintenanceReminders = pgTable('maintenance_reminders', {
  id: uuid('id').defaultRandom().primaryKey(),

  title: varchar('title', { length: 255 }).notNull(),
  category: varchar('category', { length: 50 }).notNull()
    .$type<'car' | 'home' | 'appliance' | 'yard' | 'other'>(),

  description: text('description'),

  schedule: varchar('schedule', { length: 20 }).notNull()
    .$type<'monthly' | 'quarterly' | 'annually' | 'custom'>(),
  customIntervalDays: integer('custom_interval_days'),

  lastCompleted: timestamp('last_completed'),
  nextDue: date('next_due').notNull(),

  assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),

  notes: text('notes'),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  nextDueIdx: index('maintenance_reminders_next_due_idx').on(table.nextDue),
}));


export const maintenanceCompletions = pgTable('maintenance_completions', {
  id: uuid('id').defaultRandom().primaryKey(),

  reminderId: uuid('reminder_id')
    .references(() => maintenanceReminders.id, { onDelete: 'cascade' })
    .notNull(),

  completedAt: timestamp('completed_at').defaultNow().notNull(),
  completedBy: uuid('completed_by').references(() => users.id, { onDelete: 'set null' }),

  cost: decimal('cost', { precision: 10, scale: 2 }),
  vendor: varchar('vendor', { length: 255 }),
  notes: text('notes'),
});


export const birthdays = pgTable('birthdays', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 100 }).notNull(),

  // Birth date (year for age calculation, or just month/day)
  birthDate: date('birth_date').notNull(),

  eventType: varchar('event_type', { length: 20 }).default('birthday').notNull(),

  // Link to family member (if applicable)
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),

  giftIdeas: text('gift_ideas'),

  // How many days before to remind about sending card
  sendCardDaysBefore: integer('send_card_days_before').default(7),

  // Null = manually created
  googleCalendarSource: varchar('google_calendar_source', { length: 50 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  nameEventTypeIdx: uniqueIndex('birthdays_name_event_type_idx').on(table.name, table.eventType),
}));

/**
 * Tombstones for detected birthdays the user deleted. Detection re-reads every
 * calendar on each sync, so without this a dismissed entry reappears on the
 * next run and the delete button does nothing that lasts.
 *
 * Keyed on the normalised name plus month/day rather than a source event id:
 * the same person legitimately arrives from several calendars and from CardDAV
 * contacts, and dismissing them once should hold for all of those. Year is
 * excluded deliberately — the 1904 unknown-year sentinel means the same person
 * can arrive with different years from different sources.
 */
/**
 * Synced tasks deleted in Prism, so the reconciler does not re-add them.
 *
 * The delete route also removes the task from the provider, which covers the
 * ordinary case. This exists for when that cannot be relied on: a failed or
 * unsupported upstream delete, or a remote that still lists the task on the
 * next run. Without it the task reappears within about five minutes.
 *
 * Same shape and purpose as [dismissedEvents] on the calendar side.
 */
export const dismissedTasks = pgTable('dismissed_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  taskSourceId: uuid('task_source_id')
    .notNull()
    .references(() => taskSources.id, { onDelete: 'cascade' }),
  externalTaskId: varchar('external_task_id', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  dismissedTasksSourceExternalUnique: uniqueIndex('dismissed_tasks_source_external_unique')
    .on(table.taskSourceId, table.externalTaskId),
}));

export const dismissedBirthdays = pgTable('dismissed_birthdays', {
  id: uuid('id').defaultRandom().primaryKey(),

  /** Lowercased, punctuation-stripped name — matches normalize() in birthday-merge.ts */
  normalizedName: varchar('normalized_name', { length: 100 }).notNull(),
  birthMonth: integer('birth_month').notNull(),
  birthDay: integer('birth_day').notNull(),
  eventType: varchar('event_type', { length: 20 }).default('birthday').notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  dismissedBirthdayUnique: uniqueIndex('dismissed_birthdays_name_day_type_unique')
    .on(table.normalizedName, table.birthMonth, table.birthDay, table.eventType),
}));


// Custom chore categories and category emoji (#841). A row with a built-in
// key only overrides that category's emoji. See src/lib/chores/choreCategories.ts.
export const choreCategories = pgTable('chore_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: varchar('key', { length: 50 }).unique().notNull(),
  label: varchar('label', { length: 50 }).notNull(),
  emoji: varchar('emoji', { length: 32 }).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type ChoreCategoryRecord = typeof choreCategories.$inferSelect;

export const settings = pgTable('settings', {
  id: uuid('id').defaultRandom().primaryKey(),

  key: varchar('key', { length: 100 }).unique().notNull(),

  // JSON for flexibility
  value: jsonb('value').notNull(),

  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const babysitterInfo = pgTable('babysitter_info', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Section type: 'emergency_contact' | 'house_info' | 'child_info' | 'house_rule'
  section: varchar('section', { length: 50 }).notNull()
    .$type<'emergency_contact' | 'house_info' | 'child_info' | 'house_rule'>(),

  sortOrder: integer('sort_order').default(0).notNull(),

  // Content varies by section type (JSON object)
  content: jsonb('content').notNull(),

  // Sensitive items require PIN to view on public babysitter page
  isSensitive: boolean('is_sensitive').default(false).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  sectionIdx: index('babysitter_info_section_idx').on(table.section),
  sortOrderIdx: index('babysitter_info_sort_order_idx').on(table.sortOrder),
}));


export const layouts = pgTable('layouts', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 100 }).notNull(),

  // URL-safe identifier for multi-dashboard routing (/d/[slug])
  slug: varchar('slug', { length: 100 }).unique(),

  isDefault: boolean('is_default').default(false).notNull(),

  // Legacy field — replaced by slug for multi-dashboard routing
  displayId: varchar('display_id', { length: 100 }),

  // Widget configuration (JSON array of widget objects)
  widgets: jsonb('widgets').notNull(),

  // Per-dashboard screensaver layout (null = use default template)
  screensaverWidgets: jsonb('screensaver_widgets'),

  // What the display shows when idle (#782): this dashboard itself with only
  // some widgets left showing, or the screensaver layout above over photos or
  // the night sky, or one by day and another at night. See
  // src/lib/idleBackground.ts. Unread since 0057 (#1345): the screen owns its
  // day now (screen key `prism-screen-day`, src/lib/screenDay.ts), and 0057
  // copied this onto each screen. Kept, and still accepted by the API, so a
  // rollback finds it; dropped after the release. It replaced
  // `screensaver_mode` (calm or separate), which 0039 converted and which the
  // database still holds, unread.
  idleBackground: jsonb('idle_background').$type<IdleBackground>().default({ source: 'dashboard' }).notNull(),

  // Per-dashboard screen orientation
  orientation: varchar('orientation', { length: 20 }).default('landscape'),

  // Per-dashboard font scale (percentage, e.g. 90, 100, 110 — null = 100)
  fontScale: integer('font_scale'),

  // How the dashboard is drawn (#907): 'grid' (widgets on the grid) or
  // 'today' (one scene over the photo; the widgets are its parts, shown or
  // hidden, and their positions are not used).
  view: varchar('view', { length: 20 }).default('grid').notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const apiTokens = pgTable('api_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 100 }).notNull(),

  // SHA-256 hex of the raw token (for fast lookup)
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),

  createdBy: uuid('created_by')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  // Scopes limit what resources a token can access. ['*'] = full parent access.
  scopes: jsonb('scopes').$type<string[]>().default(['*']).notNull(),

  lastUsedAt: timestamp('last_used_at'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  tokenHashIdx: uniqueIndex('api_tokens_token_hash_idx').on(table.tokenHash),
  createdByIdx: index('api_tokens_created_by_idx').on(table.createdBy),
}));

// The `timelines` table (#1266) is left in the database, unread, for one
// release so a rollback finds it: a screen's dashboard and switches replaced
// it (#1282, migration 0056).

/**
 * A screen a parent has named (#690). The browser holds a signed cookie with
 * the row's id; a browser nobody named has no row and behaves as before.
 */
export const displays = pgTable('displays', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 60 }).notNull(),
  // Touched by the screen's own heartbeat, for "online 2 min ago".
  lastSeenAt: timestamp('last_seen_at'),
  // The screen's own settings, keyed by the browser storage key each one
  // already uses (see SCREEN_SETTING_KEYS). A key that is absent is unset.
  settings: jsonb('settings').$type<Record<string, string>>().default({}).notNull(),
  // When `settings` last changed, so the screen knows to pick up a remote edit.
  settingsUpdatedAt: timestamp('settings_updated_at'),
  // The dashboard it shows (#1282); null is the household default. Every
  // screen showing a dashboard rests and sleeps the way it says (#1281).
  dashboardId: uuid('dashboard_id').references(() => layouts.id, { onDelete: 'set null' }),
  // The dashboard it shows instead while turned upright (#1569); null shows
  // the one above either way. Switches win over both.
  portraitDashboardId: uuid('portrait_dashboard_id').references(() => layouts.id, { onDelete: 'set null' }),
  // Dashboards it switches to for a while: at bus time, or at set times. See
  // src/lib/screenSwitches.ts. The first that matches wins. The database
  // still holds `timeline_id` (#1266), unread, so a rollback finds it.
  switches: jsonb('switches').$type<ScreenSwitch[]>().default([]).notNull(),
  // The size the screen last reported, in CSS pixels, so a phone editing it
  // shows its dashboard at the same size and shape (#1153).
  screenWidth: integer('screen_width'),
  screenHeight: integer('screen_height'),
  // Set and kept fresh while another device edits this screen (#1153).
  editingAt: timestamp('editing_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const apiCredentials = pgTable('api_credentials', {
  id: uuid('id').defaultRandom().primaryKey(),

  service: varchar('service', { length: 100 }).unique().notNull(),

  // Encrypted credentials (JSON object with service-specific fields)
  encryptedCredentials: text('encrypted_credentials').notNull(),

  // When do these credentials expire? (for OAuth tokens)
  expiresAt: timestamp('expires_at'),

  // OAuth account email these credentials belong to (from the id_token
  // "email" claim; null for non-OAuth or service-account credentials).
  // Surfaced as "Connected as <email>" in the Integrations cards. See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 50 }).notNull(),
  entityType: varchar('entity_type', { length: 50 }).notNull(),
  entityId: varchar('entity_id', { length: 255 }),
  summary: varchar('summary', { length: 500 }).notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  createdAtIdx: index('audit_logs_created_at_idx').on(table.createdAt),
  userIdIdx: index('audit_logs_user_id_idx').on(table.userId),
  entityTypeIdx: index('audit_logs_entity_type_idx').on(table.entityType),
}));


// Relations define relationships for Drizzle's relation queries.
// These don't affect the database schema - they're for TypeScript types.

export const usersRelations = relations(users, ({ many }) => ({
  calendarSources: many(calendarSources),
  taskSources: many(taskSources),
  shoppingListSources: many(shoppingListSources),
  wishItemSources: many(wishItemSources),
  tasks: many(tasks),
  chores: many(chores),
  choreCompletions: many(choreCompletions),
  shoppingLists: many(shoppingLists),
  shoppingItems: many(shoppingItems),
  meals: many(meals),
  recipes: many(recipes),
  maintenanceReminders: many(maintenanceReminders),
  maintenanceCompletions: many(maintenanceCompletions),
  familyMessages: many(familyMessages),
  auditLogs: many(auditLogs),
}));

export const calendarSourcesRelations = relations(calendarSources, ({ one, many }) => ({
  user: one(users, {
    fields: [calendarSources.userId],
    references: [users.id],
  }),
  events: many(events),
}));

export const eventsRelations = relations(events, ({ one }) => ({
  calendarSource: one(calendarSources, {
    fields: [events.calendarSourceId],
    references: [calendarSources.id],
  }),
  createdByUser: one(users, {
    fields: [events.createdBy],
    references: [users.id],
  }),
}));

export const taskListsRelations = relations(taskLists, ({ one, many }) => ({
  tasks: many(tasks),
  taskSources: many(taskSources),
  createdByUser: one(users, {
    fields: [taskLists.createdBy],
    references: [users.id],
  }),
}));

export const taskSourcesRelations = relations(taskSources, ({ one, many }) => ({
  user: one(users, {
    fields: [taskSources.userId],
    references: [users.id],
  }),
  taskList: one(taskLists, {
    fields: [taskSources.taskListId],
    references: [taskLists.id],
  }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  list: one(taskLists, {
    fields: [tasks.listId],
    references: [taskLists.id],
  }),
  taskSource: one(taskSources, {
    fields: [tasks.taskSourceId],
    references: [taskSources.id],
  }),
  assignedToUser: one(users, {
    fields: [tasks.assignedTo],
    references: [users.id],
  }),
  completedByUser: one(users, {
    fields: [tasks.completedBy],
    references: [users.id],
  }),
}));

export const recipesRelations = relations(recipes, ({ one, many }) => ({
  meals: many(meals),
  createdByUser: one(users, {
    fields: [recipes.createdBy],
    references: [users.id],
  }),
}));

export const choresRelations = relations(chores, ({ one, many }) => ({
  assignedToUser: one(users, {
    fields: [chores.assignedTo],
    references: [users.id],
  }),
  completions: many(choreCompletions),
}));

export const choreCompletionsRelations = relations(choreCompletions, ({ one }) => ({
  chore: one(chores, {
    fields: [choreCompletions.choreId],
    references: [chores.id],
  }),
  completedByUser: one(users, {
    fields: [choreCompletions.completedBy],
    references: [users.id],
  }),
  approvedByUser: one(users, {
    fields: [choreCompletions.approvedBy],
    references: [users.id],
  }),
}));

export const shoppingListSourcesRelations = relations(shoppingListSources, ({ one, many }) => ({
  user: one(users, {
    fields: [shoppingListSources.userId],
    references: [users.id],
  }),
  shoppingList: one(shoppingLists, {
    fields: [shoppingListSources.shoppingListId],
    references: [shoppingLists.id],
  }),
  items: many(shoppingItems),
}));

export const shoppingListsRelations = relations(shoppingLists, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [shoppingLists.createdBy],
    references: [users.id],
  }),
  assignedToUser: one(users, {
    fields: [shoppingLists.assignedTo],
    references: [users.id],
  }),
  items: many(shoppingItems),
  sources: many(shoppingListSources),
}));

export const shoppingItemsRelations = relations(shoppingItems, ({ one }) => ({
  list: one(shoppingLists, {
    fields: [shoppingItems.listId],
    references: [shoppingLists.id],
  }),
  addedByUser: one(users, {
    fields: [shoppingItems.addedBy],
    references: [users.id],
  }),
  shoppingListSource: one(shoppingListSources, {
    fields: [shoppingItems.shoppingListSourceId],
    references: [shoppingListSources.id],
  }),
}));

export const mealsRelations = relations(meals, ({ one }) => ({
  recipe: one(recipes, {
    fields: [meals.recipeId],
    references: [recipes.id],
  }),
  cookedByUser: one(users, {
    fields: [meals.cookedBy],
    references: [users.id],
  }),
  createdByUser: one(users, {
    fields: [meals.createdBy],
    references: [users.id],
  }),
}));

export const maintenanceRemindersRelations = relations(maintenanceReminders, ({ one, many }) => ({
  assignedToUser: one(users, {
    fields: [maintenanceReminders.assignedTo],
    references: [users.id],
  }),
  createdByUser: one(users, {
    fields: [maintenanceReminders.createdBy],
    references: [users.id],
  }),
  completions: many(maintenanceCompletions),
}));

export const maintenanceCompletionsRelations = relations(maintenanceCompletions, ({ one }) => ({
  reminder: one(maintenanceReminders, {
    fields: [maintenanceCompletions.reminderId],
    references: [maintenanceReminders.id],
  }),
  completedByUser: one(users, {
    fields: [maintenanceCompletions.completedBy],
    references: [users.id],
  }),
}));

export const birthdaysRelations = relations(birthdays, ({ one }) => ({
  user: one(users, {
    fields: [birthdays.userId],
    references: [users.id],
  }),
}));

export const familyMessagesRelations = relations(familyMessages, ({ one }) => ({
  author: one(users, {
    fields: [familyMessages.authorId],
    references: [users.id],
  }),
}));


export const goals = pgTable('goals', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  pointCost: integer('point_cost').notNull(),

  emoji: varchar('emoji', { length: 10 }),

  // Priority order (1 = highest). Points fill goals in ascending priority order.
  priority: integer('priority').notNull().default(0),

  // Recurring goals reset each period; non-recurring accumulate until manually reset.
  recurring: boolean('recurring').notNull().default(false),

  // 'weekly' | 'monthly' | 'yearly' — only used when recurring = true
  recurrencePeriod: varchar('recurrence_period', { length: 20 })
    .$type<'weekly' | 'monthly' | 'yearly'>(),

  active: boolean('active').default(true).notNull(),

  // The children whose points fill this goal (#1288). Null means every child.
  childIds: uuid('child_ids').array(),

  // Kept for old rows; spending is recorded in goal_redemptions (#1611).
  lastResetAt: timestamp('last_reset_at').defaultNow().notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  activeIdx: index('goals_active_idx').on(table.active),
  activePriorityIdx: index('goals_active_priority_idx').on(table.active, table.priority),
}));


export const goalAchievements = pgTable('goal_achievements', {
  id: uuid('id').defaultRandom().primaryKey(),

  goalId: uuid('goal_id')
    .references(() => goals.id, { onDelete: 'cascade' })
    .notNull(),

  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  // For recurring: period start date. For non-recurring: lastResetAt date.
  periodStart: date('period_start').notNull(),

  achievedAt: timestamp('achieved_at').defaultNow().notNull(),
}, (table) => ({
  goalUserPeriodIdx: uniqueIndex('goal_achievements_goal_user_period_idx')
    .on(table.goalId, table.userId, table.periodStart),
  userIdIdx: index('goal_achievements_user_id_idx').on(table.userId),
  goalIdIdx: index('goal_achievements_goal_id_idx').on(table.goalId),
}));


/**
 * One child redeeming a one-time goal (#1611): those points are spent for
 * that child only, and the goal starts again for them. Also the goal's history
 * (#1612).
 */
export const goalRedemptions = pgTable('goal_redemptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  goalId: uuid('goal_id')
    .references(() => goals.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  points: integer('points').notNull(),
  redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('goal_redemptions_user_id_idx').on(table.userId),
  goalIdIdx: index('goal_redemptions_goal_id_idx').on(table.goalId),
}));

export const photoSources = pgTable('photo_sources', {
  id: uuid('id').defaultRandom().primaryKey(),

  type: varchar('type', { length: 20 }).notNull()
    .$type<'local' | 'onedrive' | 'immich' | 'icloud_shared'>(),

  name: varchar('name', { length: 255 }).notNull(),

  // Cross-source dedup priority. Lower = preferred. When the same photo
  // (same dedupeKey) is pulled from multiple sources, the copy from the
  // lowest-priority-number source is the one displayed; the others are
  // suppressed at read time. Lets a user who backs up to BOTH OneDrive and
  // iCloud pick which service's copy wins without re-syncing.
  priority: integer('priority').default(100).notNull(),

  onedriveFolderId: varchar('onedrive_folder_id', { length: 255 }),

  // OAuth tokens (for OneDrive sources)
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // OAuth account email this source is wired to (OneDrive). See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  // Immich shared-link sources
  immichServerUrl: text('immich_server_url'),
  immichShareKey: text('immich_share_key'),
  immichPasswordEnc: text('immich_password_enc'),
  immichAlbumId: text('immich_album_id'),

  lastSynced: timestamp('last_synced'),
  syncErrors: jsonb('sync_errors'),

  enabled: boolean('enabled').default(true).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const photos = pgTable('photos', {
  id: uuid('id').defaultRandom().primaryKey(),

  sourceId: uuid('source_id')
    .references(() => photoSources.id, { onDelete: 'cascade' })
    .notNull(),

  filename: varchar('filename', { length: 255 }).notNull(),
  originalFilename: varchar('original_filename', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 50 }).notNull(),
  width: integer('width'),
  height: integer('height'),
  sizeBytes: integer('size_bytes'),

  // When the photo was taken (from EXIF or file date), on the camera's clock
  // written as UTC: EXIF carries no zone, and OneDrive reports it this way.
  // Read its date and time with the UTC getters (see immichTakenAt).
  takenAt: timestamp('taken_at'),

  // External ID for synced photos (e.g., OneDrive item ID)
  externalId: varchar('external_id', { length: 255 }),

  thumbnailPath: varchar('thumbnail_path', { length: 255 }),

  favorite: boolean('favorite').default(false).notNull(),

  // Orientation: auto-detected from dimensions
  orientation: varchar('orientation', { length: 20 })
    .$type<'landscape' | 'portrait' | 'square'>(),

  // Where the photo's subject is, as fractions of its width and height
  // (#956). Found once in the browser; null until then, read as the centre.
  focalX: real('focal_x'),
  focalY: real('focal_y'),

  // Where it was taken, as a short name (#958): looked up once, only while
  // the household shows places; placeLookedUp stops a second lookup.
  placeName: varchar('place_name', { length: 120 }),
  placeLookedUp: boolean('place_looked_up').default(false).notNull(),

  // Comma-separated display contexts (e.g., "wallpaper,screensaver")
  usage: varchar('usage', { length: 100 }).default('wallpaper,gallery,screensaver').notNull(),

  // GPS coordinates extracted from EXIF (for travel map auto-linking)
  latitude: decimal('latitude', { precision: 9, scale: 6 }),
  longitude: decimal('longitude', { precision: 10, scale: 6 }),

  // When true: no local file — served by proxying through OneDrive on demand.
  // filename stores the OneDrive item ID. Used for camera-roll sources where we
  // record GPS metadata without downloading every photo.
  isExternal: boolean('is_external').default(false).notNull(),

  // Cross-source dedup key: `${takenAt-to-the-second}_${width}x${height}`.
  // Two photos with an identical key are treated as the same shot pulled
  // from different sources (e.g. the same picture backed up to both
  // OneDrive and iCloud). Null when the photo lacks EXIF capture time +
  // dimensions — those are never deduped. Computed at sync time. Read-time
  // dedup groups by this key and keeps the lowest source.priority copy.
  dedupeKey: varchar('dedupe_key', { length: 120 }),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  sourceIdIdx: index('photos_source_id_idx').on(table.sourceId),
  takenAtIdx: index('photos_taken_at_idx').on(table.takenAt),
  favoriteIdx: index('photos_favorite_idx').on(table.favorite),
  usageIdx: index('photos_usage_idx').on(table.usage),
  dedupeKeyIdx: index('photos_dedupe_key_idx').on(table.dedupeKey),
}));


/**
 * Tombstones for synced photos the user removed from Prism. Photo sources are a
 * one-way pull sync, so a plain delete would re-download the photo on the next
 * run. The sync skips any (sourceId, externalId) recorded here, so "remove from
 * Prism" stays removed without ever touching the photo in OneDrive/Immich.
 * Cascade-deletes with the source. Only synced photos (those with an externalId)
 * are tombstoned; local uploads have no remote to boomerang from.
 */
export const excludedPhotos = pgTable('excluded_photos', {
  id: uuid('id').defaultRandom().primaryKey(),
  sourceId: uuid('source_id')
    .notNull()
    .references(() => photoSources.id, { onDelete: 'cascade' }),
  externalId: varchar('external_id', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  excludedSourceExternalUnique: uniqueIndex('excluded_photos_source_external_unique')
    .on(table.sourceId, table.externalId),
}));


export const photoSourcesRelations = relations(photoSources, ({ many }) => ({
  photos: many(photos),
}));

export const photosRelations = relations(photos, ({ one }) => ({
  source: one(photoSources, {
    fields: [photos.sourceId],
    references: [photoSources.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));

export const apiTokensRelations = relations(apiTokens, ({ one }) => ({
  createdByUser: one(users, {
    fields: [apiTokens.createdBy],
    references: [users.id],
  }),
}));

export const goalsRelations = relations(goals, ({ many }) => ({
  achievements: many(goalAchievements),
}));

export const goalAchievementsRelations = relations(goalAchievements, ({ one }) => ({
  goal: one(goals, {
    fields: [goalAchievements.goalId],
    references: [goals.id],
  }),
  user: one(users, {
    fields: [goalAchievements.userId],
    references: [users.id],
  }),
}));


export const wishItems = pgTable('wish_items', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Whose wish list this item belongs to
  memberId: uuid('member_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  name: varchar('name', { length: 255 }).notNull(),
  url: text('url'),
  notes: text('notes'),

  sortOrder: integer('sort_order').default(0).notNull(),

  // Claim tracking (hidden from the list owner for gift surprises)
  claimed: boolean('claimed').default(false).notNull(),
  claimedBy: uuid('claimed_by').references(() => users.id, { onDelete: 'set null' }),
  claimedAt: timestamp('claimed_at'),

  addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),

  // External sync tracking
  wishItemSourceId: uuid('wish_item_source_id').references(() => wishItemSources.id, { onDelete: 'set null' }),
  externalId: varchar('external_id', { length: 255 }),
  externalUpdatedAt: timestamp('external_updated_at'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  memberIdIdx: index('wish_items_member_id_idx').on(table.memberId),
  claimedIdx: index('wish_items_claimed_idx').on(table.claimed),
  wishItemSourceIdx: index('wish_items_source_idx').on(table.wishItemSourceId),
  externalIdIdx: index('wish_items_external_id_idx').on(table.externalId),
}));

export const wishItemsRelations = relations(wishItems, ({ one }) => ({
  member: one(users, {
    fields: [wishItems.memberId],
    references: [users.id],
    relationName: 'wishItemsMember',
  }),
  addedByUser: one(users, {
    fields: [wishItems.addedBy],
    references: [users.id],
    relationName: 'wishItemsAddedBy',
  }),
  claimedByUser: one(users, {
    fields: [wishItems.claimedBy],
    references: [users.id],
    relationName: 'wishItemsClaimedBy',
  }),
  wishItemSource: one(wishItemSources, {
    fields: [wishItems.wishItemSourceId],
    references: [wishItemSources.id],
  }),
}));


export const giftIdeas = pgTable('gift_ideas', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Who created this gift idea
  createdBy: uuid('created_by')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  // Who this gift idea is for
  forUserId: uuid('for_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),

  name: varchar('name', { length: 255 }).notNull(),
  url: text('url'),
  notes: text('notes'),
  price: decimal('price', { precision: 10, scale: 2 }),

  purchased: boolean('purchased').default(false).notNull(),
  purchasedAt: timestamp('purchased_at'),

  sortOrder: integer('sort_order').default(0).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  createdByIdx: index('gift_ideas_created_by_idx').on(table.createdBy),
  forUserIdx: index('gift_ideas_for_user_idx').on(table.forUserId),
}));

export const giftIdeasRelations = relations(giftIdeas, ({ one }) => ({
  creator: one(users, {
    fields: [giftIdeas.createdBy],
    references: [users.id],
    relationName: 'giftIdeasCreator',
  }),
  forUser: one(users, {
    fields: [giftIdeas.forUserId],
    references: [users.id],
    relationName: 'giftIdeasForUser',
  }),
}));


export const wishItemSources = pgTable('wish_item_sources', {
  id: uuid('id').defaultRandom().primaryKey(),

  // Which user connected this source
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),

  // Provider: "microsoft_todo", etc.
  provider: varchar('provider', { length: 50 }).notNull(),

  // External list ID in the provider's system
  externalListId: varchar('external_list_id', { length: 255 }).notNull(),

  // External list name (for display/debugging)
  externalListName: varchar('external_list_name', { length: 255 }),

  // Which family member's wish list this syncs to
  memberId: uuid('member_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),

  // Sync enabled/disabled
  syncEnabled: boolean('sync_enabled').default(true).notNull(),

  // OAuth tokens (encrypted in application layer)
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),

  // OAuth account email this source is wired to. See #100.
  accountEmail: varchar('account_email', { length: 320 }),

  lastSyncAt: timestamp('last_sync_at'),
  lastSyncError: text('last_sync_error'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userProviderIdx: index('wish_item_sources_user_provider_idx').on(table.userId, table.provider),
  memberIdx: index('wish_item_sources_member_idx').on(table.memberId),
}));

// Bus Tracking

export const busRoutes = pgTable('bus_routes', {
  id: uuid('id').defaultRandom().primaryKey(),

  studentName: varchar('student_name', { length: 100 }).notNull(),

  // Optional link to a family member
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),

  // FirstView trip ID (e.g., "28-C")
  tripId: varchar('trip_id', { length: 50 }).notNull(),

  direction: varchar('direction', { length: 10 }).notNull()
    .$type<'AM' | 'PM'>(),

  // Human-readable label (e.g., "Emma Morning Pickup")
  label: varchar('label', { length: 255 }).notNull(),

  // Expected arrival time (HH:mm format)
  scheduledTime: varchar('scheduled_time', { length: 5 }).notNull(),

  // Days of the week this route is active (1=Mon, 5=Fri)
  activeDays: jsonb('active_days').default([1, 2, 3, 4, 5]).notNull()
    .$type<number[]>(),

  // Ordered geofence checkpoint labels (configured in settings)
  checkpoints: jsonb('checkpoints').default([]).notNull()
    .$type<{ name: string; sortOrder: number }[]>(),

  // Final implicit checkpoints
  stopName: varchar('stop_name', { length: 255 }),
  schoolName: varchar('school_name', { length: 255 }),

  enabled: boolean('enabled').default(true).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),

  // Minutes to walk to the stop (#900): Now & Next shows when to leave. 0 = none.
  walkMinutes: integer('walk_minutes').default(0).notNull(),

  // Which live provider track belongs to this route. Tracks arrive daily with
  // opaque keys, so the binding is by provider + label + direction instead.
  liveMatch: jsonb('live_match')
    .$type<{ provider: string; label?: string; direction?: 'AM' | 'PM' }>(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  tripDirectionIdx: uniqueIndex('bus_routes_trip_direction_idx').on(table.tripId, table.direction),
  enabledIdx: index('bus_routes_enabled_idx').on(table.enabled),
}));


export const busGeofenceLog = pgTable('bus_geofence_log', {
  id: uuid('id').defaultRandom().primaryKey(),

  routeId: uuid('route_id')
    .references(() => busRoutes.id, { onDelete: 'cascade' })
    .notNull(),

  eventType: varchar('event_type', { length: 30 }).notNull()
    .$type<'distance_based' | 'arrived_at_stop' | 'arrived_at_school'>(),

  checkpointName: varchar('checkpoint_name', { length: 255 }).notNull(),
  checkpointIndex: integer('checkpoint_index').notNull(),

  eventTime: timestamp('event_time').notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0=Sun, 6=Sat
  tripDate: date('trip_date').notNull(),

  // Gmail message ID for deduplication
  gmailMessageId: varchar('gmail_message_id', { length: 255 }).notNull(),

  // Raw parsed data for debugging
  rawData: jsonb('raw_data'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  routeIdIdx: index('bus_geofence_log_route_id_idx').on(table.routeId),
  gmailMessageIdIdx: uniqueIndex('bus_geofence_log_gmail_message_id_idx').on(table.gmailMessageId),
  tripDateIdx: index('bus_geofence_log_trip_date_idx').on(table.tripDate),
  eventTimeIdx: index('bus_geofence_log_event_time_idx').on(table.eventTime),
}));



// Live vehicle positions, from any provider that speaks the neutral contract
// in src/lib/validations/liveVehicle.ts. A track is one vehicle doing one trip
// on one day. Tracks and fixes are the exact trace and are kept for the trace
// retention window only; bus_stop_visits holds the coarse timings, kept longer.

export type LiveTrackVehicle = {
  number?: string;
  plate?: string;
  color?: string;
  model?: string;
  driverName?: string;
  substitute?: boolean;
  changedMidDay?: boolean;
};

/**
 * The part of a vehicle the live endpoint sends to the wall (#1224): what the
 * bus card shows. The plate, model and the driver's name as reported stay on
 * the server; the card shows the driver through `driverLabel` instead.
 */
export type LiveTrackPublicVehicle = Pick<LiveTrackVehicle, 'number' | 'color' | 'substitute' | 'changedMidDay'>;

export type LiveTrackStop = {
  key: string;
  name?: string;
  order: number;
  lat: number;
  lng: number;
  plannedAt?: string;
  kind?: 'stop' | 'school' | 'depot';
  rider?: boolean;
};

export const vehicleTracks = pgTable('vehicle_tracks', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: varchar('provider', { length: 50 }).notNull(),
  // Opaque, provider-chosen key, stable for the day.
  externalKey: varchar('external_key', { length: 128 }).notNull(),
  tripDate: date('trip_date').notNull(),
  direction: varchar('direction', { length: 10 }).$type<'AM' | 'PM'>(),
  label: varchar('label', { length: 100 }),
  routeId: uuid('route_id').references(() => busRoutes.id, { onDelete: 'set null' }),
  vehicle: jsonb('vehicle').$type<LiveTrackVehicle>(),
  stops: jsonb('stops').default([]).notNull().$type<LiveTrackStop[]>(),
  plannedStart: timestamp('planned_start'),
  plannedEnd: timestamp('planned_end'),
  status: varchar('status', { length: 30 }),
  progress: jsonb('progress').$type<{ lastVisitedStop: number; totalStops: number }>(),
  weather: jsonb('weather').$type<Record<string, unknown>>(),
  lastFixAt: timestamp('last_fix_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  providerKeyDateIdx: uniqueIndex('vehicle_tracks_provider_key_date_idx')
    .on(table.provider, table.externalKey, table.tripDate),
  tripDateIdx: index('vehicle_tracks_trip_date_idx').on(table.tripDate),
  routeIdIdx: index('vehicle_tracks_route_id_idx').on(table.routeId),
}));

export const vehicleFixes = pgTable('vehicle_fixes', {
  id: uuid('id').defaultRandom().primaryKey(),
  trackId: uuid('track_id')
    .references(() => vehicleTracks.id, { onDelete: 'cascade' })
    .notNull(),
  // The fix's own time (when the vehicle was there), not when it arrived here.
  ts: timestamp('ts').notNull(),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  heading: real('heading'),
  speed: real('speed'),
  moving: boolean('moving'),
  doorOpen: boolean('door_open'),
  ignition: boolean('ignition'),
  // Provider event id, or the fix time when the provider has none.
  eventId: varchar('event_id', { length: 128 }).notNull(),
}, (table) => ({
  trackEventIdx: uniqueIndex('vehicle_fixes_track_event_idx').on(table.trackId, table.eventId),
  trackTsIdx: index('vehicle_fixes_track_ts_idx').on(table.trackId, table.ts),
}));

export const busStopVisits = pgTable('bus_stop_visits', {
  id: uuid('id').defaultRandom().primaryKey(),
  routeId: uuid('route_id')
    .references(() => busRoutes.id, { onDelete: 'cascade' })
    .notNull(),
  // Cleared when the trace is deleted; the visit outlives it.
  trackId: uuid('track_id').references(() => vehicleTracks.id, { onDelete: 'set null' }),
  tripDate: date('trip_date').notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0=Sun, 6=Sat
  stopKey: varchar('stop_key', { length: 128 }).notNull(),
  stopOrder: integer('stop_order').notNull(),
  kind: varchar('kind', { length: 10 }).$type<'stop' | 'school' | 'depot'>(),
  plannedAt: timestamp('planned_at'),
  arrivedAt: timestamp('arrived_at'),
  departedAt: timestamp('departed_at'),
  source: varchar('source', { length: 10 }).default('vendor').notNull()
    .$type<'vendor' | 'door' | 'geofence'>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  routeDateStopIdx: uniqueIndex('bus_stop_visits_route_date_stop_idx')
    .on(table.routeId, table.tripDate, table.stopKey),
  tripDateIdx: index('bus_stop_visits_trip_date_idx').on(table.tripDate),
}));

/**
 * One row per route per day the provider reported a trip, written once the
 * day is over. `outcome` says whether the bus ran, so a cancelled trip is
 * recorded as not having run rather than as one that took no time, and a day
 * the provider reported nothing has no row at all. No coordinates or names.
 */
export const busTrips = pgTable('bus_trips', {
  id: uuid('id').defaultRandom().primaryKey(),
  routeId: uuid('route_id')
    .references(() => busRoutes.id, { onDelete: 'cascade' })
    .notNull(),
  tripDate: date('trip_date').notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0=Sun, 6=Sat
  direction: varchar('direction', { length: 10 }).$type<'AM' | 'PM'>(),
  outcome: varchar('outcome', { length: 10 }).notNull().$type<'ran' | 'partial' | 'none'>(),
  stopsVisited: integer('stops_visited').notNull(),
  totalStops: integer('total_stops').notNull(),
  // Null when the provider sends no door state.
  stopsSkipped: integer('stops_skipped'),
  startedAt: timestamp('started_at'),
  finishedAt: timestamp('finished_at'),
  // The vehicle number as reported, and the driver as a keyed hash.
  vehicleKey: varchar('vehicle_key', { length: 64 }),
  driverKey: varchar('driver_key', { length: 64 }),
  weather: varchar('weather', { length: 10 }).$type<'dry' | 'rain' | 'snow'>(),
  temperatureC: real('temperature_c'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  routeDateIdx: uniqueIndex('bus_trips_route_date_idx').on(table.routeId, table.tripDate),
  tripDateIdx: index('bus_trips_trip_date_idx').on(table.tripDate),
}));

/**
 * The projected arrival at the household's stop at fixed lead times, to
 * measure the projection against what happened. The actual arrival is read
 * from bus_stop_visits, not copied here.
 */
export const busEtaSnapshots = pgTable('bus_eta_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  routeId: uuid('route_id')
    .references(() => busRoutes.id, { onDelete: 'cascade' })
    .notNull(),
  tripDate: date('trip_date').notNull(),
  stopKey: varchar('stop_key', { length: 128 }).notNull(),
  horizonMin: integer('horizon_min').notNull(),
  madeAt: timestamp('made_at').notNull(),
  predictedAt: timestamp('predicted_at').notNull(),
  model: varchar('model', { length: 20 }).default('planned').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  routeDateStopHorizonIdx: uniqueIndex('bus_eta_snapshots_route_date_stop_horizon_idx')
    .on(table.routeId, table.tripDate, table.stopKey, table.horizonMin),
  tripDateIdx: index('bus_eta_snapshots_trip_date_idx').on(table.tripDate),
}));

// ─── CALENDAR NOTES ────────────────────────────────────────────────
export const calendarNotes = pgTable('calendar_notes', {
  id: uuid('id').defaultRandom().primaryKey(),
  date: date('date').notNull(),
  content: text('content').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  dateIdx: uniqueIndex('calendar_notes_date_idx').on(table.date),
}));

export const calendarNotesRelations = relations(calendarNotes, ({ one }) => ({
  creator: one(users, {
    fields: [calendarNotes.createdBy],
    references: [users.id],
  }),
}));


export const busRoutesRelations = relations(busRoutes, ({ one, many }) => ({
  user: one(users, {
    fields: [busRoutes.userId],
    references: [users.id],
  }),
  geofenceLogs: many(busGeofenceLog),
}));

export const busGeofenceLogRelations = relations(busGeofenceLog, ({ one }) => ({
  route: one(busRoutes, {
    fields: [busGeofenceLog.routeId],
    references: [busRoutes.id],
  }),
}));


export const wishItemSourcesRelations = relations(wishItemSources, ({ one, many }) => ({
  user: one(users, {
    fields: [wishItemSources.userId],
    references: [users.id],
  }),
  member: one(users, {
    fields: [wishItemSources.memberId],
    references: [users.id],
    relationName: 'wishItemSourcesMember',
  }),
  items: many(wishItems),
}));


// ─── TRAVEL MAP ────────────────────────────────────────────────────────────────

// A trip groups multiple pin stops into a single journey.
// Hub/spoke trips designate one stop as the home base (isHub=true on the pin).
// Route/loop trips draw a polyline through stops in sortOrder order.
export const travelTrips = pgTable('travel_trips', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  // How stops are connected on the map
  tripStyle: varchar('trip_style', { length: 20 }).notNull()
    .$type<'route' | 'loop' | 'hub'>(),

  status: varchar('status', { length: 20 }).notNull().default('want_to_go')
    .$type<'want_to_go' | 'been_there'>(),

  isBucketList: boolean('is_bucket_list').default(false).notNull(),

  color: varchar('color', { length: 7 }),
  emoji: varchar('emoji', { length: 10 }),

  visitedDate: date('visited_date'),
  visitedEndDate: date('visited_end_date'),
  year: integer('year'),

  memberIds: jsonb('member_ids').default([]).notNull().$type<string[]>(),
  tags: jsonb('tags').default([]).notNull().$type<string[]>(),

  sortOrder: integer('sort_order').default(0).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  yearIdx: index('travel_trips_year_idx').on(table.year),
}));


export const travelPins = pgTable('travel_pins', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  // Geographic coordinates
  latitude: decimal('latitude', { precision: 9, scale: 6 }).notNull(),
  longitude: decimal('longitude', { precision: 10, scale: 6 }).notNull(),

  // Human-readable location name (from Nominatim or manual entry)
  placeName: varchar('place_name', { length: 255 }),

  // Pin status
  status: varchar('status', { length: 20 }).notNull().default('want_to_go')
    .$type<'want_to_go' | 'been_there'>(),

  // Star flag — bucket list item (works on either status)
  isBucketList: boolean('is_bucket_list').default(false).notNull(),

  // Optional trip label (e.g. "Spring Break 2026", "Summer Family Trip 2025")
  tripLabel: varchar('trip_label', { length: 255 }),

  // Optional color override (hex). Falls back to status default.
  color: varchar('color', { length: 7 }),

  // Trip dates
  visitedDate: date('visited_date'),
  visitedEndDate: date('visited_end_date'),

  // Year for quick filtering (derived from visitedDate on creation)
  year: integer('year'),

  // Free-form tags (e.g. "Road Trip", "National Park", "Beach")
  tags: jsonb('tags').default([]).notNull()
    .$type<string[]>(),

  // Key stops within a multi-location trip (e.g. ["Kauaʻi", "Hawaiʻi Island"])
  stops: jsonb('stops').$type<string[]>().default([]).notNull(),

  // National Parks / Monuments visited at this location
  nationalParks: jsonb('national_parks').$type<string[]>().default([]).notNull(),

  // Parent pin (for NP/attraction sub-pins only); FK enforced in migration
  parentId: uuid('parent_id'),

  // Trip this stop belongs to (route/loop/hub trips); null = standalone pin
  tripId: uuid('trip_id').references(() => travelTrips.id, { onDelete: 'cascade' }),

  // True on the home-base stop in a hub-style trip
  isHub: boolean('is_hub').default(false).notNull(),

  // Pin kind: 'location' (root), 'stop' (child of parent or trip stop), 'national_park'
  pinType: varchar('pin_type', { length: 20 }).notNull().default('location')
    .$type<'location' | 'stop' | 'national_park'>(),

  // Radius in km for auto-linking photos by GPS proximity
  photoRadiusKm: decimal('photo_radius_km', { precision: 6, scale: 2 }).default('50'),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),

  sortOrder: integer('sort_order').default(0).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  yearIdx: index('travel_pins_year_idx').on(table.year),
  parentIdIdx: index('travel_pins_parent_id_idx').on(table.parentId),
  tripIdIdx: index('travel_pins_trip_id_idx').on(table.tripId),
}));


export const travelPinPhotos = pgTable('travel_pin_photos', {
  id: uuid('id').defaultRandom().primaryKey(),

  pinId: uuid('pin_id')
    .references(() => travelPins.id, { onDelete: 'cascade' })
    .notNull(),

  photoId: uuid('photo_id')
    .references(() => photos.id, { onDelete: 'cascade' })
    .notNull(),

  // Whether the user manually linked this (vs auto-linked by GPS proximity)
  linkedManually: boolean('linked_manually').default(false).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  pinPhotoUnique: uniqueIndex('travel_pin_photos_pin_photo_idx').on(table.pinId, table.photoId),
  pinIdIdx: index('travel_pin_photos_pin_id_idx').on(table.pinId),
  photoIdIdx: index('travel_pin_photos_photo_id_idx').on(table.photoId),
}));




export const travelTripsRelations = relations(travelTrips, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [travelTrips.createdBy],
    references: [users.id],
  }),
  stops: many(travelPins),
}));

export const travelPinsRelations = relations(travelPins, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [travelPins.createdBy],
    references: [users.id],
  }),
  parent: one(travelPins, {
    fields: [travelPins.parentId],
    references: [travelPins.id],
    relationName: 'childPins',
  }),
  children: many(travelPins, { relationName: 'childPins' }),
  trip: one(travelTrips, {
    fields: [travelPins.tripId],
    references: [travelTrips.id],
  }),
  pinPhotos: many(travelPinPhotos),
}));

export const travelPinPhotosRelations = relations(travelPinPhotos, ({ one }) => ({
  pin: one(travelPins, {
    fields: [travelPinPhotos.pinId],
    references: [travelPins.id],
  }),
  photo: one(photos, {
    fields: [travelPinPhotos.photoId],
    references: [photos.id],
  }),
}));

// ── Weekend Ideas ─────────────────────────────────────────────────────────────

export const weekendPlaces = pgTable('weekend_places', {
  id: uuid('id').defaultRandom().primaryKey(),

  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  latitude: decimal('latitude', { precision: 9, scale: 6 }),
  longitude: decimal('longitude', { precision: 10, scale: 6 }),
  placeName: varchar('place_name', { length: 255 }),
  address: varchar('address', { length: 500 }),
  url: varchar('url', { length: 1000 }),

  status: varchar('status', { length: 20 }).notNull().default('backlog')
    .$type<'backlog' | 'visited'>(),
  isFavorite: boolean('is_favorite').default(false).notNull(),
  rating: integer('rating'),

  notes: text('notes'),
  tags: jsonb('tags').default([]).notNull().$type<string[]>(),

  sourceProvider: varchar('source_provider', { length: 20 })
    .$type<'mapbox' | 'nominatim' | 'manual'>(),
  sourceId: varchar('source_id', { length: 100 }),

  // Denormalized from weekend_visits for fast sorting/display
  lastVisitedDate: varchar('last_visited_date', { length: 10 }),
  visitCount: integer('visit_count').default(0).notNull(),

  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  statusIdx: index('weekend_places_status_idx').on(table.status),
  favoriteIdx: index('weekend_places_favorite_idx').on(table.isFavorite),
  lastVisitedIdx: index('weekend_places_last_visited_idx').on(table.lastVisitedDate),
}));

export const weekendVisits = pgTable('weekend_visits', {
  id: uuid('id').defaultRandom().primaryKey(),

  placeId: uuid('place_id')
    .references(() => weekendPlaces.id, { onDelete: 'cascade' })
    .notNull(),
  visitedBy: uuid('visited_by').references(() => users.id, { onDelete: 'set null' }),

  visitedOn: varchar('visited_on', { length: 10 }).notNull(),
  rating: integer('rating'),
  notes: text('notes'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  placeVisitIdx: index('weekend_visits_place_id_idx').on(table.placeId, table.visitedOn),
}));

export const weekendPlacesRelations = relations(weekendPlaces, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [weekendPlaces.createdBy],
    references: [users.id],
  }),
  visits: many(weekendVisits),
}));

export const weekendVisitsRelations = relations(weekendVisits, ({ one }) => ({
  place: one(weekendPlaces, {
    fields: [weekendVisits.placeId],
    references: [weekendPlaces.id],
  }),
  visitedByUser: one(users, {
    fields: [weekendVisits.visitedBy],
    references: [users.id],
  }),
}));

