import { NextResponse } from 'next/server';
import { getDisplayAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { settings } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { logError } from '@/lib/utils/logError';
import { decrypt, isEncrypted } from '@/lib/utils/crypto';
import { wifiQrString, type WifiNetwork } from '@/lib/wifiQr';

/**
 * GET /api/settings/wifi/qr: the network name and the finished QR text, for
 * the WiFi widget on a wall display nobody is signed in to. A phone that
 * scans the code joins the network, so the screen already shows what this
 * returns; the password is never sent as a field of its own.
 */
export async function GET() {
  const auth = await getDisplayAuth();
  if (!auth) return NextResponse.json({ ssid: null, qrString: null });

  try {
    const [row] = await db.select().from(settings).where(eq(settings.key, 'wifiConfig')).limit(1);
    const raw = row?.value as WifiNetwork | null | undefined;
    if (!raw?.ssid) return NextResponse.json({ ssid: null, qrString: null });
    const password = raw.password && isEncrypted(raw.password) ? decrypt(raw.password) : raw.password ?? '';
    return NextResponse.json({ ssid: raw.ssid, qrString: wifiQrString({ ...raw, password }) });
  } catch (error) {
    logError('Error fetching WiFi QR:', error);
    return NextResponse.json({ error: 'Failed to fetch WiFi QR' }, { status: 500 });
  }
}
