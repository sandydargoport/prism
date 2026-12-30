/**
 *
 * Wraps all application providers in a single client component.
 * This is needed because the root layout is a Server Component.
 *
 */

'use client';

// First: in the frame of a phone editing a screen, storage is swapped before anything reads it (#1153).
import '@/lib/displays/remoteEdit';
import { trackLastPointer } from '@/lib/input/lastPointer';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { ThemeProvider } from './ThemeProvider';
import type { DefaultMode } from '@/lib/looks';
import { LocaleProvider } from './LocaleProvider';
import { AuthProvider } from './AuthProvider';
import { FamilyProvider } from './FamilyProvider';
import { GlobalInputProvider } from '@/lib/hooks/useGlobalInput';
import { TimeFormatProvider } from './TimeFormatProvider';
import { DisplayHeartbeat } from '@/components/displays/DisplayHeartbeat';
import { FullScreen } from '@/components/displays/FullScreen';
import { KeepScreenOn } from '@/components/displays/KeepScreenOn';
import { AppLaunch } from './AppLaunch';
import { ServiceWorker } from './ServiceWorker';

// simple-keyboard accesses browser globals at module load — must be client-only
const VirtualKeyboard = dynamic(
  () => import('@/components/input/VirtualKeyboard').then(m => m.VirtualKeyboard),
  { ssr: false },
);
const KeyboardToggleButton = dynamic(
  () => import('@/components/input/KeyboardToggleButton').then(m => m.KeyboardToggleButton),
  { ssr: false },
);

interface ProvidersProps {
  children: React.ReactNode;
  /** The household default light or dark mode, read on the server (#808). */
  defaultMode?: DefaultMode;
}

/**
 * PROVIDERS COMPONENT
 * Wraps the application with all necessary providers.
 * AuthProvider must be inside ThemeProvider since QuickPinModal uses styled components.
 */
// Where taps land, from app start, so a sheet can open on that side (#908).
trackLastPointer();

export function Providers({ children, defaultMode = 'system' }: ProvidersProps) {
  // No defaultTheme override here. It was 'light' to mask the flash before the
  // stored preference loaded, which also meant a stored 'system' setting was
  // ignored on first render. The blocking script in the root layout now sets
  // the class before paint, so the mask is no longer needed. The household
  // default (Night look) applies only where a display never chose.
  return (
    <ThemeProvider defaultTheme={defaultMode}>
      <LocaleProvider>
        <FamilyProvider>
          <AuthProvider>
            <TimeFormatProvider>
              <GlobalInputProvider>
                {children}
                <VirtualKeyboard />
                <KeyboardToggleButton />
                <DisplayHeartbeat />
                <ServiceWorker />
                <AppLaunch />
                <FullScreen />
                <KeepScreenOn />
              </GlobalInputProvider>
            </TimeFormatProvider>
          </AuthProvider>
        </FamilyProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
