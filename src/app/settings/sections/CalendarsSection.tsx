'use client';

import type { DisplayRules } from '@/lib/calendar/displayRules';
import { FAMILY_COLOR } from '@/lib/constants/memberColors';
import { useState, useEffect } from 'react';
import { addIcalSubscription } from '@/lib/calendar/addIcalSubscription';
import { toast } from '@/components/ui/use-toast';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useConfirmDialog } from '@/lib/hooks/useConfirmDialog';
import { RefreshCw, Plus, Trash2, Pencil, Check, X, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RemovedItemsManager } from '@/components/settings/RemovedItemsManager';
import { HiddenEventsCard } from './HiddenEventsCard';
import { PastEventsCard } from './PastEventsCard';
import { BirthdaysCard } from './BirthdaysCard';
import { Switch } from '@/components/ui/switch';
import { useCalendarSources } from '@/lib/hooks';
import { useDisplayTimestampFormat, useFamily } from '@/components/providers';
import { CalendarColorPicker } from '../components/CalendarColorPicker';
import { useHiddenHours } from '@/lib/hooks/useHiddenHours';
import { useOAuthConfigStatus } from './integrations/shared/useOAuthConfigStatus';
import { useLocalCopy, keepLocalOrder } from '@/lib/hooks/useLocalCopy';
import { canAddEventsTo, looksReadOnlyCalendar } from '@/lib/utils/calendarWritable';

export function CalendarsSection({ onSynced }: { onSynced?: () => void } = {}) {
  const stamp = useDisplayTimestampFormat();
  const { confirm, dialogProps: confirmDialogProps } = useConfirmDialog();
  const { members: familyMembers } = useFamily();
  const { calendars, loading: calendarsLoading, refresh: refreshCalendars } = useCalendarSources();
  const [syncing, setSyncing] = useState(false);
  const [updatingCalendar, setUpdatingCalendar] = useState<string | null>(null);
  // Edited on screen (toggles, reorder, remove) before each save lands. A
  // refresh updates the records but keeps the order shown here.
  const [localCalendars, setLocalCalendars] = useLocalCopy(calendars, keepLocalOrder);

  const [calGroups, setCalGroups] = useState<Array<{ id: string; name: string; color: string; type: string; userId?: string | null; sourceCount?: number }>>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#3B82F6');

  // State for editing calendar display names
  const [editingCalendarId, setEditingCalendarId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [removedCalendars, setRemovedCalendars] = useState<Array<{ id: string; name: string }>>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const familyCalendarColor = typeof window !== 'undefined'
    ? localStorage.getItem('prism-family-calendar-color') || FAMILY_COLOR
    : '#F59E0B';

  useEffect(() => {
    async function fetchGroups() {
      try {
        const res = await fetch('/api/calendar-groups');
        if (res.ok) {
          const data = await res.json();
          setCalGroups(data.groups || []);
        }
      } catch { /* ignore */ }
    }
    fetchGroups();
  }, [calendars]);

  // Load the list of removed (tombstoned) Google calendars so we can offer to
  // restore them.
  useEffect(() => {
    async function fetchRemoved() {
      try {
        const res = await fetch('/api/calendars/removed');
        if (res.ok) {
          const data = await res.json();
          setRemovedCalendars(data.removed || []);
        }
      } catch { /* ignore */ }
    }
    fetchRemoved();
  }, [calendars]);

  // Restore a removed calendar: clear its tombstone, then re-authenticate Google
  // so discovery re-adds it (discovery only runs on connect/re-auth).
  const handleRestoreCalendar = async (id: string) => {
    setRestoringId(id);
    try {
      const res = await fetch('/api/calendars/removed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setRemovedCalendars((prev) => prev.filter((c) => c.id !== id));
        const firstGoogle = localCalendars.find((c) => c.provider === 'google');
        window.location.href = firstGoogle
          ? `/api/auth/google?reauth=${firstGoogle.id}&returnSection=calendars`
          : '/api/auth/google?returnSection=calendars';
      }
    } finally {
      setRestoringId(null);
    }
  };


  const updateCalendar = async (calendarId: string, updates: { enabled?: boolean; userId?: string | null }) => {
    setUpdatingCalendar(calendarId);

    setLocalCalendars((prev) =>
      prev.map((cal) => {
        if (cal.id !== calendarId) return cal;

        let isFamily = (cal as { isFamily?: boolean }).isFamily ?? false;
        let user = cal.user;

        if (updates.userId === 'FAMILY') {
          isFamily = true;
          user = { id: 'FAMILY', name: 'Family', color: familyCalendarColor };
        } else if (updates.userId === null) {
          isFamily = false;
          user = null;
        } else if (updates.userId) {
          isFamily = false;
          const member = familyMembers.find((m) => m.id === updates.userId);
          if (member) {
            user = { id: updates.userId, name: member.name, color: member.color };
          }
        }

        return {
          ...cal,
          enabled: updates.enabled ?? cal.enabled,
          isFamily,
          user,
        };
      })
    );

    try {
      const apiPayload: { enabled?: boolean; userId?: string | null; isFamily?: boolean } = {};

      if (updates.enabled !== undefined) {
        apiPayload.enabled = updates.enabled;
      }

      if (updates.userId !== undefined) {
        if (updates.userId === 'FAMILY') {
          apiPayload.isFamily = true;
          apiPayload.userId = null;
        } else if (updates.userId === null) {
          apiPayload.isFamily = false;
          apiPayload.userId = null;
        } else {
          apiPayload.isFamily = false;
          apiPayload.userId = updates.userId;
        }
      }

      const response = await fetch(`/api/calendars/${calendarId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      if (response.ok) {
        refreshCalendars();
      } else {
        refreshCalendars();
      }
    } catch (error) {
      console.error('Failed to update calendar:', error);
      refreshCalendars();
    } finally {
      setUpdatingCalendar(null);
    }
  };

  const handleSyncCalendars = async () => {
    setSyncing(true);
    try {
      const response = await fetch('/api/calendars/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await response.json();

      // Also sync birthdays from Google Calendar
      let birthdaysSynced = 0;
      try {
        const birthdayResponse = await fetch('/api/birthdays/sync', {
          method: 'POST',
          credentials: 'include',
        });
        if (birthdayResponse.ok) {
          const birthdayData = await birthdayResponse.json();
          birthdaysSynced = birthdayData.synced || 0;
        }
      } catch (birthdayError) {
        console.warn('Birthday sync failed:', birthdayError);
      }

      if (response.ok) {
        const parts: string[] = [];
        if (data.added) parts.push(`${data.added} added`);
        if (data.updated) parts.push(`${data.updated} updated`);
        // Removals are held for review, not applied — reflect that in the toast.
        if (data.removed) parts.push(`${data.removed} flagged for review`);
        let message = parts.length
          ? `Sync complete: ${parts.join(', ')}`
          : 'Sync complete — already up to date';
        if (birthdaysSynced > 0) {
          message += ` · ${birthdaysSynced} milestone${birthdaysSynced === 1 ? '' : 's'} updated`;
        }
        if (data.errors && data.errors.length > 0) {
          message += `\n\nWarnings (${data.errors.length}):\n${data.errors.slice(0, 5).join('\n')}`;
          if (data.errors.length > 5) {
            message += `\n...and ${data.errors.length - 5} more`;
          }
        }
        toast({ title: message, variant: 'success' });
        refreshCalendars();
        // Let the host (Calendar page) refetch its events so a manual sync
        // shows new/removed events immediately, no page refresh needed.
        onSynced?.();
        // Also fire the global signal so calendar views on *other* surfaces
        // (dashboard widget, an open Calendar page) refetch too — this Settings
        // host has no calendar of its own to refresh.
        window.dispatchEvent(new Event('prism:calendar-synced'));
      } else {
        const hasReauthError = data.errors?.some((e: string) => e.includes('Re-authentication required') || e.includes('Token expired'));
        if (hasReauthError) {
          toast({ title: 'Google token expired', description: 'Use the "Re-authenticate Google" button to refresh all calendars at once.', variant: 'warning' });
        } else {
          toast({ title: `Sync failed: ${data.error || data.message || 'Unknown error'}`, description: data.errors?.join('\n') || undefined, variant: 'destructive' });
        }
      }
    } catch (error) {
      console.error('Failed to sync calendars:', error);
      toast({ title: `Sync error: ${error instanceof Error ? error.message : 'Unknown error'}`, variant: 'destructive' });
    } finally {
      setSyncing(false);
    }
  };

  const addGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      const res = await fetch('/api/calendar-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newGroupName.trim(), color: newGroupColor }),
      });
      if (res.ok) {
        const group = await res.json();
        setCalGroups((prev) => [...prev, group]);
        setNewGroupName('');
        setNewGroupColor('#3B82F6');
      } else {
        const data = await res.json().catch(() => ({}));
        toast({ title: data.error || 'Failed to add group', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to add group', variant: 'destructive' });
    }
  };

  // The per-member and Family local calendars are auto-managed: created and
  // wired 1:1 to their profile behind the scenes. They must NOT appear in this
  // "connect external calendars" list — surfacing them here also exposed a
  // group-remap control that could break the 1:1 (e.g. point Alex's calendar at
  // Bella's group). Assignment is automatic and immutable; hide them entirely.
  const manageableCalendars = localCalendars.filter((c) => c.provider !== 'local');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Calendar Integration</h2>
          <p className="text-muted-foreground">
            Connect external calendars to sync events
          </p>
        </div>
        <Button
          onClick={handleSyncCalendars}
          disabled={syncing || calendars.length === 0}
          variant="outline"
        >
          <RefreshCw className={cn('h-4 w-4 mr-2', syncing && 'animate-spin')} />
          {syncing ? 'Syncing...' : 'Sync Now'}
        </Button>
      </div>

      <AddIcalSubscriptionCard onAdded={refreshCalendars} />

      <AdvancedCalendarSyncCard />

      {/* Connected Calendars */}
      <Card>
        <CardHeader>
          <CardTitle>Connected Calendars</CardTitle>
          <CardDescription>
            Manage your connected calendar accounts
          </CardDescription>
        </CardHeader>
        <CardContent>
          {calendarsLoading ? (
            <div className="text-center py-4 text-muted-foreground">
              Loading calendars...
            </div>
          ) : manageableCalendars.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-muted-foreground">No calendars connected yet</p>
              <p className="text-sm text-muted-foreground">
                Subscribe to a calendar above for a read-only feed with zero setup, or use
                two-way sync in Advanced above.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Single re-auth banner if any Google calendar needs it */}
              {manageableCalendars.some((c) => c.provider === 'google' && c.syncErrors?.needsReauth) && (
                <div className="flex items-center gap-3 p-3 rounded-md border border-warning/50 bg-warning/10">
                  <AlertTriangle className="h-5 w-5 text-warning shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-warning">Google token expired</p>
                    <p className="text-xs text-warning dark:text-warning/80">
                      Re-authenticate once to refresh all Google calendars.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-warning/50 text-warning hover:bg-warning/10"
                    onClick={() => {
                      const firstGoogle = manageableCalendars.find((c) => c.provider === 'google');
                      if (firstGoogle) window.location.href = `/api/auth/google?reauth=${firstGoogle.id}&returnSection=calendars`;
                    }}
                  >
                    Re-authenticate Google
                  </Button>
                </div>
              )}
              {manageableCalendars
                // Hide CalDAV sources that don't support VEVENT — they're
                // task-only (Apple Reminders lists, etc.) and surface in
                // Task Lists settings instead. They'd just be noise in the
                // Calendar settings card otherwise.
                .filter((cal) => {
                  if (cal.provider !== 'caldav') return true;
                  const cfg = cal.providerConfig as { supportsEvents?: boolean } | null;
                  return cfg?.supportsEvents !== false;
                })
                .map((cal) => (
                <div
                  key={cal.id}
                  data-calendar-card=""
                  className={cn(
                    "p-3 rounded-md border border-border",
                    !cal.enabled && "opacity-60"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <CalendarColorPicker
                        color={cal.color || '#3B82F6'}
                        onChange={async (c) => {
                          try {
                            await fetch(`/api/calendars/${cal.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ color: c }),
                            });
                            setLocalCalendars((prev) =>
                              prev.map((lc) => lc.id === cal.id ? { ...lc, color: c } : lc)
                            );
                          } catch { /* ignore */ }
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        {editingCalendarId === cal.id ? (
                          <div className="flex items-center gap-1">
                            <Input
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="h-7 text-sm"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  // Save the new name
                                  (async () => {
                                    if (editingName.trim() && editingName.trim() !== cal.dashboardCalendarName) {
                                      setUpdatingCalendar(cal.id);
                                      try {
                                        await fetch(`/api/calendars/${cal.id}`, {
                                          method: 'PATCH',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ dashboardCalendarName: editingName.trim() }),
                                        });
                                        setLocalCalendars((prev) =>
                                          prev.map((lc) => lc.id === cal.id ? { ...lc, dashboardCalendarName: editingName.trim() } : lc)
                                        );
                                      } catch { /* ignore */ }
                                      setUpdatingCalendar(null);
                                    }
                                    setEditingCalendarId(null);
                                  })();
                                } else if (e.key === 'Escape') {
                                  setEditingCalendarId(null);
                                }
                              }}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={async () => {
                                if (editingName.trim() && editingName.trim() !== cal.dashboardCalendarName) {
                                  setUpdatingCalendar(cal.id);
                                  try {
                                    await fetch(`/api/calendars/${cal.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ dashboardCalendarName: editingName.trim() }),
                                    });
                                    setLocalCalendars((prev) =>
                                      prev.map((lc) => lc.id === cal.id ? { ...lc, dashboardCalendarName: editingName.trim() } : lc)
                                    );
                                  } catch { /* ignore */ }
                                  setUpdatingCalendar(null);
                                }
                                setEditingCalendarId(null);
                              }}
                            >
                              <Check className="h-4 w-4 text-success" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setEditingCalendarId(null)}
                            >
                              <X className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            {/* A calendar's name can be one long word, such as an
                                email address, wider than a phone: break it. */}
                            <div className="font-medium min-w-0 break-words">{cal.dashboardCalendarName}</div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 opacity-50 hover:opacity-100"
                              onClick={() => {
                                setEditingCalendarId(cal.id);
                                setEditingName(cal.dashboardCalendarName);
                              }}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                        <div className="text-xs text-muted-foreground break-words">
                          {cal.provider === 'google'
                            ? 'Google Calendar'
                            : cal.provider === 'ical'
                              ? 'iCal Subscription'
                              : cal.provider}
                          {cal.displayName && cal.displayName !== cal.dashboardCalendarName && (
                            <span className="ml-2 text-muted-foreground/60">
                              (Source: {cal.displayName})
                            </span>
                          )}
                          {cal.lastSynced && (
                            <span className="ml-2">
                              Synced: {stamp.dateTime(cal.lastSynced)}
                            </span>
                          )}
                        </div>
                        {cal.syncErrors?.needsReauth && (
                          <div className="flex items-center gap-1 mt-1">
                            <AlertTriangle className="h-3 w-3 text-warning shrink-0" />
                            <span className="text-xs text-warning">
                              Token expired
                            </span>
                          </div>
                        )}
                        {cal.syncErrors?.removedAtSource && (
                          <div className="flex items-center gap-1 mt-1">
                            <AlertTriangle className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="text-xs text-muted-foreground">
                              Removed in Google — auto-disabled here
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer shrink-0">
                      {/* The switch says on or off; on a phone the word gives
                          its room to the calendar's name. */}
                      <span className="sr-only sm:not-sr-only text-xs text-muted-foreground">
                        {cal.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <Switch
                        checked={cal.enabled}
                        onCheckedChange={() => updateCalendar(cal.id, { enabled: !cal.enabled })}
                        disabled={updatingCalendar === cal.id}
                        className="data-[state=checked]:bg-blue-500"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
                    <span className="text-xs text-muted-foreground">Group:</span>
                    <select
                      value={(cal as { groupId?: string }).groupId || ''}
                      onChange={async (e) => {
                        const groupId = e.target.value || null;
                        setUpdatingCalendar(cal.id);
                        try {
                          await fetch(`/api/calendars/${cal.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ groupId }),
                          });
                          refreshCalendars();
                        } catch { /* ignore */ }
                        setUpdatingCalendar(null);
                      }}
                      disabled={updatingCalendar === cal.id}
                      className="flex-1 text-sm border border-border rounded px-2 py-1 bg-background"
                    >
                      <option value="">-- Unassigned --</option>
                      {calGroups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                      onClick={async () => {
                        if (!await confirm(`Remove "${cal.dashboardCalendarName}"?`, 'This will remove the calendar and all its events.')) return;
                        setUpdatingCalendar(cal.id);
                        try {
                          await fetch(`/api/calendars/${cal.id}`, { method: 'DELETE' });
                          setLocalCalendars((prev) => prev.filter((c) => c.id !== cal.id));
                          refreshCalendars();
                        } catch { /* ignore */ }
                        setUpdatingCalendar(null);
                      }}
                      disabled={updatingCalendar === cal.id}
                      title="Remove calendar"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  {/* Show in Event Modal toggle - only for writable calendars */}
                  {(() => {
                    const isSubscription = cal.provider !== 'local' && looksReadOnlyCalendar(cal.dashboardCalendarName);
                    const isWritable = canAddEventsTo(cal);

                    return (
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-border">
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs", isWritable ? "text-muted-foreground" : "text-muted-foreground/50")}>
                            Show in &quot;Add Event&quot; modal
                          </span>
                          {isSubscription && (
                            <Badge variant="outline" className="text-3xs px-1 py-0 opacity-60">Read-only</Badge>
                          )}
                        </div>
                        <Switch
                          checked={(cal as { showInEventModal?: boolean }).showInEventModal !== false && isWritable}
                          onCheckedChange={async () => {
                            if (!isWritable) return;
                            const newValue = !(cal as { showInEventModal?: boolean }).showInEventModal;
                            setUpdatingCalendar(cal.id);
                            try {
                              await fetch(`/api/calendars/${cal.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ showInEventModal: newValue }),
                              });
                              setLocalCalendars((prev) =>
                                prev.map((lc) => lc.id === cal.id ? { ...lc, showInEventModal: newValue } : lc)
                              );
                            } catch { /* ignore */ }
                            setUpdatingCalendar(null);
                          }}
                          disabled={updatingCalendar === cal.id || !isWritable}
                          className="data-[state=checked]:bg-blue-500"
                        />
                      </div>
                    );
                  })()}
                  {/* Life-events calendar. Optional: birthdays and anniversaries
                      are detected on every calendar by keyword, and milestones by
                      shape (recurring + a year). This is for a curated calendar
                      where EVERY all-day entry is a life event, and it replaces
                      the old hardcoded "Friends & Family" name match. */}
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-border">
                    <span className="text-xs text-muted-foreground">
                      Treat every all-day event here as a birthday or milestone
                    </span>
                    <Switch
                      checked={
                        ((cal as { providerConfig?: Record<string, unknown> }).providerConfig
                          ?.lifeEventsCalendar) === true
                      }
                      onCheckedChange={async () => {
                        const current = (cal as { providerConfig?: Record<string, unknown> }).providerConfig ?? {};
                        const newValue = current.lifeEventsCalendar !== true;
                        setUpdatingCalendar(cal.id);
                        try {
                          await fetch(`/api/calendars/${cal.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ lifeEventsCalendar: newValue }),
                          });
                          setLocalCalendars((prev) =>
                            prev.map((lc) =>
                              lc.id === cal.id
                                ? { ...lc, providerConfig: { ...current, lifeEventsCalendar: newValue } }
                                : lc
                            )
                          );
                        } catch { /* ignore */ }
                        setUpdatingCalendar(null);
                      }}
                      disabled={updatingCalendar === cal.id}
                      className="data-[state=checked]:bg-blue-500"
                    />
                  </div>
                  <CalendarDisplayRules
                    calendarId={cal.id}
                    rules={(cal as { displayRules?: DisplayRules | null }).displayRules ?? null}
                    onSaved={(next) => setLocalCalendars((prev) => prev.map((lc) => lc.id === cal.id ? { ...lc, displayRules: next } : lc))}
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <RemovedItemsManager
        title="Removed calendars"
        description="Google calendars you deleted from Prism. Discovery won't re-add them automatically — restore one to bring it back on your next Google sign-in."
        items={removedCalendars}
        onRestore={handleRestoreCalendar}
        restoringId={restoringId}
      />

      <HiddenEventsCard />

      <BirthdaysCard />

      {/* Calendar Groups */}
      <Card>
        <CardHeader>
          <CardTitle>Calendar Groups</CardTitle>
          <CardDescription>
            Manage calendar groups used for filtering and display colors. Member and Family groups are created and managed automatically — they take their color from the profile and cannot be renamed or deleted. Custom groups are yours to add and remove.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {calGroups.map((group) => (
              <div key={group.id} className="flex items-center justify-between p-3 rounded-md border border-border">
                <div className="flex items-center gap-3">
                  <CalendarColorPicker
                    color={group.color}
                    onChange={async (c) => {
                      try {
                        await fetch(`/api/calendar-groups/${group.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ color: c }),
                        });
                        setCalGroups((prev) =>
                          prev.map((g) => g.id === group.id ? { ...g, color: c } : g)
                        );
                      } catch { /* ignore */ }
                    }}
                  />
                  <span className="font-medium text-sm">{group.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={group.type === 'custom' ? 'secondary' : 'default'}>
                    {group.type === 'custom' ? 'Custom' : 'System'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {group.sourceCount ?? 0} source{(group.sourceCount ?? 0) !== 1 ? 's' : ''}
                  </span>
                  {group.type === 'custom' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={async () => {
                        if (!await confirm(`Delete group "${group.name}"?`, 'Sources will be unassigned.')) return;
                        try {
                          await fetch(`/api/calendar-groups/${group.id}`, { method: 'DELETE' });
                          setCalGroups((prev) => prev.filter((g) => g.id !== group.id));
                          refreshCalendars();
                        } catch { /* ignore */ }
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            ))}

            <div className="flex items-center gap-2 pt-2 border-t border-border">
              <CalendarColorPicker
                color={newGroupColor}
                onChange={setNewGroupColor}
              />
              <Input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="New group name..."
                className="flex-1 h-8 text-sm"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newGroupName.trim()) addGroup();
                }}
              />
              <Button
                size="sm"
                disabled={!newGroupName.trim()}
                onClick={addGroup}
              >
                <Plus className="h-3 w-3 mr-1" />
                Add
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      <ConfirmDialog {...confirmDialogProps} />

      <div className="flex items-center gap-3 pt-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
          Calendar Preferences
        </span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <PastEventsCard />

      <CalendarHoursCard />
    </div>
  );
}

function CalendarHoursCard() {
  const { settings, loaded, setSettings } = useHiddenHours();

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const formatHour = (h: number) => {
    if (h === 0) return '12 AM';
    if (h === 12) return '12 PM';
    if (h < 12) return `${h} AM`;
    return `${h - 12} PM`;
  };

  if (!loaded) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calendar Hours</CardTitle>
        <CardDescription>
          Hide a time range from day and week calendar views. When hidden, the remaining hours
          auto-resize to fill the available space. Toggle visibility with the clock button in calendar views.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="text-sm text-muted-foreground">Mode</span>
          <select
            value={settings.mode}
            onChange={(e) => setSettings({ mode: e.target.value as 'manual' | 'auto-fit' })}
            className="border border-border rounded px-2 py-1 text-sm bg-background"
          >
            <option value="manual">Manual</option>
            <option value="auto-fit">Auto-fit</option>
          </select>
        </div>

        {settings.mode === 'manual' ? (
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Hide hours from</span>
            <select
              value={settings.startHour}
              onChange={(e) => setSettings({ startHour: Number(e.target.value) })}
              className="border border-border rounded px-2 py-1 text-sm bg-background"
            >
              {hours.map((h) => (
                <option key={h} value={h}>
                  {formatHour(h)}
                </option>
              ))}
            </select>
            <span className="text-sm text-muted-foreground">to</span>
            <select
              value={settings.endHour}
              onChange={(e) => setSettings({ endHour: Number(e.target.value) })}
              className="border border-border rounded px-2 py-1 text-sm bg-background"
            >
              {hours.map((h) => (
                <option key={h} value={h}>
                  {formatHour(h)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Buffer</span>
            <select
              value={settings.bufferHours}
              onChange={(e) => setSettings({ bufferHours: Number(e.target.value) })}
              className="border border-border rounded px-2 py-1 text-sm bg-background"
            >
              {[0, 1, 2, 3, 4].map((h) => (
                <option key={h} value={h}>
                  {h} {h === 1 ? 'hour' : 'hours'}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="text-xs text-muted-foreground">
          {settings.mode === 'manual' ? (
            <>Hiding {formatHour(settings.startHour)} to {formatHour(settings.endHour)} ({
              settings.startHour <= settings.endHour
                ? settings.endHour - settings.startHour
                : 24 - settings.startHour + settings.endHour
            } hours)</>
          ) : (
            <>Auto-fit trims dead hours around your timed events in day/week views with a {settings.bufferHours}-hour buffer.</>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Add an iCal subscription (read-only feed).
 *
 * Anything published as an `.ics` URL works — Apple Calendar / iCloud
 * (Public-Calendar share gives a webcal://... URL), Microsoft Outlook web
 * calendars, Yahoo Calendar, school sports feeds, trash pickup, etc.
 * Two-way sync isn't possible for these — the feed is one-way by definition.
 */
function AddIcalSubscriptionCard({ onAdded }: { onAdded: () => void }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!url.trim()) return;
    setSubmitting(true);
    const error = await addIcalSubscription(url, name);
    setSubmitting(false);
    if (error) {
      toast({ title: error, variant: 'destructive' });
      return;
    }
    toast({ title: 'Subscription added — first sync running in background', variant: 'success' });
    setUrl('');
    setName('');
    onAdded();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Subscribe to a calendar — no account needed</CardTitle>
        <CardDescription>
          Paste any public iCal URL — Google Calendar, Apple Calendar / iCloud, Outlook.live.com, a school sports feed, etc.
          Works immediately, read-only, zero setup.
          Apple users: in <em>Calendar.app → right-click your calendar → Share Calendar → Public Calendar</em>, then copy the <code>webcal://</code> URL. iCloud.com works the same way under <em>Calendar → ⓘ → Public Calendar</em>.
        </CardDescription>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none hover:text-foreground">
            How do I get my Google Calendar link?
          </summary>
          <p className="mt-1.5 pl-3">
            Google Calendar → Settings → click your calendar → &quot;Integrate calendar&quot; → copy
            the &quot;Secret address in iCal format&quot; (it ends in <code>.ics</code>). The normal
            calendar share link won&apos;t work.
          </p>
        </details>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_auto]">
          <Input
            type="url"
            placeholder="webcal://p99-caldav.icloud.com/published/..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={submitting}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
          <Input
            type="text"
            placeholder="Name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
          <Button onClick={submit} disabled={submitting || !url.trim()}>
            <Plus className="h-4 w-4 mr-2" />
            {submitting ? 'Adding…' : 'Add'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Secondary/advanced calendar sync options — two-way accounts, each needing
 * some form of setup (an admin-configured OAuth app for Google/Microsoft, or
 * a per-user app-specific password for Apple/CalDAV). Deliberately below the
 * keyless iCal card so a non-technical user reaches the zero-setup path
 * first (#178).
 */
function AdvancedCalendarSyncCard() {
  const oauthStatus = useOAuthConfigStatus();
  const googleConfigured = oauthStatus === null ? true : oauthStatus.google;
  const microsoftConfigured = oauthStatus === null ? true : oauthStatus.microsoft;

  const goTo = (anchor: string) => {
    window.location.href = `/settings?section=integrations#${anchor}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Advanced: two-way sync</CardTitle>
        <CardDescription>
          Read and write to a real calendar account instead of a read-only feed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between gap-3 p-3 rounded-md border border-border">
          <div className="min-w-0">
            <div className="font-medium text-sm">Google Calendar</div>
            <div className="text-xs text-muted-foreground">
              {googleConfigured ? 'Two-way sync via OAuth' : 'Needs a one-time admin setup'}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => goTo('google')}>
            {googleConfigured ? 'Connect' : 'Set up'}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-3 p-3 rounded-md border border-border">
          <div className="min-w-0">
            <div className="font-medium text-sm">Apple iCloud / CalDAV</div>
            <div className="text-xs text-muted-foreground">
              App-specific password — no admin setup needed
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => goTo('caldav')}>
            Connect
          </Button>
        </div>
        <div className="flex items-center justify-between gap-3 p-3 rounded-md border border-border">
          <div className="min-w-0">
            <div className="font-medium text-sm">Microsoft</div>
            <div className="text-xs text-muted-foreground">
              {microsoftConfigured ? 'Two-way sync via OAuth' : 'Needs a one-time admin setup'}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => goTo('microsoft')}>
            {microsoftConfigured ? 'Connect' : 'Set up'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Display rules for one calendar (#877): show its events as Busy, hide them
 * after a time of day, and read birthdays as name and age.
 */
function CalendarDisplayRules({ calendarId, rules, onSaved }: {
  calendarId: string;
  rules: DisplayRules | null;
  onSaved: (next: DisplayRules | null) => void;
}) {
  const [saving, setSaving] = useState(false);
  const save = async (patch: Partial<DisplayRules>) => {
    const next = { ...(rules ?? {}), ...patch };
    if (!next.busyOnly) delete next.busyOnly;
    if (!next.birthdays) delete next.birthdays;
    if (!next.hideAfter) delete next.hideAfter;
    const value = Object.keys(next).length ? next : null;
    setSaving(true);
    try {
      const res = await fetch(`/api/calendars/${calendarId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayRules: value }),
      });
      if (res.ok) onSaved(value);
    } catch { /* ignore */ }
    setSaving(false);
  };
  return (
    <div className="mt-2 pt-2 border-t border-border space-y-2" data-calendar-rules={calendarId}>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Show its events only as &ldquo;Busy&rdquo;</span>
        <Switch checked={rules?.busyOnly === true} disabled={saving} onCheckedChange={(v) => void save({ busyOnly: v })} aria-label="Show only as Busy" className="data-[state=checked]:bg-blue-500" />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Birthdays as name and age</span>
        <Switch checked={rules?.birthdays === true} disabled={saving} onCheckedChange={(v) => void save({ birthdays: v })} aria-label="Birthdays as name and age" className="data-[state=checked]:bg-blue-500" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`hide-after-${calendarId}`} className="text-xs text-muted-foreground">
          Hide today&rsquo;s events after
        </label>
        <div className="flex items-center gap-1">
          <input
            id={`hide-after-${calendarId}`}
            type="time"
            value={rules?.hideAfter ?? ''}
            disabled={saving}
            onChange={(e) => void save({ hideAfter: e.target.value || undefined })}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          />
          {rules?.hideAfter && (
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save({ hideAfter: undefined })}>Clear</Button>
          )}
        </div>
      </div>
    </div>
  );
}
