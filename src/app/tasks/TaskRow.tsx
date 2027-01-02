'use client';

import { StatusPill } from '@/components/ui/StatusPill';
import { format, formatDistanceToNow } from 'date-fns';
import { CalendarDays, Settings, Trash2 } from 'lucide-react';
import { UserAvatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { Task } from '@/types';
import { dueLocalDate, isTaskOverdue } from '@/lib/utils/taskDue';
import { calendarDaysBetween } from '@/lib/utils/zonedDate';
import { useDisplayToday } from '@/components/providers';
import { TaskCheckbox } from '@/components/tasks/TaskCheckbox';
import { useTapCompletesTask } from '@/lib/hooks/useTapCompletesTask';

export function TaskRow({
  task,
  onToggle,
  onEdit,
  onDelete,
  showAvatar = false,
  showList = false,
  taskLists = [],
  nested = false,
}: {
  task: Task;
  onToggle: () => void;
  onEdit: () => void;
  /** Omitted where a row is not deletable; the button is then not rendered. */
  onDelete?: () => void;
  showAvatar?: boolean;
  showList?: boolean;
  taskLists?: Array<{ id: string; name: string; color?: string | null }>;
  /** A subtask, drawn indented under its parent (#1200). */
  nested?: boolean;
}) {
  const { today, timeZone } = useDisplayToday();
  const { tapCompletes } = useTapCompletesTask();
  const dueDate = task.dueDate ? dueLocalDate(task.dueDate, task.dueTime) : null;
  const isOverdue = !task.completed && isTaskOverdue(task, new Date(), timeZone);
  // Calendar days, not 24-hour spans: a task due tomorrow morning is "tomorrow".
  const daysUntil = task.dueDate ? calendarDaysBetween(today, task.dueDate) : null;
  const taskList = showList ? taskLists.find(l => l.id === (task as typeof task & { listId?: string }).listId) : null;

  return (
    <div
      className={cn(
        'p-2 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors',
        nested && 'ml-6',
        task.completed ? 'opacity-60 bg-success/10 border-success/30' : '',
        isOverdue ? 'border-destructive/50 bg-destructive/10' : !task.completed ? 'border-border' : ''
      )}
      onClick={tapCompletes ? onToggle : onEdit}
      data-subtask={nested || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 flex-1 min-w-0">
          {!tapCompletes && <TaskCheckbox task={task} onToggle={onToggle} />}
          {showAvatar && task.assignedTo && (
            <UserAvatar name={task.assignedTo.name} color={task.assignedTo.color} size="sm" className="h-5 w-5 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <p className={cn(
              'font-medium text-sm truncate',
              task.completed && 'line-through text-muted-foreground'
            )}>
              {task.title}
            </p>
            {(dueDate || taskList) && !task.completed && (
              <div className="flex items-center gap-2 mt-0.5">
                {dueDate && (
                  <div className={cn(
                    'flex items-center gap-1 text-xs',
                    'text-muted-foreground'
                  )}>
                    <CalendarDays className="h-3 w-3" />
                    {isOverdue ? (
                      <StatusPill tone="danger">Due {formatDistanceToNow(dueDate, { addSuffix: true })}</StatusPill>
                    ) : daysUntil === 0 ? (
                      <span>Due today</span>
                    ) : daysUntil === 1 ? (
                      <span>Due tomorrow</span>
                    ) : (
                      <span>Due {format(dueDate, 'MMM d')}</span>
                    )}
                  </div>
                )}
                {taskList && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: taskList.color || '#6B7280' }} />
                    <span>{taskList.name}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {task.priority === 'high' && (
            <Badge variant="destructive" className="text-xs">!</Badge>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 opacity-50 hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            aria-label="Edit task"
          >
            <Settings className="h-3 w-3" />
          </Button>
          {onDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 opacity-50 hover:opacity-100 hover:text-destructive"
              onClick={(e) => {
                // The row itself completes or opens the task, so a delete tap
                // must not also do that on its way out.
                e.stopPropagation();
                onDelete();
              }}
              aria-label="Delete task"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
