/**
 *
 * Re-exports all authentication-related components from a single entry point.
 *
 * USAGE:
 *   import { QuickPinModal, type QuickPinMember } from '@/components/auth';
 *
 */

// Quick PIN Modal — the app's login + action-authentication surface.
export { QuickPinModal } from './QuickPinModal';
export type { QuickPinModalProps, QuickPinMember } from './QuickPinModal';

// The PIN pad and its dots, shared by every PIN screen (#1196).
export { NumberPad, type PadSize } from './NumberPad';
export { PinDisplay } from './PinDisplay';

// Shown by the PIN screens when the browser will not keep a session (#1641).
export { CookiesBlockedNotice } from './CookiesBlockedNotice';
