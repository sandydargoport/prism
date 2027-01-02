'use client';

import { Checkbox } from '@/components/ui/checkbox';
import type { Task } from '@/types';

/**
 * The box that completes a task where a tap on the rest of it does not (#1705).
 * Its border is the color of whoever the task is for. It takes taps a little
 * outside its edge, 44 px in all, so a finger finds it.
 */
export function TaskCheckbox({ task, onToggle }: { task: Task; onToggle: () => void }) {
  return (
    <Checkbox
      checked={!!task.completed}
      onCheckedChange={onToggle}
      // The row around it opens the task, so a tap here must not do that too.
      onClick={(e) => e.stopPropagation()}
      aria-label={`Complete ${task.title}`}
      className="relative after:absolute after:-inset-3 after:content-['']"
      style={task.assignedTo ? { borderColor: task.assignedTo.color } : undefined}
    />
  );
}
