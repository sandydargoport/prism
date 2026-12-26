'use client';

import * as React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useFetchOnMount } from '@/lib/hooks/useFetchOnMount';
import { reloadFresh } from '@/lib/utils/reloadFresh';

type UpdateInfo = {
  version: string;
  mode: 'ha' | 'container' | 'watcher' | 'manual';
  status: { state: 'idle' | 'requested' | 'running' | 'done' | 'failed'; finishedAt?: string };
};

/** How often the card checks on an update under way. The app restarts during it. */
export const UPDATE_POLL_MS = 5000;

const UPDATE_CONTAINER = `docker pull ghcr.io/sandydargoport/prism:all-in-one
docker stop prism
docker rm prism`;

/**
 * Settings > About: update this install (#1584). A Docker install with the
 * host watcher gets Update now; one without it gets the command to run; a
 * Home Assistant add-on is sent to Home Assistant's own Update button, and
 * the one-container install gets the commands that replace it.
 */
export function UpdateCard() {
  const [info, setInfo] = React.useState<UpdateInfo | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // The version this page was loaded with; a newer one from the server means the update landed.
  const [loadedVersion, setLoadedVersion] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/admin/update');
      if (!res.ok) return;
      const next: UpdateInfo = await res.json();
      setLoadedVersion((v) => v ?? next.version);
      setInfo(next);
    } catch {
      /* the app is restarting during an update; the next poll catches up */
    }
  }, []);

  useFetchOnMount(load);

  const busy = info?.status.state === 'requested' || info?.status.state === 'running';
  React.useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, UPDATE_POLL_MS);
    return () => clearInterval(t);
  }, [busy, load]);

  const start = async () => {
    setConfirming(false);
    setError(null);
    try {
      const res = await fetch('/api/admin/update', { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? 'Could not start the update.');
      }
    } catch {
      setError('Could not start the update.');
    }
    await load();
  };

  if (!info) return null;
  const updated = loadedVersion !== null && info.version !== loadedVersion;

  return (
    <Card data-update-card={info.mode}>
      <CardHeader>
        <CardTitle>Update Prism</CardTitle>
        <CardDescription>This install runs version {info.version}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {info.mode === 'ha' && (
          <p data-update-ha>
            Prism updates through Home Assistant: <strong>Settings &gt; Add-ons &gt; Prism &gt; Update</strong>. Turn on{' '}
            <strong>Auto update</strong> on that page and Prism updates on its own.
          </p>
        )}

        {info.mode === 'container' && (
          <div className="space-y-2" data-update-container>
            <p>Run this on the computer Prism runs on, then the same command you installed Prism with:</p>
            <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs">{UPDATE_CONTAINER}</pre>
            <p className="text-muted-foreground">
              Your data stays, because it is in the volume and not in the container. If a hosting service runs Prism for
              you, it updates Prism itself.
            </p>
          </div>
        )}

        {info.mode === 'manual' && (
          <div className="space-y-2" data-update-manual>
            <p>Run this in the prism folder on the computer Prism runs on:</p>
            <pre className="rounded-md bg-muted px-3 py-2 font-mono text-xs">./scripts/update.sh</pre>
            <p className="text-muted-foreground">
              To update from here instead, run <span className="font-mono">sudo ./scripts/install-updater.sh</span> there
              once. It needs a Linux computer with systemd.
            </p>
          </div>
        )}

        {info.mode === 'watcher' && (
          <div className="space-y-2" data-update-watcher>
            {updated ? (
              <div className="flex items-center justify-between gap-3">
                <p>Updated to version {info.version}. Reload to use it.</p>
                <Button size="sm" onClick={() => void reloadFresh()}>Reload</Button>
              </div>
            ) : busy ? (
              <p data-update-busy>
                {info.status.state === 'requested'
                  ? 'Starting the update...'
                  : 'Updating. Prism restarts on its own in a few minutes, and this page catches up.'}
              </p>
            ) : confirming ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto">Prism goes offline for a few minutes while it rebuilds.</p>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
                <Button size="sm" onClick={start} data-update-confirm>Update</Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-muted-foreground">
                  {info.status.state === 'failed'
                    ? 'The last update failed. Its output is in data/update/last.log in the prism folder.'
                    : 'Pulls the latest version and restarts Prism. Your data stays.'}
                </p>
                <Button size="sm" onClick={() => setConfirming(true)} data-update-now>Update now</Button>
              </div>
            )}
            {error && <p className="text-destructive">{error}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
