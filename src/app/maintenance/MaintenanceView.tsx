'use client';

/**
 * Maintenance (#1444): reminders for things that need doing every so often,
 * soonest first, with add, edit, delete and Mark done. Mark done records a
 * completion and moves the next due date on by the reminder's schedule.
 */

import { useCallback, useEffect, useState } from 'react';
import { Wrench, Plus, Check, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { PageLoader } from '@/components/ui/spinner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/use-toast';
import { PageWrapper, SubpageHeader } from '@/components/layout';
import { useAuth, useDisplayToday } from '@/components/providers';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { usePageAdd } from '@/lib/hooks/usePageAdd';
import { useConfirmDialog } from '@/lib/hooks/useConfirmDialog';
import { cn } from '@/lib/utils';
import {
  CATEGORY_LABELS,
  daysUntilDue,
  dueLabel,
  scheduleLabel,
  sortByNextDue,
  type MaintenanceReminder,
} from '@/lib/maintenance';
import { MaintenanceModal, type MaintenanceFormData } from './MaintenanceModal';

export function MaintenanceView() {
  const isMobile = useIsMobile();
  const { requireAuth } = useAuth();
  const { today } = useDisplayToday();
  const { confirm, dialogProps } = useConfirmDialog();
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceReminder | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/maintenance');
      if (res.ok) {
        const data = await res.json();
        setReminders(sortByNextDue(data.reminders ?? []));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const openAdd = async () => {
    if (!await requireAuth('Add reminder', 'Please log in to add a reminder')) return;
    setEditing(null);
    setModalOpen(true);
  };
  usePageAdd('Add reminder', () => { void openAdd(); });

  const openEdit = async (r: MaintenanceReminder) => {
    if (!await requireAuth('Edit reminder')) return;
    setEditing(r);
    setModalOpen(true);
  };

  const save = async (data: MaintenanceFormData) => {
    const res = await fetch(editing ? `/api/maintenance/${editing.id}` : '/api/maintenance', {
      method: editing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      toast({ title: 'Could not save the reminder', variant: 'destructive' });
      throw new Error('save failed');
    }
    await refresh();
  };

  const remove = async () => {
    if (!editing) return;
    if (!await confirm('Delete this reminder?', `"${editing.title}" and its history will be deleted.`)) return;
    const res = await fetch(`/api/maintenance/${editing.id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast({ title: 'Could not delete the reminder', variant: 'destructive' });
      return;
    }
    setModalOpen(false);
    await refresh();
  };

  const markDone = async (r: MaintenanceReminder) => {
    const user = await requireAuth('Who did this?');
    if (!user) return;
    const res = await fetch(`/api/maintenance/${r.id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completedBy: user.id }),
    });
    if (!res.ok) {
      toast({ title: 'Could not mark it done', variant: 'destructive' });
      return;
    }
    const data = await res.json();
    toast({ title: `Done. Next due ${data.nextDue}.`, variant: 'success' });
    await refresh();
  };

  const dueCount = reminders.filter((r) => daysUntilDue(r.nextDue, today) <= 0).length;

  return (
    <PageWrapper>
      <div className="h-page flex flex-col">
        <SubpageHeader
          icon={<Wrench className="h-5 w-5 text-primary" />}
          title="Maintenance"
          badge={dueCount > 0 ? <Badge variant="destructive">{dueCount} due</Badge> : undefined}
          actions={!isMobile && (
            <Button size="sm" onClick={() => void openAdd()} aria-label="Add reminder">
              <Plus className="h-4 w-4 mr-1" />Add reminder
            </Button>
          )}
        />
        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <PageLoader />
          ) : reminders.length === 0 ? (
            <EmptyState
              icon={<Wrench />}
              title="No maintenance reminders yet"
              description="Add the things that come round every few months: filters, oil changes, gutters."
            />
          ) : (
            <ul className="mx-auto max-w-3xl space-y-2" data-maintenance-list>
              {reminders.map((r) => {
                const days = daysUntilDue(r.nextDue, today);
                return (
                  <li key={r.id} data-maintenance-row
                    className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{r.title}</div>
                      <div className="text-sm text-muted-foreground truncate">
                        {CATEGORY_LABELS[r.category]} · {scheduleLabel(r)}
                        {r.assignedTo?.name ? ` · ${r.assignedTo.name}` : ''}
                      </div>
                    </div>
                    <span className={cn('shrink-0 text-sm',
                      days < 0 ? 'text-destructive font-medium' : days <= 7 ? 'text-foreground' : 'text-muted-foreground')}>
                      {dueLabel(r.nextDue, today)}
                    </span>
                    <Button variant="ghost" size="icon" aria-label={`Edit ${r.title}`} onClick={() => void openEdit(r)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void markDone(r)} data-maintenance-done>
                      <Check className="h-4 w-4 mr-1" />Mark done
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <MaintenanceModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSave={save}
        onDelete={() => void remove()}
        editing={editing}
        today={today}
      />
      <ConfirmDialog {...dialogProps} />
    </PageWrapper>
  );
}
