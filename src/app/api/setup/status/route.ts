import { NextResponse } from 'next/server';
import { isSetupComplete, setupStateUnknown } from '@/lib/setup';

export async function GET() {
  // "Complete" requires both the marker AND at least one family member —
  // a marker with zero users is a locked-out install, so it reports as
  // incomplete and routes the app back to /setup (see isSetupComplete).
  // A database that cannot be read is a 503, not "incomplete": that answer
  // would send a working household to the setup wizard (#1529).
  try {
    const complete = await isSetupComplete();
    return NextResponse.json({ complete });
  } catch {
    return setupStateUnknown();
  }
}
