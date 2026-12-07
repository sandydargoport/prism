'use client';

import { KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { TOUCH_DRAG_DELAY_MS, TOUCH_DRAG_TOLERANCE_PX } from './useLongPressDrag';

/**
 * The calendar's drag sensors (#1493). A mouse drags after moving 5px. A
 * finger drags only after resting, with the app's long-press gate, so a swipe
 * that starts on a meal, chore or task scrolls the page instead. The rows
 * leave panning to the browser (touch-action: manipulation): a PointerSensor
 * needs touch-action: none, which stopped every swipe that began on one.
 */
export function useCalendarDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: TOUCH_DRAG_DELAY_MS, tolerance: TOUCH_DRAG_TOLERANCE_PX } }),
    useSensor(KeyboardSensor),
  );
}
