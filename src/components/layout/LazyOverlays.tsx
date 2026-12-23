'use client';

import dynamic from 'next/dynamic';
import { useIdleLogout } from '@/lib/hooks/useIdleLogout';
import { DeviceChecklist } from '@/components/displays/DeviceChecklist';
import { useIsMobile } from '@/lib/hooks/useIsMobile';

const Screensaver = dynamic(
  () => import('@/components/screensaver/Screensaver').then(m => ({ default: m.Screensaver })),
  { ssr: false }
);
const AwayModeOverlay = dynamic(
  () => import('@/components/away-mode/AwayModeOverlay').then(m => ({ default: m.AwayModeOverlay })),
  { ssr: false }
);
const BabysitterModeOverlay = dynamic(
  () => import('@/components/babysitter-mode/BabysitterModeOverlay').then(m => ({ default: m.BabysitterModeOverlay })),
  { ssr: false }
);
const AttentionPanel = dynamic(
  () => import('@/components/attention/AttentionPanel').then(m => ({ default: m.AttentionPanel })),
  { ssr: false }
);

export function LazyOverlays() {
  // Mounted here because this component is already in the root layout, so the
  // check runs on every page rather than only on the dashboard.
  useIdleLogout();
  // No screensaver on a phone (#1036): the phone dims and locks itself.
  const phone = useIsMobile();

  return (
    <>
      <DeviceChecklist />
      <BabysitterModeOverlay />
      <AwayModeOverlay />
      {!phone && <Screensaver />}
      {/* After the screensaver: same layer, so its notices show over it. */}
      <AttentionPanel />
    </>
  );
}
