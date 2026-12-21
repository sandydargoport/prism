/**
 * Zod schemas for validating API request bodies.
 * Use these in API routes to ensure type-safe input.
 */

import { z } from 'zod';
import { DAYS_OF_WEEK } from '@/lib/constants/days';
import { idleBackgroundSchema } from '@/lib/idleBackground';

// COMMON SCHEMAS

/**
 * An update schema from a create schema: every field optional, and none
 * filled in when the request leaves it out. `.partial()` alone keeps each
 * field's `.default()`, so an update that never mentioned a field would write
 * the create-time default over the stored value (a chore's points back to 0,
 * a bus route's checkpoints emptied, a layout no longer the default).
 */
export function updateOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>): ReturnType<z.ZodObject<S>['partial']> {
  const undefaulted: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    if (field instanceof z.ZodDefault) undefaulted[key] = field.unwrap() as z.ZodType;
  }
  return schema.extend(undefaulted).partial() as unknown as ReturnType<z.ZodObject<S>['partial']>;
}

export const uuidSchema = z.guid();
export const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid hex color');
export const isoDateSchema = z.string().datetime();

// EVENT SCHEMAS

const eventBaseSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  description: z.string().max(5000).optional(),
  // 255 was too tight to hold what calendars actually send. Google writes the
  // whole venue block into location — name, full address, suite, sometimes
  // parking directions — and the sync path stores it unbounded, because the
  // column is `text` and sync does not go through this schema. PATCH does, so
  // any event whose location had grown past 255 could not be saved at all: the
  // form sends the existing value back untouched and validation rejected it,
  // with "Validation failed" naming no field. Ten events on one household
  // instance were uneditable that way, the longest 335 characters.
  //
  // Matches description's bound, since both are free text from an external
  // source landing in a `text` column. The limit is here to refuse absurd
  // payloads, not to second-guess a venue address.
  location: z.string().max(5000).optional(),
  startTime: isoDateSchema,
  endTime: isoDateSchema,
  allDay: z.boolean().optional().default(false),
  calendarSourceId: uuidSchema.optional(),
  recurring: z.boolean().optional().default(false),
  recurrenceRule: z.string().max(500).optional(),
  color: hexColorSchema.optional(),
  reminderMinutes: z.number().int().min(0).max(10080).optional(), // max 1 week
  createdBy: uuidSchema.optional(),
});

export const createEventSchema = eventBaseSchema.refine(
  data => new Date(data.endTime) >= new Date(data.startTime),
  {
    message: 'End time must be after start time',
    path: ['endTime'],
  }
);

export const updateEventSchema = updateOf(eventBaseSchema);

/**
 * PATCH /api/events/[id].
 *
 * PATCH semantics are not POST semantics: an absent key means "leave this
 * alone", and an explicit null means "clear it". `.partial()` can only express
 * the first, so every field a person can empty out is nullable here. Without
 * that, a cleared description had no way to reach the server at all.
 *
 * startTime and endTime are omitted on purpose. The route parses them with
 * `new Date()` and rejects NaN, which accepts more shapes than
 * `z.string().datetime()` does, and tightening that is a separate decision
 * from bounding the text fields.
 */
export const patchEventSchema = updateOf(eventBaseSchema.omit({ startTime: true, endTime: true }))
  .extend({
    description: eventBaseSchema.shape.description.unwrap().nullish(),
    location: eventBaseSchema.shape.location.unwrap().nullish(),
    recurrenceRule: eventBaseSchema.shape.recurrenceRule.unwrap().nullish(),
    color: hexColorSchema.nullish(),
    reminderMinutes: eventBaseSchema.shape.reminderMinutes.unwrap().nullish(),
    calendarSourceId: uuidSchema.nullish(),
  });

// TASK SCHEMAS

export const createTaskSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  description: z.string().max(5000).optional(),
  assignedTo: uuidSchema.optional(),
  // YYYY-MM-DD, or an ISO date-time from an older client. Checked and
  // converted by parseTaskDueInput (src/lib/utils/taskDue.ts).
  dueDate: z.string().max(40).optional().nullable(),
  // HH:mm wall-clock time on dueDate; null or absent for "any time that day".
  dueTime: z.string().max(12).optional().nullable(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  category: z.string().max(100).optional(),
  createdBy: uuidSchema.optional(),
  listId: uuidSchema.optional().nullable(),
  // How it repeats (#1495): an RRULE, checked by readRepeatInput.
  recurrenceRule: z.string().max(500).optional().nullable(),
});

export const updateTaskSchema = updateOf(createTaskSchema).extend({
  completed: z.boolean().optional(),
});

// CHORE SCHEMAS

export const choreCategoryKeySchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Invalid category').max(50);

export const createChoreCategorySchema = z.object({
  label: z.string().trim().min(1, 'Name is required').max(50),
  emoji: z.string().trim().min(1, 'Emoji is required').max(32),
});

export const updateChoreCategorySchema = z.object({
  label: z.string().trim().min(1).max(50).optional(),
  emoji: z.string().trim().min(1).max(32).optional(),
});

export const createChoreSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  description: z.string().max(5000).optional(),
  // A built-in key or a custom category's key (#841).
  category: choreCategoryKeySchema,
  assignedTo: uuidSchema.optional(),
  frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'semi-annually', 'annually', 'custom']),
  customIntervalDays: z.number().int().min(1).max(365).optional(),
  startDay: z.string().max(10).optional().nullable(),
  pointValue: z.number().int().min(0).max(1000).optional().default(0),
  requiresApproval: z.boolean().optional().default(true),
  createdBy: uuidSchema.optional(),
  // Optional initial due date/time. When omitted, server computes nextDue
  // from frequency.
  nextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)').nullable().optional(),
  nextDueTime: z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time format (HH:mm)').nullable().optional(),
  // Daily chores only (#1107); 1 is once a day.
  timesPerDay: z.number().int().min(1).max(4).optional(),
  // A reminder (#1109): saved with no points or approval, and needs a time.
  kind: z.enum(['chore', 'reminder']).optional(),
  // Who it is for, when that is a pet (#996); null clears it.
  petId: uuidSchema.nullable().optional(),
});

export const updateChoreSchema = updateOf(createChoreSchema).extend({
  enabled: z.boolean().optional(),
});

export const completeChoreSchema = z.object({
  completedBy: uuidSchema.optional(),
  /**
   * Who did it, as the member's place in the family list (#835): a signed-out
   * wall knows people only by that ordinal, as the PIN pad does.
   */
  completedByIndex: z.number().int().min(0).max(99).optional(),
  photoUrl: z.string().url().optional(),
  notes: z.string().max(1000).optional(),
}).refine((v) => v.completedBy !== undefined || v.completedByIndex !== undefined, {
  message: 'completedBy or completedByIndex is required',
});

// SHOPPING SCHEMAS

export const createShoppingListSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  description: z.string().max(1000).optional(),
  icon: z.string().max(50).optional(),
  color: hexColorSchema.optional(),
  listType: z.enum(['grocery', 'hardware', 'general', 'other']).optional(),
  sortOrder: z.number().int().optional(),
  visibleCategories: z.array(z.string().max(100)).max(200).nullable().optional(),
  // Who this list is assigned to (only they can check off items)
  // Null/undefined means anyone can check off items (family list)
  assignedTo: uuidSchema.optional(),
  createdBy: uuidSchema.optional(),
});

export const updateShoppingListSchema = updateOf(createShoppingListSchema);

export const createShoppingItemSchema = z.object({
  listId: uuidSchema,
  name: z.string().min(1, 'Name is required').max(255),
  quantity: z.number().int().positive().optional(),
  unit: z.string().max(50).optional(),
  category: z.string().max(50).optional(),
  recurring: z.boolean().optional().default(false),
  recurrenceInterval: z.enum(['weekly', 'monthly']).optional(),
  addedBy: uuidSchema.optional(),
  notes: z.string().max(500).optional(),
});

export const updateShoppingItemSchema = updateOf(createShoppingItemSchema).extend({
  checked: z.boolean().optional(),
});

// MEAL SCHEMAS

export const createMealSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  description: z.string().max(5000).optional(),
  recipe: z.string().max(20000).optional(),
  recipeUrl: z.string().url().optional(),
  recipeId: uuidSchema.optional(),
  prepTime: z.number().int().min(0).optional(),
  cookTime: z.number().int().min(0).optional(),
  servings: z.number().int().min(1).optional(),
  ingredients: z.string().max(5000).optional(),
  weekOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  dayOfWeek: z.enum(DAYS_OF_WEEK),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  // HH:mm time-of-day for time-grid placement; nullable to allow clearing.
  mealTime: z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time format (HH:mm)').nullable().optional(),
  source: z.enum(['internal', 'external']).optional().default('internal'),
  sourceId: z.string().max(255).optional(),
  createdBy: uuidSchema.optional(),
  // A repeating meal (#1572): an RRULE from the Repeat picker, counted from
  // this meal's date. Checked again on the server with readRepeatInput.
  repeat: z.string().max(500).nullable().optional(),
});

export const updateMealSchema = updateOf(createMealSchema.omit({ repeat: true })).extend({
  cookedBy: uuidSchema.nullable().optional(),
});

// MESSAGE SCHEMAS

export const createMessageSchema = z.object({
  message: z.string().min(1, 'Message is required').max(1000),
  authorId: uuidSchema,
  pinned: z.boolean().optional().default(false),
  important: z.boolean().optional().default(false),
  expiresAt: isoDateSchema.optional(),
});

export const updateMessageSchema = z.object({
  message: z.string().min(1).max(1000).optional(),
  pinned: z.boolean().optional(),
  important: z.boolean().optional(),
  expiresAt: isoDateSchema.nullable().optional(),
});

// MAINTENANCE SCHEMAS

export const createMaintenanceSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  category: z.enum(['car', 'home', 'appliance', 'yard', 'other']),
  description: z.string().max(2000).optional(),
  schedule: z.enum(['monthly', 'quarterly', 'annually', 'custom']),
  customIntervalDays: z.number().int().positive().optional(),
  nextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  assignedTo: uuidSchema.optional(),
  notes: z.string().max(2000).optional(),
  createdBy: uuidSchema.optional(),
});

export const updateMaintenanceSchema = updateOf(createMaintenanceSchema);

export const completeMaintenanceSchema = z.object({
  completedBy: uuidSchema.optional(),
  cost: z.number().positive().optional(),
  vendor: z.string().max(255).optional(),
  notes: z.string().max(2000).optional(),
});

// BIRTHDAY SCHEMAS

export const createBirthdaySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  userId: uuidSchema.optional(),
  giftIdeas: z.string().max(2000).optional(),
  sendCardDaysBefore: z.number().int().min(0).max(30).optional().default(7),
});

export const updateBirthdaySchema = updateOf(createBirthdaySchema);

// WISH ITEM SCHEMAS

export const createWishItemSchema = z.object({
  memberId: uuidSchema,
  name: z.string().min(1, 'Name is required').max(255),
  url: z.string().url().or(z.literal('')).optional(),
  notes: z.string().max(1000).optional(),
  addedBy: uuidSchema.optional(),
});

export const updateWishItemSchema = updateOf(createWishItemSchema);

// GIFT IDEA SCHEMAS

export const createGiftIdeaSchema = z.object({
  forUserId: uuidSchema,
  name: z.string().min(1, 'Name is required').max(255),
  url: z.string().url().or(z.literal('')).optional(),
  notes: z.string().max(1000).optional(),
  price: z.string().max(20).optional(),
});

export const updateGiftIdeaSchema = updateOf(createGiftIdeaSchema);

// WISH ITEM SOURCE SCHEMAS

export const createWishItemSourceSchema = z.object({
  memberId: uuidSchema,
  provider: z.string().min(1).max(50),
  externalListId: z.string().min(1).max(255),
  externalListName: z.string().max(255).optional(),
  syncEnabled: z.boolean().optional().default(true),
});

export const updateWishItemSourceSchema = z.object({
  syncEnabled: z.boolean().optional(),
  externalListName: z.string().max(255).optional(),
});

export const finalizeWishItemSourceSchema = z.object({
  memberId: uuidSchema,
  externalListId: z.string().min(1).max(255),
  externalListName: z.string().max(255).optional(),
});

// GOAL SCHEMAS

export const createGoalSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  description: z.string().max(2000).optional(),
  pointCost: z.number().int().min(1, 'Point cost must be at least 1').max(10000),
  emoji: z.string().max(10).optional(),
  priority: z.number().int().min(0).optional(),
  recurring: z.boolean().optional().default(false),
  recurrencePeriod: z.enum(['weekly', 'monthly', 'yearly']).optional(),
  active: z.boolean().optional().default(true),
  /** The children whose points fill it (#1288); null or absent means every child. */
  childIds: z.array(uuidSchema).max(50).nullable().optional(),
});

export const updateGoalSchema = updateOf(createGoalSchema);

// BUS ROUTE SCHEMAS

export const createBusRouteSchema = z.object({
  studentName: z.string().min(1, 'Student name is required').max(100),
  userId: uuidSchema.optional(),
  tripId: z.string().min(1, 'Trip ID is required').max(50),
  direction: z.enum(['AM', 'PM']),
  label: z.string().min(1, 'Label is required').max(255),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}$/, 'Must be HH:mm format'),
  activeDays: z.array(z.number().int().min(0).max(6)).max(7).optional().default([1, 2, 3, 4, 5]),
  checkpoints: z.array(z.object({
    name: z.string().min(1).max(255),
    sortOrder: z.number().int().min(0),
  })).max(100).optional().default([]),
  stopName: z.string().max(255).optional(),
  schoolName: z.string().max(255).optional(),
  // Minutes to walk to the stop, for the leave-by line (#900).
  walkMinutes: z.number().int().min(0).max(60).optional().default(0),
  enabled: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).optional().default(0),
  // Which live provider track is this route's (see bus-live-ingest.ts).
  liveMatch: z.object({
    provider: z.string().min(1).max(50),
    label: z.string().max(100).optional(),
    direction: z.enum(['AM', 'PM']).optional(),
  }).nullable().optional(),
});

export const updateBusRouteSchema = updateOf(createBusRouteSchema);

// CALENDAR NOTE SCHEMAS

export const upsertCalendarNoteSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  content: z.string().max(10000),
});

export const calendarNotesQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
});

// API TOKEN SCHEMAS

/**
 * Known token scopes. `*` grants full account access (the legacy default).
 * `voice` is restricted to the `/api/v1/voice/*` namespace. `bus:ingest`
 * only lets a live position provider post to /api/bus-tracking/live/ingest.
 * A token without `*` is refused everywhere except the endpoints that name
 * its scope, and reads Display routes as the display does. New scopes should
 * be added here AND named by `withAuth({ tokenScope: ... })` on the endpoints
 * they cover.
 */
export const TOKEN_SCOPES = ['*', 'voice', 'bus:ingest'] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

export const createApiTokenSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  scopes: z
    .array(z.enum(TOKEN_SCOPES))
    .min(1, 'At least one scope is required')
    .optional()
    .default(['*']),
});

// VOICE API SCHEMAS

export const voiceShoppingAddSchema = z.object({
  item: z.string().min(1, 'Item name is required').max(255),
  list: z.string().min(1).max(100).optional(),
  quantity: z.number().int().positive().optional(),
  unit: z.string().min(1).max(50).optional(),
});

export const voiceChoreCompleteSchema = z.object({
  chore: z.string().min(1, 'Chore name is required').max(255),
  assignee: z.string().min(1).max(100).optional(),
});

export const voiceMessagePostSchema = z.object({
  message: z.string().min(1, 'Message is required').max(2000),
});

// LAYOUT SCHEMAS

const widgetConfigSchema = z.object({
  i: z.string(),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1),
  h: z.number().int().min(1),
  visible: z.boolean().optional().default(true),
  backgroundColor: z.string().optional(),
  backgroundOpacity: z.number().min(0).max(1).optional(),
  outlineColor: z.string().optional(),
  outlineOpacity: z.number().min(0).max(1).optional(),
  textColor: z.string().optional(),
  textOpacity: z.number().min(0).max(1).optional(),
  textScale: z.number().min(0.5).max(3).optional(),
  gridLineOpacity: z.number().min(0).max(1).optional(),
  cellBackgroundColor: z.string().optional(),
  cellBackgroundOpacity: z.number().min(0).max(1).optional(),
  showWhenIdle: z.boolean().optional(),
  hideWhenEmpty: z.boolean().optional(),
  hideOnSmallScreen: z.boolean().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

/** How a dashboard is drawn (#907). */
export const LAYOUT_VIEWS = ['grid', 'today'] as const;
export type LayoutView = (typeof LAYOUT_VIEWS)[number];

export const createLayoutSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  slug: z.string().max(100).regex(/^[a-z0-9-]+$/).optional(),
  isDefault: z.boolean().optional().default(false),
  widgets: z.array(widgetConfigSchema).min(1, 'At least one widget is required').max(200),
  screensaverWidgets: z.array(widgetConfigSchema).max(200).nullable().optional(),
  // No default here: a new dashboard gets the column's, an update leaves it.
  idleBackground: idleBackgroundSchema.optional(),
  orientation: z.enum(['landscape', 'portrait']).optional().default('landscape'),
  fontScale: z.number().int().min(50).max(200).nullable().optional(),
  // No default here either: a new dashboard gets the column's, an update leaves it (#907).
  view: z.enum(LAYOUT_VIEWS).optional(),
  createdBy: uuidSchema.optional(),
});

export const updateLayoutSchema = updateOf(createLayoutSchema);

// HELPER FUNCTION

/**
 * Validates request body and returns parsed data or error response
 */
export function validateRequest<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { success: true; data: T } | { success: false; error: z.ZodError } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}
