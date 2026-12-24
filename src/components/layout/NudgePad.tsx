'use client';

/**
 * Moving and sizing a widget with buttons (#1536), on a phone, where the
 * picture of the screen is too small to drag on. Each press is one cell of
 * the grid; holding a button repeats it.
 */
import * as React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronsDownUp, ChevronsLeftRight, ChevronsRightLeft, ChevronsUpDown, type LucideIcon,
} from 'lucide-react';
import { useLatestRef } from '@/lib/hooks/useLatestRef';
import type { Nudge } from './arrangement';

const BUTTONS: Array<{ id: Nudge; label: string; Icon: LucideIcon }> = [
  { id: 'left', label: 'Left', Icon: ArrowLeft },
  { id: 'right', label: 'Right', Icon: ArrowRight },
  { id: 'up', label: 'Up', Icon: ArrowUp },
  { id: 'down', label: 'Down', Icon: ArrowDown },
  { id: 'narrower', label: 'Narrower', Icon: ChevronsRightLeft },
  { id: 'wider', label: 'Wider', Icon: ChevronsLeftRight },
  { id: 'shorter', label: 'Shorter', Icon: ChevronsDownUp },
  { id: 'taller', label: 'Taller', Icon: ChevronsUpDown },
];

/** Held this long, a button starts to repeat, then steps this often (ms). */
const HOLD_MS = 400;
const REPEAT_MS = 90;

export function NudgePad({ name, can, onNudge }: {
  /** The widget's name, for a screen reader. */
  name: string;
  /** Whether it can go further that way. */
  can: (nudge: Nudge) => boolean;
  onNudge: (nudge: Nudge) => void;
}) {
  // The repeat outlives the render it starts in.
  const latest = useLatestRef({ can, onNudge });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The click a hold ends with is not one more step.
  const repeated = useRef(false);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const start = (id: Nudge) => {
    stop();
    repeated.current = false;
    const again = () => {
      if (!latest.current.can(id)) { stop(); return; }
      repeated.current = true;
      latest.current.onNudge(id);
      timer.current = setTimeout(again, REPEAT_MS);
    };
    timer.current = setTimeout(again, HOLD_MS);
  };

  return (
    <div role="group" aria-label={`Move and size ${name}`} className="grid grid-cols-4 gap-1.5" data-nudge-pad>
      {BUTTONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          disabled={!can(id)}
          onPointerDown={() => start(id)}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // A key press has no detail, and is always a step.
            if (repeated.current && e.detail !== 0) { repeated.current = false; return; }
            onNudge(id);
          }}
          className="flex min-h-[56px] min-w-0 touch-manipulation select-none flex-col items-center justify-center gap-1 rounded-xl border border-border bg-background text-caption font-medium transition-colors active:bg-accent disabled:opacity-40 [-webkit-touch-callout:none]"
          data-nudge={id}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}
