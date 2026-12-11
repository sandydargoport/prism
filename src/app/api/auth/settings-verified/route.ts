import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { anyParentHasPin, settingsGateOpen } from '@/lib/auth/settingsAuth';
import { logError } from '@/lib/utils/logError';

export async function GET() {
  try {
    const pinRequired = await anyParentHasPin();

    const sessionToken = (await cookies()).get('prism_session')?.value;
    // The same rule the server applies to Settings writes (#1529).
    const verified = pinRequired ? await settingsGateOpen(sessionToken) : false;
    return NextResponse.json({ verified, pinRequired });
  } catch (error) {
    logError('Error checking settings verification:', error);
    // Fail closed. A failure to read the household must never be reported as
    // "no PIN is needed here".
    return NextResponse.json({ verified: false, pinRequired: true });
  }
}
