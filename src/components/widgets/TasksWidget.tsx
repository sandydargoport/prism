/**
 *
 * Displays a list of tasks/to-dos for the family.
 * Shows tasks organized by person or priority.
 *
 * FEATURES:
 * - List of upcoming tasks with checkboxes
 * - Color-coded by assigned family member
 * - Priority indicators (high, medium, low)
 * - Due date display
 * - Quick add task button
 * - Filter by person
 *
 * INTERACTION:
 * - Tap a task to mark it complete, or, with the household's setting off,
 *   tap its checkbox to complete it and the rest of it to open it (#1705)
 * - Swipe to delete (future)
 *
 * USAGE:
 *   <TasksWidget />
 *   <TasksWidget userId="user1" />
 *   <TasksWidget showCompleted={false} />
 *
 */

'use client';

import { StatusPill } from '@/components/ui/StatusPill';
import * as React from 'react';
import { useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { CheckSquare, Plus, AlertCircle, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { WidgetContainer, WidgetEmpty } from './WidgetContainer';
import { Button, Badge, UserAvatar } from '@/components/ui';
import { compareTaskDue, dueLocalDate, isTaskOverdue } from '@/lib/utils/taskDue';


/**
 * TASK TYPE
 * Represents a single task item.
 */
// Task type imported from shared types
import type { Task } from '@/types';
import { addDaysToKey } from '@/lib/utils/zonedDate';
import { useDisplayToday } from '@/components/providers';
import { withSubtasks } from '@/lib/tasks/subtasks';
import { TaskCheckbox } from '@/components/tasks/TaskCheckbox';
import { useTapCompletesTask } from '@/lib/hooks/useTapCompletesTask';
export type { Task };


/**
 * TASKS WIDGET PROPS
 */
export interface TasksWidgetProps {
  /** Tasks to display (if provided externally) */
  tasks?: Task[];
  /** Filter tasks by user ID */
  userId?: string;
  /** Show completed tasks */
  showCompleted?: boolean;
  /** Maximum number of tasks to show */
  maxTasks?: number;
  /** Loading state */
  loading?: boolean;
  /** Error message */
  error?: string | null;
  /** Callback when task is toggled */
  onTaskToggle?: (taskId: string, completed: boolean) => void;
  /** Callback when add button is clicked */
  onAddClick?: () => void;
  /** Callback when a task row is clicked (opens edit modal). */
  onTaskClick?: (task: Task) => void;
  /** URL for the full tasks page (makes title clickable) */
  titleHref?: string;
  /** Additional CSS classes */
  className?: string;
}


/**
 * TASKS WIDGET COMPONENT
 * Displays a list of tasks with completion checkboxes.
 *
 * @example Basic usage
 * <TasksWidget />
 *
 * @example Filter by user
 * <TasksWidget userId="user1" />
 *
 * @example With callbacks
 * <TasksWidget
 *   onTaskToggle={(id, done) => updateTask(id, done)}
 *   onAddClick={() => openAddTaskDialog()}
 * />
 */
export const TasksWidget = React.memo(function TasksWidget({
  tasks: externalTasks,
  userId,
  showCompleted = false,
  maxTasks = 8,
  loading = false,
  error = null,
  onTaskToggle,
  onAddClick,
  onTaskClick,
  titleHref,
  className,
}: TasksWidgetProps) {
  const allTasks = externalTasks || [];
  const { today, timeZone } = useDisplayToday();

  // Overdue open tasks first, so the cap never hides them behind tasks that
  // are not due yet (#1445); then priority; then due, with undated tasks last.
  const { filteredTasks, displayTasks } = useMemo(() => {
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    const now = new Date();
    let filtered = allTasks;
    if (userId) filtered = filtered.filter((t) => t.assignedTo?.id === userId);
    if (!showCompleted) filtered = filtered.filter((t) => !t.completed);
    const overdue = new Set(
      filtered.filter((t) => !t.completed && isTaskOverdue(t, now, timeZone)).map((t) => t.id),
    );
    filtered = [...filtered].sort((a, b) => {
      const late = (overdue.has(a.id) ? 0 : 1) - (overdue.has(b.id) ? 0 : 1);
      if (late !== 0) return late;
      const diff = (priorityOrder[a.priority] ?? 1) - (priorityOrder[b.priority] ?? 1);
      if (diff !== 0) return diff;
      return compareTaskDue(a, b);
    });
    return { filteredTasks: filtered, displayTasks: filtered.slice(0, maxTasks) };
    // `today` re-sorts when the day turns, so yesterday's tasks move up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTasks, userId, showCompleted, maxTasks, today, timeZone]);

  // Handle toggle - calls external handler which manages auth
  // No optimistic update since auth might be cancelled
  const handleToggle = useCallback((taskId: string, currentCompleted: boolean) => {
    const newCompleted = !currentCompleted;
    // Call external handler - it will handle auth and refresh
    onTaskToggle?.(taskId, newCompleted);
  }, [onTaskToggle]);

  return (
    <WidgetContainer
      title="Tasks"
      titleHref={titleHref}
      icon={<CheckSquare className="h-4 w-4" />}
      size="medium"
      loading={loading}
      error={error}
      actions={
        onAddClick && (
          <Button
            size="icon"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onAddClick();
            }}
            className="h-8 w-8"
            aria-label="Add task"
          >
            <Plus className="h-4 w-4" />
          </Button>
        )
      }
      className={className}
    >
      {displayTasks.length === 0 ? (
        <WidgetEmpty
          icon={<CheckSquare className="h-8 w-8" />}
          message="No tasks for today"
          action={
            onAddClick && (
              <Button size="sm" variant="outline" onClick={onAddClick}>
                Add Task
              </Button>
            )
          }
        />
      ) : (
        <div className="overflow-auto h-full -mr-2 pr-2">
          <div className="space-y-2">
            {withSubtasks(displayTasks).map(({ task, nested }) => (
              <TaskItem
                key={task.id}
                task={task}
                nested={nested}
                completed={task.completed || false}
                onToggle={() => handleToggle(task.id, task.completed || false)}
                canToggle={!!onTaskToggle}
                onEdit={onTaskClick ? () => onTaskClick(task) : undefined}
              />
            ))}
          </div>

          {/* Show count of remaining tasks */}
          {filteredTasks.length > maxTasks && (
            <div className="mt-3 text-center text-xs text-muted-foreground">
              +{filteredTasks.length - maxTasks} more tasks
            </div>
          )}
        </div>
      )}
    </WidgetContainer>
  );
});


/**
 * TASK ITEM
 * A single task row: tap anywhere on it to cross it off, pencil to edit. With
 * the household's setting off (#1705), a checkbox crosses it off and a tap
 * anywhere else opens it.
 */
function TaskItem({
  task,
  completed,
  onToggle,
  canToggle,
  onEdit,
  nested = false,
}: {
  task: Task;
  completed: boolean;
  onToggle: () => void;
  /** False where nothing can be ticked, such as the photo frame. */
  canToggle: boolean;
  onEdit?: () => void;
  /** A subtask, drawn indented under its parent (#1200). */
  nested?: boolean;
}) {
  // Format due date
  // Re-renders at the display zone's midnight, so "Today" and "Tomorrow" move
  // on with the date.
  const { today, timeZone } = useDisplayToday();
  const { tapCompletes } = useTapCompletesTask();
  const dueDateDisplay = task.dueDate ? formatDueDate(task.dueDate, today) : null;

  // Check if overdue
  const isOverdue = isTaskOverdue(task, new Date(), timeZone) && !completed;

  // The whole row is the tap target and a tap crosses the task off, as the
  // Tasks page and recipe ingredients do. Editing is the pencil. With the
  // setting off the checkbox and the pencil are the controls, for a keyboard
  // too, and the row is only a larger target for opening the task.
  return (
    <div
      {...(tapCompletes ? {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': completed,
        onClick: onToggle,
        onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onToggle(); } },
      } : { onClick: onEdit })}
      data-subtask={nested || undefined}
      className={cn(
        'flex items-start gap-3 p-2 rounded-lg select-none',
        (tapCompletes || onEdit) && 'cursor-pointer',
        nested && 'ml-5',
        'hover:bg-accent/50 transition-colors',
        'touch-action-manipulation',
        completed && 'opacity-60'
      )}
    >
      {/* Who it is for, in their colour, where the checkbox border used to show it. */}
      {!tapCompletes && canToggle ? <TaskCheckbox task={task} onToggle={onToggle} /> : (
        <span
          aria-hidden
          data-keep-bg
          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/50"
          style={task.assignedTo ? { backgroundColor: task.assignedTo.color } : undefined}
        />
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {/* Title */}
          <span
            className={cn(
              'text-sm font-medium truncate',
              completed && 'line-through text-muted-foreground'
            )}
          >
            {task.title}
          </span>

          {/* Priority badge */}
          {task.priority === 'high' && (
            <Badge variant="destructive" className="text-3xs px-1.5 py-0">
              High
            </Badge>
          )}
        </div>

        {/* Metadata row */}
        <div className="flex items-center gap-2 mt-0.5">
          {/* Assigned to */}
          {task.assignedTo && (
            <div className="flex items-center gap-1">
              <UserAvatar
                name={task.assignedTo.name}
                color={task.assignedTo.color}
                imageUrl={task.assignedTo.avatarUrl}
                size="sm"
                className="h-6 w-6 text-4xs"
              />
              <span className="text-xs text-muted-foreground">
                {task.assignedTo.name}
              </span>
            </div>
          )}

          {/* Due date */}
          {dueDateDisplay && (
            isOverdue ? (
              <StatusPill tone="danger" icon={<AlertCircle aria-hidden className="h-3 w-3 shrink-0" />}>
                {dueDateDisplay}
              </StatusPill>
            ) : (
              <span className="text-xs text-muted-foreground">{dueDateDisplay}</span>
            )
          )}
        </div>
      </div>

      {onEdit && (
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 shrink-0 text-muted-foreground opacity-60 hover:opacity-100"
          // The row crosses the task off or opens it, so the pencil must not also do that.
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Edit task"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}


/**
 * FORMAT DUE DATE
 * Formats a due date in a human-friendly way.
 */
function formatDueDate(dueDate: string, today: string): string {
  if (dueDate === today) return 'Today';
  if (dueDate === addDaysToKey(today, 1)) return 'Tomorrow';
  const date = dueLocalDate(dueDate);
  if (dueDate < today) return format(date, 'MMM d'); // Overdue
  return format(date, 'EEE, MMM d'); // e.g., "Mon, Jan 21"
}


