/**
 * The code a screen shows while it is being set up from a phone (#1003), as
 * both sides read it. No server code here: the phone's form uses it too.
 */

/** No 0/O, 1/I/L: the code is read off a wall and typed on a phone. */
export const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PAIRING_CODE_LENGTH = 6;

/** A typed or scanned code in its stored form, or null when it cannot be one. */
export function cleanPairingCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== PAIRING_CODE_LENGTH) return null;
  return [...code].every((c) => PAIRING_ALPHABET.includes(c)) ? code : null;
}

/** "ABC DEF": two groups are easier to read across a room. */
export function spacedPairingCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}
