import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/api/withAuth';
import { db } from '@/lib/db/client';
import { users } from '@/lib/db/schema';
import { failedPinsToday } from '@/lib/auth/session';
import { logError } from '@/lib/utils/logError';

/** Past this many wrong PINs in a day, Settings > Security mentions it (#1523). */
const FAILED_PIN_NOTICE = 10;

/**
 * GET /api/auth/failed-pins
 * Members with more than FAILED_PIN_NOTICE wrong PINs over the last day, and
 * how many. Parent-only.
 */
export async function GET() {
  return withAuth(async () => {
    try {
      const members = await db.select({ id: users.id }).from(users);
      const counts = await failedPinsToday(members.map((m) => m.id));
      const over = Object.fromEntries(Object.entries(counts).filter(([, n]) => n > FAILED_PIN_NOTICE));
      return NextResponse.json({ counts: over, threshold: FAILED_PIN_NOTICE });
    } catch (error) {
      logError('Error reading failed PIN counts:', error);
      return NextResponse.json({ error: 'Failed to read failed PIN counts' }, { status: 500 });
    }
  }, { permission: 'canModifySettings' });
}
