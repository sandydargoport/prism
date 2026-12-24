import { NextRequest, NextResponse } from 'next/server';
import { getDisplayAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { photos, photoSources } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getPhotoPath } from '@/lib/services/photo-storage';
import { previewOf } from '@/lib/services/photo-preview';
import { readPhotoCache, writePhotoCache } from '@/lib/services/photo-cache';
import { promises as fs } from 'fs';
import { decrypt, encrypt } from '@/lib/utils/crypto';
import { refreshAccessToken } from '@/lib/integrations/onedrive';
import { downloadImmichAsset, type ImmichShareCredentials } from '@/lib/integrations/immich';
import { logError } from '@/lib/utils/logError';

const GRAPH_API = 'https://graph.microsoft.com/v1.0';

/**
 * The types this route serves. A photo server could answer with anything,
 * and the type it sends is what the browser acts on, so only pictures and
 * videos go through. SVG is left out: it can carry script.
 */
const SERVABLE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
  'image/heic', 'image/heif', 'image/bmp',
  'video/mp4', 'video/webm', 'video/quicktime',
]);

/** The bare type (no parameters, lower case) when it may be served, else null. */
function servableType(contentType: string | null | undefined): string | null {
  const bare = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  return SERVABLE_TYPES.has(bare) ? bare : null;
}

/** A picture or video response, or a 502 when the type is not one. */
function media(body: Uint8Array, contentType: string | null | undefined, cacheControl: string): NextResponse {
  const type = servableType(contentType);
  if (!type) {
    return NextResponse.json({ error: 'The photo source answered with something that is not a photo' }, { status: 502 });
  }
  return new NextResponse(body as BodyInit, {
    headers: {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': cacheControl,
      'Content-Length': body.length.toString(),
    },
  });
}

async function getValidToken(sourceId: string): Promise<string> {
  const source = await db.query.photoSources.findFirst({
    where: eq(photoSources.id, sourceId),
  });
  if (!source?.accessToken || !source?.refreshToken) {
    throw new Error('No tokens for photo source');
  }

  if (source.tokenExpiresAt && source.tokenExpiresAt < new Date()) {
    const tokens = await refreshAccessToken(decrypt(source.refreshToken));
    await db.update(photoSources).set({
      accessToken: encrypt(tokens.access_token),
      refreshToken: tokens.refresh_token ? encrypt(tokens.refresh_token) : source.refreshToken,
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
      updatedAt: new Date(),
    }).where(eq(photoSources.id, sourceId));
    return tokens.access_token;
  }

  return decrypt(source.accessToken);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await getDisplayAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const thumb = searchParams.get('thumb') === '1' || searchParams.get('thumb') === 'true';

    // A smaller copy, for the picture in a phone's editor (#1557).
    const preview = !thumb && searchParams.get('preview') === '1';
    const send = async (buffer: Uint8Array, contentType: string | null | undefined, cacheControl: string) => {
      const type = servableType(contentType);
      if (!preview || !type) return media(buffer, contentType, cacheControl);
      const small = await previewOf({ buffer, contentType: type });
      return media(small.buffer, small.contentType, cacheControl);
    };

    const photo = await db.query.photos.findFirst({
      where: eq(photos.id, id),
    });

    if (!photo) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
    }

    // External photos: proxy through the upstream source on demand.
    if (photo.isExternal && photo.externalId) {
      const source = await db.query.photoSources.findFirst({
        where: eq(photoSources.id, photo.sourceId),
      });
      if (!source) {
        return NextResponse.json({ error: 'Source not found' }, { status: 404 });
      }

      if (source.type === 'immich') {
        // Try the local cache first; on miss, fetch from Immich and populate.
        const cached = await readPhotoCache(photo.sourceId, photo.externalId, thumb);
        if (cached) {
          return await send(cached.buffer, cached.contentType, 'private, max-age=3600');
        }

        if (!source.immichServerUrl || !source.immichShareKey) {
          return NextResponse.json(
            { error: 'Immich source missing credentials' },
            { status: 500 },
          );
        }

        const creds: ImmichShareCredentials = {
          serverUrl: source.immichServerUrl,
          shareKey: source.immichShareKey,
          password: source.immichPasswordEnc ? decrypt(source.immichPasswordEnc) : null,
          // Pass sourceId so the per-source cookie cache can short-circuit
          // the per-asset login round-trip for password-protected shares.
          sourceId: source.id,
        };

        const { buffer, contentType } = await downloadImmichAsset(
          creds,
          photo.externalId,
          { thumb },
        );

        // Only a photo is worth keeping: anything else would be served from
        // the cache next time.
        if (servableType(contentType)) {
          await writePhotoCache(photo.sourceId, photo.externalId, thumb, buffer, contentType);
        }

        return await send(buffer, contentType, 'private, max-age=3600');
      }

      // OneDrive: proxy through Graph with token refresh.
      const accessToken = await getValidToken(photo.sourceId);

      let url: string;
      if (thumb) {
        // Use OneDrive's built-in thumbnail endpoint (no download of full image)
        url = `${GRAPH_API}/me/drive/items/${photo.externalId}/thumbnails/0/medium/content`;
      } else {
        url = `${GRAPH_API}/me/drive/items/${photo.externalId}/content`;
      }

      const upstream = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'follow',
      });

      if (!upstream.ok) {
        return NextResponse.json({ error: 'Failed to fetch from OneDrive' }, { status: 502 });
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstream.headers.get('content-type') ?? photo.mimeType;

      return await send(buffer, contentType, 'private, max-age=3600');
    }

    // Local file
    const filename = thumb && photo.thumbnailPath
      ? photo.thumbnailPath
      : photo.filename;
    const filePath = getPhotoPath(filename, thumb && !!photo.thumbnailPath);

    const fileBuffer = await fs.readFile(filePath);

    return await send(fileBuffer, photo.mimeType, 'private, max-age=86400, immutable');
  } catch (error) {
    logError('Error serving photo:', error);
    return NextResponse.json({ error: 'Failed to serve photo' }, { status: 500 });
  }
}
