/**
 * Repeating tasks (#1495): ticking one makes the next, unticking takes back a
 * next one nobody has touched. See src/lib/utils/taskRepeat.ts for the date.
 */

import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { tasks } from '@/lib/db/schema';
import { nextRepeat } from '@/lib/utils/taskRepeat';

/**
 * After a repeating task is ticked on `todayKey`, add the next one: the same
 * task due on the rule's next date. Nothing when it does not repeat, its rule
 * has ended, or a next one already exists (ticked, unticked, ticked again).
 */
export async function addNextRepeat(taskId: string, todayKey: string): Promise<void> {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId));
  if (!task?.recurrenceRule) return;
  const [existing] = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.repeatOfId, taskId)).limit(1);
  if (existing) return;
  const next = nextRepeat(task.recurrenceRule, task.dueDate, todayKey);
  if (!next) return;
  const now = new Date();
  await db.insert(tasks).values({
    title: task.title,
    description: task.description,
    listId: task.listId,
    parentId: task.parentId,
    assignedTo: task.assignedTo,
    dueDate: next.dueDate,
    dueTime: task.dueTime,
    priority: task.priority,
    category: task.category,
    recurrenceRule: next.rule,
    repeatOfId: task.id,
    createdBy: task.createdBy,
    // Equal stamps mark it untouched, so an untick can take it back.
    createdAt: now,
    updatedAt: now,
  });
}

/** After a repeating task is unticked, remove the next one it made, if nobody has touched it. */
export async function takeBackNextRepeat(taskId: string): Promise<void> {
  await db.delete(tasks).where(and(
    eq(tasks.repeatOfId, taskId),
    eq(tasks.completed, false),
    sql`${tasks.updatedAt} = ${tasks.createdAt}`,
  ));
}
