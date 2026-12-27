'use client';

import * as React from 'react';
import { useState, useCallback } from 'react';
import { ImageIcon, Upload, Star, Play, X, CheckSquare, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { usePhotos } from '@/lib/hooks/usePhotos';
import type { PhotoOrientation } from '@/lib/hooks/usePhotos';
import { PhotoGallery } from '@/components/photos/PhotoGallery';
import { PhotoUpload } from '@/components/photos/PhotoUpload';
import { PhotoLightbox } from '@/components/photos/PhotoLightbox';
import { SlideshowCore } from '@/components/photos/SlideshowCore';
import { PageWrapper, SubpageHeader, FilterBar, FilterDropdown } from '@/components/layout';
import { useAutoOrientationSetting } from '@/components/layout/WallpaperBackground';
import { useAuth } from '@/components/providers';
import { EmptyState } from '@/components/ui/empty-state';
import { useConfirmDialog } from '@/lib/hooks/useConfirmDialog';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/use-toast';

const PAGE_SIZE = 50;

const ORIENTATION_OPTIONS = [
  { value: 'landscape', label: 'Landscape' },
  { value: 'portrait', label: 'Portrait' },
  { value: 'square', label: 'Square' },
];

const USAGE_OPTIONS = [
  { value: 'wallpaper', label: 'Wallpaper' },
  { value: 'gallery', label: 'Gallery' },
  { value: 'screensaver', label: 'Photo frame' },
];

export function PhotosView() {
  const { requireAuth } = useAuth();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [galleryMode, setGalleryMode] = useState(false);
  const { enabled: autoOrientationEnabled } = useAutoOrientationSetting();
  const { confirm, dialogProps } = useConfirmDialog();
  // Bulk select + delete is a desktop/web-app affordance; it's too much for the
  // lightweight mobile/PWA toolbar, so it's hidden there.
  const isMobile = useIsMobile();

  // Multi-select "remove from Prism" mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const handleUploadWithAuth = async () => {
    const user = await requireAuth('Upload Photo', 'Please log in to upload photos');
    if (!user) return;
    setShowUpload(!showUpload);
  };

  // Filter state
  const [orientationFilters, setOrientationFilters] = useState<Set<string>>(new Set());
  const [usageFilters, setUsageFilters] = useState<Set<string>>(new Set());
  const [favoriteFilter, setFavoriteFilter] = useState<boolean | undefined>(undefined);
  const [belowHdFilter, setBelowHdFilter] = useState(false);

  // Every filter is applied on the server (#1613), so pages and "Select all"
  // cover the whole filtered library.
  const orientationParam = [...orientationFilters].sort().join(',') || undefined;
  const usageParam = [...usageFilters].sort().join(',') || undefined;
  const [page, setPageState] = useState(0);
  // A new page starts at its top, not where the page numbers were (#1613).
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const setPage = useCallback((p: number) => {
    setPageState(p);
    scrollRef.current?.scrollTo?.({ top: 0 });
  }, []);
  const filterKey = `${orientationParam}|${usageParam}|${favoriteFilter}|${belowHdFilter}`;
  useResetOn(filterKey, () => setPage(0));

  const { photos, loading, error, total, refresh, updateUsage } =
    usePhotos({
      sort: 'chronological',
      limit: PAGE_SIZE,
      page,
      favorite: favoriteFilter,
      belowHd: belowHdFilter,
      orientation: orientationParam as PhotoOrientation | undefined,
      usage: usageParam,
    });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const hasActiveFilters =
    orientationFilters.size > 0 || usageFilters.size > 0 || !!favoriteFilter || belowHdFilter;

  // Currently-selected photos (for bulk usage toggles' aggregate state)
  const selectedPhotos = React.useMemo(
    () => photos.filter((p) => selectedIds.has(p.id)),
    [photos, selectedIds],
  );
  const allSelectedHaveTag = (tag: string) =>
    selectedPhotos.length > 0 &&
    selectedPhotos.every((p) => p.usage.split(',').includes(tag));

  const clearFilters = () => {
    setOrientationFilters(new Set());
    setUsageFilters(new Set());
    setFavoriteFilter(undefined);
    setBelowHdFilter(false);
  };

  const handleDelete = useCallback(async (photoId: string) => {
    try {
      const res = await fetch(`/api/photos/${photoId}`, { method: 'DELETE' });
      if (res.status === 403) {
        toast({ title: 'Only a parent can delete photos', variant: 'destructive' });
        return;
      }
      if (!res.ok) throw new Error('Request failed');
      refresh();
    } catch (err) {
      // The photo stays in the list: it was not deleted.
      console.error('Error deleting photo:', err);
      toast({ title: 'Failed to delete photo', variant: 'destructive' });
    }
  }, [refresh]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  // If a desktop session is resized down into the mobile breakpoint while in
  // select mode, exit it — the mobile toolbar has no way to leave it otherwise.
  useResetOn(isMobile, () => {
    if (isMobile) exitSelectMode();
  });

  const handleBulkDelete = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const ok = await confirm(
      `Remove ${ids.length} photo${ids.length === 1 ? '' : 's'} from Prism?`,
      'This removes them from Prism only — your OneDrive/source photos are never touched, and synced photos stay removed instead of re-downloading.',
      { confirmLabel: 'Remove from Prism' },
    );
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/photos/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (res.status === 403) {
        toast({ title: 'Only a parent can delete photos', variant: 'destructive' });
        return;
      }
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      toast({
        title: `Removed ${data.deleted ?? ids.length} photo${(data.deleted ?? ids.length) === 1 ? '' : 's'} from Prism`,
        variant: 'success',
      });
      exitSelectMode();
      refresh();
    } catch (err) {
      console.error('Error removing photos:', err);
      toast({ title: 'Failed to remove photos', variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  }, [selectedIds, confirm, exitSelectMode, refresh]);

  const setSelected = useCallback((ids: string[], on: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  // Select page: this page's photos; tapped again, unselects them.
  const pageAllSelected = photos.length > 0 && photos.every((p) => selectedIds.has(p.id));
  const handleSelectPage = useCallback(() => {
    setSelected(photos.map((p) => p.id), !pageAllSelected);
  }, [photos, pageAllSelected, setSelected]);

  // Select all: every photo matching the filters, on every page.
  const [selectingAll, setSelectingAll] = useState(false);
  const handleSelectAll = useCallback(async () => {
    setSelectingAll(true);
    try {
      const params = new URLSearchParams();
      if (favoriteFilter !== undefined) params.set('favorite', String(favoriteFilter));
      if (belowHdFilter) params.set('belowHd', 'true');
      if (orientationParam) params.set('orientation', orientationParam);
      if (usageParam) params.set('usage', usageParam);
      params.set('idsOnly', 'true');
      const res = await fetch(`/api/photos?${params}`);
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      setSelectedIds(new Set<string>(data.ids ?? []));
    } catch {
      toast({ title: 'Could not select every photo', variant: 'destructive' });
    } finally {
      setSelectingAll(false);
    }
  }, [favoriteFilter, belowHdFilter, orientationParam, usageParam]);

  const handleBulkUsage = useCallback(
    async (tag: string, action: 'add' | 'remove') => {
      const ids = Array.from(selectedIds);
      if (ids.length === 0) return;
      try {
        const res = await fetch('/api/photos/bulk-usage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids, tag, action }),
        });
        if (!res.ok) throw new Error('Request failed');
        refresh();
      } catch (err) {
        console.error('Error updating usage:', err);
        toast({ title: 'Failed to update photos', variant: 'destructive' });
      }
    },
    [selectedIds, refresh],
  );

  return (
    <PageWrapper>
      <div className="h-page flex flex-col">
        <SubpageHeader
          icon={<ImageIcon className="h-5 w-5 text-primary" />}
          title="Photos"
          badge={total > 0 ? <Badge variant="secondary">{total}</Badge> : undefined}
          actions={selectMode ? (
            <Button variant="ghost" size="sm" onClick={exitSelectMode}>
              <X className="h-4 w-4 mr-1" />
              Cancel
            </Button>
          ) : (
            <>
              {!isMobile && (
                <Button variant="outline" size="sm" onClick={() => setSelectMode(true)} disabled={photos.length === 0}>
                  <CheckSquare className="h-4 w-4 mr-1" />
                  Select
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setGalleryMode(true)} disabled={photos.length === 0}>
                <Play className="h-4 w-4 mr-1" />
                Gallery
              </Button>
              <Button size="sm" onClick={handleUploadWithAuth}>
                <Upload className="h-4 w-4 mr-1" />
                Upload
              </Button>
            </>
          )}
        />

        <FilterBar>
          <FilterDropdown
            label="Orientation"
            options={ORIENTATION_OPTIONS}
            selected={orientationFilters}
            onSelectionChange={setOrientationFilters}
            mode="multi"
          />
          <FilterDropdown
            label="Usage"
            options={USAGE_OPTIONS}
            selected={usageFilters}
            onSelectionChange={setUsageFilters}
            mode="multi"
          />
          <Button
            variant={favoriteFilter ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setFavoriteFilter(favoriteFilter ? undefined : true)}
            className="h-8 gap-1 shrink-0"
          >
            <Star className="h-3.5 w-3.5" />
            Favorites
          </Button>
          <Button
            variant={belowHdFilter ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setBelowHdFilter((v) => !v)}
            className="h-8 gap-1.5 shrink-0"
            title="Show only photos below 1920×1080 (yellow/red dots) — low-res for HD wallpaper"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-warning ring-1 ring-black/30" />
            Below HD
          </Button>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="shrink-0 text-muted-foreground h-8">
              <X className="h-3 w-3 mr-1" />
              Clear
            </Button>
          )}
        </FilterBar>

        {selectMode && (
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2">
            <span className="text-sm font-medium">
              {selectedIds.size} selected
            </span>
            <Button variant="ghost" size="sm" className="h-8" onClick={handleSelectPage}
              disabled={photos.length === 0} data-photos-select-page>
              {pageAllSelected ? 'Unselect page' : 'Select page'}
            </Button>
            <Button variant="ghost" size="sm" className="h-8" onClick={handleSelectAll}
              disabled={total === 0 || selectingAll || selectedIds.size === total} data-photos-select-all>
              {selectingAll ? 'Selecting…' : `Select all ${total}`}
            </Button>
            {selectedIds.size > 0 && (
              <Button variant="ghost" size="sm" className="h-8" onClick={() => setSelectedIds(new Set())}>
                Clear
              </Button>
            )}

            {/* Bulk-toggle W/G/S across the selection */}
            <div className="flex items-center gap-1 border-l pl-2 ml-1">
              <span className="text-xs text-muted-foreground mr-0.5">Show in:</span>
              {USAGE_OPTIONS.map((opt) => {
                const active = allSelectedHaveTag(opt.value);
                return (
                  <Button
                    key={opt.value}
                    variant={active ? 'secondary' : 'outline'}
                    size="sm"
                    className="h-8"
                    disabled={selectedIds.size === 0}
                    onClick={() => handleBulkUsage(opt.value, active ? 'remove' : 'add')}
                    title={`${active ? 'Remove selected from' : 'Add selected to'} ${opt.label}`}
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </div>

            <div className="ml-auto">
              <Button
                variant="destructive"
                size="sm"
                className="h-8"
                onClick={handleBulkDelete}
                disabled={selectedIds.size === 0 || deleting}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                {deleting ? 'Removing…' : 'Remove from Prism'}
              </Button>
            </div>
          </div>
        )}

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4" data-photos-scroll>
          {showUpload && (
            <PhotoUpload onUploadComplete={() => { refresh(); setShowUpload(false); }} />
          )}

          {error && (
            <p className="text-destructive text-sm">{error}</p>
          )}

          {photos.length === 0 && !loading ? (
            <EmptyState
              icon={<ImageIcon />}
              title="No photos yet"
              description="Add photos, or connect OneDrive in Settings."
              action={<Button variant="outline" size="sm" onClick={handleUploadWithAuth}>Add your first photo</Button>}
              className="py-20"
            />
          ) : (
            <PhotoGallery
              photos={photos}
              loading={loading}
              onPhotoClick={(i) => setLightboxIndex(i)}
              selectMode={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onSetSelected={setSelected}
            />
          )}
          {pageCount > 1 && <Pages page={page} count={pageCount} onPage={setPage} />}
        </div>
      </div>

      {galleryMode && photos.length > 0 && (
        <div
          className="fixed inset-0 z-9999 bg-black cursor-pointer"
          onClick={() => setGalleryMode(false)}
        >
          <SlideshowCore photos={photos} interval={10} transition="fade" />
        </div>
      )}

      {lightboxIndex !== null && (
        <PhotoLightbox
          photos={photos}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onDelete={handleDelete}
          onUpdateUsage={updateUsage}
          autoOrientationEnabled={autoOrientationEnabled}
        />
      )}

      <ConfirmDialog {...dialogProps} />
    </PageWrapper>
  );
}

/** The page numbers to show: first, last, and two either side of the current one. */
export function pageNumbers(page: number, count: number): (number | null)[] {
  const keep = new Set([0, count - 1, page - 2, page - 1, page, page + 1, page + 2]);
  const out: (number | null)[] = [];
  for (let i = 0; i < count; i++) {
    if (keep.has(i)) out.push(i);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

function Pages({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  return (
    <nav className="flex flex-wrap items-center justify-center gap-1 py-4" aria-label="Photo pages" data-photos-pages>
      <Button variant="outline" size="sm" className="h-8" disabled={page === 0} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      {pageNumbers(page, count).map((n, i) => n === null ? (
        <span key={`gap-${i}`} className="px-1 text-muted-foreground">…</span>
      ) : (
        <Button key={n} variant={n === page ? 'default' : 'ghost'} size="sm" className="h-8 min-w-8"
          aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>
          {n + 1}
        </Button>
      ))}
      <Button variant="outline" size="sm" className="h-8" disabled={page >= count - 1} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}
