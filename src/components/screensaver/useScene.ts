'use client';

import { useEffect, useRef, useState } from 'react';
import { pickShuffle } from '@/lib/ambient';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { needsLocation, withoutDashboard, type IdleBackground } from '@/lib/idleBackground';
import { backgroundOf, nightOpacity, shufflePool, type ScreenDay } from '@/lib/screenDay';
import type { IdleSource } from '@/lib/idleBackground';
import { nightRule, screenStateAt, type Scene } from '@/lib/throughTheDay';
import type { CanvasToggles } from '@/lib/canvasScene';
import { useSkyLocation } from './useIdleBackground';
import { useDashboardShown } from './calmMode';
import { useScreenDay } from './useScreenDay';

/**
 * What the wall shows idle: the screen's own day (#1345), whichever dashboard
 * is up, a switch's included. A page with no dashboard to show (any other
 * page, or the phone layout) shows photos in its place.
 */
export function useWallBackground(): { background: IdleBackground; dimLevel: number } {
  const { day } = useScreenDay();
  const shown = useDashboardShown();
  const own = backgroundOf(day);
  return { background: shown ? own : withoutDashboard(own), dimLevel: nightOpacity(day) };
}

/**
 * The scene on the wall now (#1344), from `screenStateAt`: what the
 * screensaver draws, the warm ink and the dim.
 *
 * The looks, the night rule and how much darker are the screen's own day
 * (useWallBackground), not the dashboard's.
 *
 * The time is taken again whenever the screen goes idle or wakes, and each
 * minute while it is idle, so a screen left idle through the evening changes
 * over at dusk without being touched.
 */
export function useWallScene({ idle, away, sitter, editing = false }: {
  idle: boolean;
  away: boolean;
  sitter: boolean;
  /** A dashboard is being edited on this page (useEditing, #1342). */
  editing?: boolean;
}): Scene & { lat: number; lon: number; eclipse?: ReturnType<typeof useSkyLocation>['eclipse'] } {
  const { background, dimLevel } = useWallBackground();
  const { lat, lon, eclipse } = useSkyLocation(needsLocation(background));
  const resting = idle && !away && !sitter && !editing;
  const [now, setNow] = useState(() => new Date());
  // The screensaver stays mounted all day, so the time it last looked is
  // stale by the moment it comes up.
  useResetOn(resting, () => setNow(new Date()));
  useEffect(() => {
    if (!resting) return;
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [resting]);
  const scene = screenStateAt({
    idle, away, sitter, editing, background, at: { now, lat, lon }, dimLevel,
  });
  const look = useShuffled(scene.look, scene.state, useScreenDay().day);
  return { ...scene, look, lat, lon, eclipse };
}

/**
 * Shuffle (#1113) made concrete: one of the screen's list for the time of
 * day, picked afresh each time the screen goes idle or day turns to night,
 * never the one it showed last. Any other look passes through.
 */
export function useShuffled(look: IdleSource, state: Scene['state'], day: Pick<ScreenDay, 'shuffle'>): IdleSource {
  const last = useRef<IdleSource | null>(null);
  const [picked, setPicked] = useState<IdleSource | null>(null);
  const key = look === 'shuffle' ? `${state}:${shufflePool(day, state === 'night').join(',')}` : null;
  useResetOn(key, () => {
    if (!key) return setPicked(null);
    const next = pickShuffle(shufflePool(day, state === 'night'), last.current);
    last.current = next;
    setPicked(next);
  });
  if (look !== 'shuffle') return look;
  // Until the effect has picked, the first render shows the first in the list.
  return picked ?? shufflePool(day, state === 'night')[0]!;
}

/**
 * The scene the dashboard draws (#1344), from `screenStateAt`: Glance's
 * night veil, whether its parts fade, and in the editor the scene the canvas
 * draws (#1348).
 *
 * In the editor the canvas's two toggles, In use | Idle and Day | Night,
 * give idle and night outright, so all four states can be seen at any time
 * of day; the rest are the wall's own inputs: the screen's day as the editor
 * has it (which may not be saved yet) and how much darker it goes at night.
 * Otherwise it is night by the screen's rule, rechecked each minute.
 * `clockNight` is that night now, whatever the toggles say, for Day | Night
 * to start from.
 */
export function usePreviewScene({ preview, calmIdle, background }: {
  /** In the editor, the canvas's toggles; null when not editing. */
  preview: CanvasToggles | null;
  /** The wall is showing this dashboard as its own idle screen. */
  calmIdle: boolean;
  background: IdleBackground;
}): Scene & { clockNight: boolean; lat: number; lon: number; eclipse?: ReturnType<typeof useSkyLocation>['eclipse'] } {
  const { lat, lon, eclipse } = useSkyLocation(nightRule(background).by === 'sun' || needsLocation(background));
  const { day } = useScreenDay();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const dimLevel = nightOpacity(day);
  const live = screenStateAt({ idle: calmIdle, background, at: { now, lat, lon }, dimLevel });
  const scene = preview
    ? screenStateAt({ idle: preview.idle, background, at: { night: preview.night }, dimLevel })
    : live;
  return { ...scene, clockNight: live.night, lat, lon, eclipse };
}
