/**
 * Setting up a screen from a phone (#1003).
 *
 * The screen asks for a code and keeps a secret in an httpOnly cookie; the
 * code is what it shows. A parent claims the code from a phone, which creates
 * the `displays` row, and the screen, asking with its secret, is told which
 * row it now is. The code alone therefore never gives a browser an identity:
 * only the browser that asked for it can collect the result.
 *
 * Held in Redis, where the expiry is the store's own:
 *   display-pair:code:<code>  the pairing a code belongs to, taken once
 *   display-pair:wait:<id>    that pairing's state; <id> is the secret's hash
 */
import { createHash, randomBytes, randomInt } from 'crypto';
import { getRedisClient } from '@/lib/cache/getRedisClient';
import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH } from './pairingCode';

export const PAIRING_COOKIE = 'prism_pairing';
export const PAIRING_TTL_SECONDS = 10 * 60;
/** Outlives the code, so a claim in its last second is still collected. */
export const PAIRING_COOKIE_SECONDS = 2 * PAIRING_TTL_SECONDS;

const codeKey = (code: string) => `display-pair:code:${code}`;
const waitKey = (id: string) => `display-pair:wait:${id}`;
const idOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

type Claimed = { displayId: string; trustedId: string | null };
type Pairing = { code: string } | Claimed;

export type PairingState =
  | { status: 'waiting'; code: string; expiresIn: number }
  | ({ status: 'claimed' } & Claimed)
  | { status: 'expired' };

export class PairingUnavailable extends Error {}

async function store() {
  const redis = await getRedisClient();
  if (!redis) throw new PairingUnavailable('The pairing store cannot be reached');
  return redis;
}

function newCode(): string {
  return Array.from({ length: PAIRING_CODE_LENGTH }, () => PAIRING_ALPHABET[randomInt(PAIRING_ALPHABET.length)]).join('');
}

/** A new code, and the secret of the browser that asked for it. */
export async function startPairing(): Promise<{ code: string; secret: string; expiresIn: number }> {
  const redis = await store();
  const secret = randomBytes(32).toString('hex');
  const id = idOf(secret);
  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    // Never over a code another screen is showing.
    const free = await redis.set(codeKey(code), id, { EX: PAIRING_TTL_SECONDS, NX: true });
    if (!free) continue;
    await redis.setEx(waitKey(id), PAIRING_TTL_SECONDS, JSON.stringify({ code }));
    return { code, secret, expiresIn: PAIRING_TTL_SECONDS };
  }
  throw new PairingUnavailable('No free pairing code');
}

/** Where the pairing of the browser holding `secret` has got to. */
export async function pairingState(secret: string | undefined): Promise<PairingState> {
  if (!secret) return { status: 'expired' };
  const redis = await store();
  const key = waitKey(idOf(secret));
  const raw = await redis.get(key);
  if (!raw) return { status: 'expired' };
  const pairing = JSON.parse(raw) as Pairing;
  if ('displayId' in pairing) return { status: 'claimed', ...pairing };
  return { status: 'waiting', code: pairing.code, expiresIn: Math.max(0, await redis.ttl(key)) };
}

/**
 * Take a code: the pairing it belongs to, or null when it has expired or was
 * used. Reading and deleting are one step, so two phones cannot both have it.
 */
export async function takeCode(code: string): Promise<string | null> {
  return (await store()).getDel(codeKey(code));
}

/** Tell the waiting screen which display it now is. */
export async function finishPairing(id: string, claimed: Claimed): Promise<void> {
  await (await store()).setEx(waitKey(id), PAIRING_COOKIE_SECONDS, JSON.stringify(claimed));
}
