'use client';

/**
 * "Set up this screen", on the phone that scanned a new screen's code
 * (#1003): its name and its dashboard. The screen itself becomes it within a
 * few seconds; nothing is typed on the wall.
 */
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { SettingsPinPrompt } from '@/app/settings/SettingsPinGate';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cleanPairingCode, spacedPairingCode } from '@/lib/displays/pairingCode';
import { useFetchOnMount } from '@/lib/hooks/useFetchOnMount';
import { useLayouts } from '@/lib/hooks/useLayouts';

const NAME_MAX = 60;

export function ClaimScreen({ code: raw }: { code: string }) {
  const code = cleanPairingCode(raw);
  const { activeUser, requireAuth } = useAuth();
  const signIn = useCallback(
    () => requireAuth('Set up this screen', 'A parent sets up a screen', { parentsOnly: true }),
    [requireAuth],
  );
  return (
    <main className="mx-auto flex min-h-fill w-full max-w-md flex-col justify-center gap-5 bg-background p-6">
      <h1 className="m-0 text-title font-semibold">Set up this screen</h1>
      {!code ? (
        <p role="alert" className="m-0 text-body">That is not a code a screen shows. Scan the code on the screen again.</p>
      ) : !activeUser ? (
        <SignInFirst signIn={signIn} />
      ) : activeUser.role !== 'parent' ? (
        <p role="alert" className="m-0 text-body">Only a parent can set up a screen.</p>
      ) : (
        <ClaimForm code={code} />
      )}
    </main>
  );
}

/** Asks at once, and leaves a button for whoever closed the PIN box. */
function SignInFirst({ signIn }: { signIn: () => Promise<unknown> }) {
  // Once, on opening: `signIn` changes identity as the session check finishes.
  const [ask] = useState(() => signIn);
  useFetchOnMount(ask);
  return (
    <>
      <p className="m-0 text-body text-muted-foreground">Sign in as a parent to go on.</p>
      <Button onClick={() => void signIn()}>Sign in</Button>
    </>
  );
}

function ClaimForm({ code }: { code: string }) {
  const { layouts } = useLayouts();
  const [name, setName] = useState('');
  const [dashboardId, setDashboardId] = useState('');
  const [wall, setWall] = useState(false);
  const [trust, setTrust] = useState(true);
  const [askPin, setAskPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // With the sign-in wall on, a screen nobody trusted shows only the sign-in page.
  const loadWall = useCallback(async () => {
    const res = await fetch('/api/settings').catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    setWall(data?.settings?.security?.authWall?.enabled === true);
  }, []);
  useFetchOnMount(loadWall);

  const claim = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch('/api/displays/pair/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, name, dashboardId: dashboardId || null, trust: wall && trust }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) setDone(data.display.name);
      else if (data?.settingsPinRequired) setAskPin(true);
      else setProblem(data?.error ?? 'That did not work. Try again.');
    } catch {
      setProblem('That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <>
        <p role="status" className="m-0 text-body" data-screen-claimed>
          {done} is set up. The screen shows its dashboard in a few seconds.
        </p>
        <Button asChild><Link href="/settings?section=displays">Open Settings &gt; Screens</Link></Button>
      </>
    );
  }
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void claim(); }}>
      <p className="m-0 text-body text-muted-foreground">
        Go on only if the screen in front of you shows <strong className="whitespace-nowrap">{spacedPairingCode(code)}</strong>.
      </p>
      <label className="flex flex-col gap-1.5 text-body font-medium">
        Name
        <Input placeholder="Kitchen" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1.5 text-body font-medium">
        Dashboard
        <select
          className="min-h-11 rounded-md border border-input bg-background px-3 text-body font-normal"
          value={dashboardId}
          onChange={(e) => setDashboardId(e.target.value)}
        >
          <option value="">Same as new screens</option>
          {layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      {wall && (
        <label className="flex items-center gap-2 text-body">
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
          Trust it, so it stays readable without anyone signing in
        </label>
      )}
      {problem && <p role="alert" className="m-0 text-body text-destructive">{problem}</p>}
      <Button type="submit" disabled={busy || !name.trim()}>Set up this screen</Button>
      {askPin && (
        <SettingsPinPrompt
          onVerified={() => { setAskPin(false); void claim(); }}
          onDismiss={() => setAskPin(false)}
        />
      )}
    </form>
  );
}
