'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { CATEGORY_LABELS, SCHEDULE_LABELS, type MaintenanceReminder } from '@/lib/maintenance';

export interface MaintenanceFormData {
  title: string;
  category: MaintenanceReminder['category'];
  schedule: MaintenanceReminder['schedule'];
  customIntervalDays?: number;
  nextDue: string;
  notes?: string;
}

interface MaintenanceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: MaintenanceFormData) => Promise<void>;
  onDelete?: () => void;
  editing?: MaintenanceReminder | null;
  today: string;
}

const selectClass = 'flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

export function MaintenanceModal({ open, onOpenChange, onSave, onDelete, editing, today }: MaintenanceModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MaintenanceReminder['category']>('home');
  const [schedule, setSchedule] = useState<MaintenanceReminder['schedule']>('monthly');
  const [customDays, setCustomDays] = useState('30');
  const [nextDue, setNextDue] = useState(today);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useResetOn(open ? (editing?.id ?? 'new') : null, () => {
    if (!open) return;
    setTitle(editing?.title ?? '');
    setCategory(editing?.category ?? 'home');
    setSchedule(editing?.schedule ?? 'monthly');
    setCustomDays(String(editing?.customIntervalDays ?? 30));
    setNextDue(editing?.nextDue ?? today);
    setNotes(editing?.notes ?? '');
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !nextDue) return;
    setSaving(true);
    try {
      const days = parseInt(customDays, 10);
      await onSave({
        title: title.trim(),
        category,
        schedule,
        customIntervalDays: schedule === 'custom' && days > 0 ? days : undefined,
        nextDue,
        // Empty, not left out, so an edit can clear the notes.
        notes: notes.trim(),
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit reminder' : 'Add reminder'}</DialogTitle>
          <DialogDescription>Something that needs doing every so often, like a filter or an oil change.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" data-maintenance-form>
          <div className="space-y-1.5">
            <Label htmlFor="maintenance-title">What</Label>
            <Input id="maintenance-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Replace the furnace filter" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="maintenance-category">Category</Label>
              <select id="maintenance-category" className={selectClass} value={category}
                onChange={(e) => setCategory(e.target.value as MaintenanceReminder['category'])}>
                {Object.entries(CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="maintenance-schedule">Repeats</Label>
              <select id="maintenance-schedule" className={selectClass} value={schedule}
                onChange={(e) => setSchedule(e.target.value as MaintenanceReminder['schedule'])}>
                {Object.entries(SCHEDULE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          {schedule === 'custom' && (
            <div className="space-y-1.5">
              <Label htmlFor="maintenance-days">Every how many days</Label>
              <Input id="maintenance-days" type="number" min={1} value={customDays} onChange={(e) => setCustomDays(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="maintenance-due">Next due</Label>
            <Input id="maintenance-due" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="maintenance-notes">Notes</Label>
            <Textarea id="maintenance-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
          <div className="flex justify-between gap-2">
            {editing && onDelete ? (
              <Button type="button" variant="destructive" onClick={onDelete}>Delete</Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={saving || !title.trim() || !nextDue}>Save</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
