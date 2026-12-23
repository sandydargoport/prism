'use client';

import { useSyncExternalStore } from 'react';
import { useAuth } from '@/components/providers';
import { useCalmIdle } from '@/components/screensaver/calmMode';
import { Button } from '@/components/ui/button';
import { isNamedScreen } from '@/lib/displays/namedScreen';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useStoredString, writeStored } from '@/lib/hooks/useStoredValue';
import { PairingCode } from './PairingCode';
import { usePairing } from './usePairing';

/** This browser was told it is not a wall screen; the card stays away for good. */
export const NOT_A_SCREEN_KEY = 'prism:not-a-screen';

const never = () => () => {};
/** Unnamed, and a window of its own: not a frame in the editor or in Home Assistant. */
const couldBeScreen = () => !isNamedScreen() && window.self === window.top;

/**
 * On the dashboard of a device that is not set up as a screen (#1003): the
 * code to set it up from a phone. A laptop has no name either, so it shows
 * only where nobody is signed in, never on a phone, and one tap puts it away.
 */
export function PairScreenCard() {
  const { activeUser, sessionChecked } = useAuth();
  const phone = useIsMobile();
  const candidate = useSyncExternalStore(never, couldBeScreen, () => false);
  const dismissed = useStoredString(NOT_A_SCREEN_KEY) === '1';
  if (!candidate || dismissed || phone || !sessionChecked || activeUser) return null;
  return <Card />;
}

function Card() {
  const { pairing, renew } = usePairing();
  const idle = useCalmIdle();
  // Idle, a live code stays up for the phone; an expired one leaves the screen.
  if (pairing.status === 'none' || (idle && pairing.status === 'expired')) return null;
  return (
    <section
      aria-label="Set up this screen"
      className="fixed bottom-24 right-4 z-30 flex w-60 flex-col items-center gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-lg"
      data-pair-screen-card
      data-takes-taps
    >
      <h2 className="m-0 text-body font-semibold">Is this a wall screen?</h2>
      <PairingCode pairing={pairing} renew={renew} size={128} />
      {pairing.status !== 'claimed' && (
        <Button size="sm" variant="ghost" onClick={() => writeStored(NOT_A_SCREEN_KEY, '1')}>
          Not a wall screen
        </Button>
      )}
    </section>
  );
}
