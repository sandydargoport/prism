import { NextRequest, NextResponse } from 'next/server';
import { INVALID, badFilter, boolFilter, idFilter, intParam, oneOfFilter } from '@/lib/cache/listFilters';
import { getDisplayAuth } from '@/lib/auth';
import { withAuth } from '@/lib/api/withAuth';
import { db } from '@/lib/db/client';
import { tasks, users } from '@/lib/db/schema';
import { eq, desc, asc, and, lte, gte, sql } from 'drizzle-orm';
import { formatTaskRow } from '@/lib/utils/formatters';
import { createTaskSchema } from '@/lib/validations';
import { getCached } from '@/lib/cache/redis';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logActivity } from '@/lib/services/auditLog';
import { logError } from '@/lib/utils/logError';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { parseTaskDueInput } from '@/lib/utils/taskDue';
import { readRepeatInput } from '@/lib/utils/taskRepeat';
import { parseDateOnly, todayKey } from '@/lib/utils/zonedDate';

/**
 * A dueBefore/dueAfter bound as a date key. Takes YYYY-MM-DD, or an ISO
 * date-time from an older client, read as its date in the household zone.
 */
function dueBoundKey(value: string, timeZone: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseDateOnly(value);
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : todayKey(timeZone, instant);
}


export async function GET(request: NextRequest) {
  const auth = await getDisplayAuth();
  if (!auth) {
    return NextResponse.json({ tasks: [], total: 0, limit: 50, offset: 0 });
  }

  try {
    const { searchParams } = new URL(request.url);
    // Each filter is checked before it reaches the cache key (#1535).
    const userId = idFilter(searchParams.get('userId'));
    if (userId === INVALID) return badFilter('userId');
    const completed = boolFilter(searchParams.get('completed'));
    if (completed === INVALID) return badFilter('completed');
    const priority = oneOfFilter(searchParams.get('priority'), ['high', 'medium', 'low'] as const);
    if (priority === INVALID) return badFilter('priority');
    const dueBefore = searchParams.get('dueBefore');
    const dueAfter = searchParams.get('dueAfter');
    const limit = intParam(searchParams.get('limit'), 50, 1, 100);
    const offset = intParam(searchParams.get('offset'), 0, 0, 100000);
    const sort = oneOfFilter(searchParams.get('sort'), ['dueDate', 'priority', 'createdAt', 'title'] as const);
    if (sort === INVALID) return badFilter('sort');
    const order = oneOfFilter(searchParams.get('order'), ['asc', 'desc'] as const);
    if (order === INVALID) return badFilter('order');

    const timeZone = dueBefore || dueAfter ? await getHouseholdTimezone() : null;
    const dueBeforeKey = dueBefore && timeZone ? dueBoundKey(dueBefore, timeZone) : null;
    const dueAfterKey = dueAfter && timeZone ? dueBoundKey(dueAfter, timeZone) : null;
    if ((dueBefore && !dueBeforeKey) || (dueAfter && !dueAfterKey)) {
      return NextResponse.json(
        { error: 'dueBefore and dueAfter must be YYYY-MM-DD dates' },
        { status: 400 }
      );
    }

    const cacheKey = `tasks:${userId ?? 'all'}:${completed ?? 'any'}:${priority ?? 'any'}:${dueBeforeKey ?? ''}:${dueAfterKey ?? ''}:${sort ?? 'dueDate'}:${order ?? 'asc'}:${limit}:${offset}`;

    const result = await getCached(cacheKey, async () => {
      const conditions = [];

      if (userId) {
        conditions.push(eq(tasks.assignedTo, userId));
      }

      if (completed !== null) {
        conditions.push(eq(tasks.completed, completed));
      }

      if (priority) {
        conditions.push(eq(tasks.priority, priority));
      }

      if (dueBeforeKey) {
        conditions.push(lte(tasks.dueDate, dueBeforeKey));
      }

      if (dueAfterKey) {
        conditions.push(gte(tasks.dueDate, dueAfterKey));
      }

      const getSortColumn = () => {
        switch (sort) {
          case 'dueDate': return tasks.dueDate;
          case 'priority': return tasks.priority;
          case 'createdAt': return tasks.createdAt;
          case 'title': return tasks.title;
          default: return tasks.dueDate;
        }
      };

      const sortFn = order === 'desc' ? desc : asc;

      const results = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          dueTime: tasks.dueTime,
          priority: tasks.priority,
          category: tasks.category,
          completed: tasks.completed,
          completedAt: tasks.completedAt,
          recurrenceRule: tasks.recurrenceRule,
          listId: tasks.listId,
          parentId: tasks.parentId,
          taskSourceId: tasks.taskSourceId,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
          assignedUserId: users.id,
          assignedUserName: users.name,
          assignedUserColor: users.color,
          assignedUserAvatar: users.avatarUrl,
        })
        .from(tasks)
        .leftJoin(users, eq(tasks.assignedTo, users.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        // Incomplete tasks first, then the requested sort, then newest-first as a
        // stable tiebreaker. Without this, a household with >limit tasks (e.g. many
        // with no due date) would have its newest/active tasks sorted past the row
        // limit and silently dropped from the fetch — they'd never appear in the
        // list. The client re-sorts for display, so this only affects which rows
        // are fetched, not their on-screen order.
        .orderBy(
          asc(tasks.completed),
          sortFn(getSortColumn()),
          // Same day: timed tasks in time order, then date-only ones.
          ...(getSortColumn() === tasks.dueDate ? [sortFn(tasks.dueTime)] : []),
          desc(tasks.createdAt),
        )
        .limit(limit)
        .offset(offset);

      const formattedTasks = results.map((row) => formatTaskRow(row));

      const countResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(tasks)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        tasks: formattedTasks,
        total: Number(countResult[0]?.count ?? 0),
        limit,
        offset,
      };
    }, 60);

    return NextResponse.json(result);
  } catch (error) {
    logError('Error fetching tasks:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tasks' },
      { status: 500 }
    );
  }
}


export async function POST(request: NextRequest) {
  return withAuth(async (auth) => {
    try {
      const body = await request.json();

      const parsed = createTaskSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
          { status: 400 }
        );
      }

      const data = parsed.data;

      const dueInput = parseTaskDueInput(data, await getHouseholdTimezone());
      if (!dueInput.ok) {
        return NextResponse.json({ error: dueInput.error }, { status: 400 });
      }
      const recurrenceRule = data.recurrenceRule === undefined ? null : readRepeatInput(data.recurrenceRule);
      if (recurrenceRule === undefined) {
        return NextResponse.json({ error: 'recurrenceRule must be a repeat rule (RRULE) or null' }, { status: 400 });
      }
      const dueDate = dueInput.due.dueDate ?? null;
      const dueTime = dueInput.due.dueTime ?? null;
      if (dueTime && !dueDate) {
        return NextResponse.json({ error: 'dueTime needs a dueDate' }, { status: 400 });
      }

      const [newTask] = await db
        .insert(tasks)
        .values({
          title: data.title.trim(),
          description: data.description?.trim() || null,
          assignedTo: data.assignedTo || null,
          dueDate,
          dueTime,
          priority: data.priority || null,
          category: data.category?.trim() || null,
          createdBy: data.createdBy || auth.userId,
          listId: data.listId || null,
          recurrenceRule,
          completed: false,
        })
        .returning();

      if (!newTask) {
        return NextResponse.json(
          { error: 'Failed to create task' },
          { status: 500 }
        );
      }

      // Fetch the complete task with user data
      const [taskWithUser] = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          dueTime: tasks.dueTime,
          priority: tasks.priority,
          category: tasks.category,
          completed: tasks.completed,
          completedAt: tasks.completedAt,
          recurrenceRule: tasks.recurrenceRule,
          listId: tasks.listId,
          parentId: tasks.parentId,
          taskSourceId: tasks.taskSourceId,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
          assignedUserId: users.id,
          assignedUserName: users.name,
          assignedUserColor: users.color,
          assignedUserAvatar: users.avatarUrl,
        })
        .from(tasks)
        .leftJoin(users, eq(tasks.assignedTo, users.id))
        .where(eq(tasks.id, newTask.id));

      if (!taskWithUser) {
        return NextResponse.json(
          { error: 'Task created but could not be retrieved' },
          { status: 500 }
        );
      }

      await invalidateEntity('tasks');

      logActivity({
        userId: auth.userId,
        action: 'create',
        entityType: 'task',
        entityId: newTask.id,
        summary: `Created task: ${data.title.trim()}`,
      });

      return NextResponse.json(formatTaskRow(taskWithUser), { status: 201 });
    } catch (error) {
      logError('Error creating task:', error);
      return NextResponse.json(
        { error: 'Failed to create task' },
        { status: 500 }
      );
    }
  }, { rateLimit: { feature: 'tasks', limit: 30, windowSeconds: 60 } });
}
