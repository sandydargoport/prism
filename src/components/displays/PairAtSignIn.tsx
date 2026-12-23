'use client';

import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { PairingCode } from './PairingCode';
import { usePairing } from './usePairing';

/**
 * Beside the sign-in box when the sign-in wall is on (#1003): a new screen
 * gets no further than this page, so its code is here. Above the box's own
 * backdrop, which covers the page.
 */
export function PairAtSignIn() {
  // Below 768px wide this is the phone doing the setting up.
  return useIsMobile() ? null : <Panel />;
}

function Panel() {
  const { pairing, renew } = usePairing();
  if (pairing.status === 'none') return null;
  return (
    <section
      aria-label="Set up this screen"
      className="fixed bottom-3 right-3 z-10002 w-52 rounded-2xl bg-card p-3 text-card-foreground shadow-lg"
      data-pair-at-sign-in
    >
      <PairingCode pairing={pairing} renew={renew} size={112} />
    </section>
  );
}
