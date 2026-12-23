'use client';

import Link from 'next/link';
import { EnterPairingCode } from '@/components/displays/EnterPairingCode';
import { PairingCode } from '@/components/displays/PairingCode';
import { usePairing } from '@/components/displays/usePairing';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useHydrated } from '@/lib/hooks/useStoredValue';

/** /pair: on a screen, its code, large; on a phone, where to type one (#1003). */
export function PairView() {
  const hydrated = useHydrated();
  const phone = useIsMobile();
  return (
    <main className="flex min-h-fill flex-col items-center justify-center gap-6 bg-background p-6">
      <h1 className="m-0 text-title font-semibold">Set up a screen</h1>
      {hydrated && (phone ? <EnterPairingCode /> : <LargeCode />)}
      <Link href="/" className="text-body underline">Back to the dashboard</Link>
    </main>
  );
}

function LargeCode() {
  const { pairing, renew } = usePairing();
  return <PairingCode pairing={pairing} renew={renew} size={240} />;
}
