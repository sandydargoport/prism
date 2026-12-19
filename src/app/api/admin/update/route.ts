import { NextResponse } from 'next/server';
import { requireAuth, requireRole } from '@/lib/auth';
import { APP_VERSION } from '@/lib/constants';
import { getUpdateMode, readUpdateState, requestUpdate } from '@/lib/services/selfUpdate';

/** How this install updates, and how the last update went (#1584). */
export async function GET() {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const [mode, status] = await Promise.all([getUpdateMode(), readUpdateState()]);
  return NextResponse.json({ version: APP_VERSION, mode, status });
}

/** Update now: a parent asks the host's watcher to run the update. */
export async function POST() {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const forbidden = requireRole(auth, 'canModifySettings');
  if (forbidden) return forbidden;
  try {
    const result = await requestUpdate();
    if (result === 'unavailable') {
      return NextResponse.json({ error: 'This install cannot update from here' }, { status: 409 });
    }
    if (result === 'busy') {
      return NextResponse.json({ error: 'An update is already under way' }, { status: 409 });
    }
    return NextResponse.json({ status: await readUpdateState() }, { status: 202 });
  } catch (err) {
    console.error('Failed to request an update:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not ask for the update' }, { status: 500 });
  }
}
