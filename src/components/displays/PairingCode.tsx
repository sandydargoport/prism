'use client';

import QRCode from 'react-qr-code';
import { Button } from '@/components/ui/button';
import { spacedPairingCode } from '@/lib/displays/pairingCode';
import type { Pairing } from './usePairing';

/** An address only this device itself can open, so a QR code of it is no use to a phone. */
function onlyThisDevice(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');
}

/** The QR code and the short code a screen shows while it waits for a phone (#1003). */
export function PairingCode({ pairing, renew, size }: { pairing: Pairing; renew: () => void; size: number }) {
  if (pairing.status === 'none') return null;
  if (pairing.status === 'claimed') return <p role="status" className="m-0 text-body">Setting up this screen...</p>;
  if (pairing.status === 'expired') {
    return (
      <div className="flex flex-col items-center gap-2" data-pairing-expired>
        <p className="m-0 text-caption text-muted-foreground">The code has expired.</p>
        <Button size="sm" onClick={renew}>Show a new code</Button>
      </div>
    );
  }
  const { origin, hostname } = window.location;
  const scannable = !onlyThisDevice(hostname);
  return (
    <div className="flex flex-col items-center gap-2 text-center" data-pairing-code={pairing.code}>
      {scannable && (
        <div className="rounded-lg bg-white p-3" data-pairing-qr>
          <QRCode value={`${origin}/pair/${pairing.code}`} size={size} />
        </div>
      )}
      <p className="m-0 text-caption">
        {scannable ? 'Scan with your phone to set up this screen, or enter' : 'On your phone, open Prism and enter'} this
        code in Settings &gt; Screens:
      </p>
      <p className="m-0 whitespace-nowrap font-mono text-title font-semibold tracking-widest">{spacedPairingCode(pairing.code)}</p>
    </div>
  );
}
