import { sql } from 'drizzle-orm';
import { photoSources } from '@/lib/db/schema';

/**
 * The columns a photo source is returned with, by the list route and by an
 * update. Tokens and secrets stay on the server (#1535).
 */
export function photoSourceColumns() {
  return {
    id: photoSources.id,
    type: photoSources.type,
    name: photoSources.name,
    priority: photoSources.priority,
    onedriveFolderId: photoSources.onedriveFolderId,
    enabled: photoSources.enabled,
    lastSynced: photoSources.lastSynced,
    syncErrors: photoSources.syncErrors,
    createdAt: photoSources.createdAt,
    photoCount: sql<number>`(SELECT count(*)::int FROM photos WHERE photos.source_id = photo_sources.id)`,
  };
}
