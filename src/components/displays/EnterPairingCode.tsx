'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cleanPairingCode } from '@/lib/displays/pairingCode';

/** For a phone that cannot scan: type the code the new screen shows (#1003). */
export function EnterPairingCode() {
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const code = cleanPairingCode(typed);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => { e.preventDefault(); if (code) router.push(`/pair/${code}`); }}
      data-enter-pairing-code
    >
      <Input
        aria-label="Code on the new screen"
        placeholder="ABC DEF"
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={8}
        className="w-36 uppercase"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      <Button type="submit" disabled={!code}>Set up</Button>
    </form>
  );
}
