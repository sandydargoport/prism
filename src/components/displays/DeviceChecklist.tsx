'use client';

import Link from 'next/link';
import { useCalmIdle } from '@/components/screensaver/calmMode';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useStoredString, writeStored } from '@/lib/hooks/useStoredValue';

/** '1' while the checklist is up on this screen. Kept until Done, so a restart part-way through does not lose it. */
const DEVICE_CHECKLIST_KEY = 'prism:device-checklist';

/** Put the checklist up, once a screen is set up from a phone. */
export function openDeviceChecklist(): void {
  writeStored(DEVICE_CHECKLIST_KEY, '1');
}

const STEPS: Array<{ do: string; how: string }> = [
  { do: 'Keep the screen awake', how: 'Set its display sleep to Never, or on https turn on Keep the screen on in the editor. Prism darkens the screen itself when idle.' },
  { do: 'Pin Prism', how: 'Use kiosk mode, app pinning or Guided Access, so a stray tap cannot leave it.' },
  { do: 'Use a charger that keeps up', how: 'Plugged in and showing Prism, the battery should not go down.' },
  { do: 'Set brightness to about half', how: 'Easier on the eyes and on the panel.' },
];

/**
 * The list itself: what to set on the device, which a web page cannot do for
 * it. Also behind Device checklist in the editor's Screen tab, where it stays
 * to hand; the full notes are in Help.
 */
export function DeviceSteps() {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-2 pl-5" data-device-steps>
      {STEPS.map((step) => (
        <li key={step.do} className="text-body">
          {step.do}
          <span className="block text-caption text-muted-foreground">{step.how}</span>
        </li>
      ))}
    </ol>
  );
}

/** The list over the dashboard of a screen just set up from a phone (#1003), until Done. */
export function DeviceChecklist() {
  const open = useStoredString(DEVICE_CHECKLIST_KEY) === '1';
  const phone = useIsMobile();
  const idle = useCalmIdle();
  if (!open || phone || idle) return null;
  return (
    <section
      aria-label="Device checklist"
      className="fixed bottom-24 right-4 z-30 flex max-h-[calc(100dvh-7rem)] w-80 flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-lg"
      data-device-checklist
      data-takes-taps
    >
      <h2 className="m-0 text-body font-semibold">Now set up the device</h2>
      <DeviceSteps />
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" asChild><Link href="/help?section=screens">How to do each</Link></Button>
        <Button onClick={() => writeStored(DEVICE_CHECKLIST_KEY, null)}>Done</Button>
      </div>
    </section>
  );
}
