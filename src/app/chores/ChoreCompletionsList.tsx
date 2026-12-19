'use client';

import { format, parseISO, formatDistanceToNow } from 'date-fns';
import { History, CheckCircle2, ShieldCheck, Undo2, CalendarClock, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/empty-state';
import { useChoreCategories } from '@/lib/hooks/useChoreCategories';
import type { ChoreCompletion, ChoreRoundEvent } from './useChoresViewData';
import { cn } from '@/lib/utils';

interface ChoreCompletionsListProps {
  completions: ChoreCompletion[];
  /** Rounds postponed or skipped (#1185), listed among the completions by time. */
  rounds?: ChoreRoundEvent[];
  completionsLoading: boolean;
  onUndo: (completionId: string, choreId: string) => void;
}

/** A postponed or skipped round (#1185): never done, no points, who did it. */
function RoundRow({ r }: { r: ChoreRoundEvent }) {
  const skipped = r.action === 'skipped';
  const { emojiFor } = useChoreCategories();
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card/85 backdrop-blur-xs" data-chore-round={r.action}>
      <span className="text-lg shrink-0">{emojiFor(r.choreCategory)}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium">{r.choreTitle}</span>
          <Badge variant="outline" className="text-xs text-muted-foreground">
            {skipped
              ? <><SkipForward className="h-3 w-3 mr-0.5" />Skipped</>
              : <><CalendarClock className="h-3 w-3 mr-0.5" />Postponed to {format(parseISO(r.dueNow), 'EEE, MMM d')}</>}
          </Badge>
        </div>
        <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
          {r.by ? (
            <div className="flex items-center gap-1">
              <UserAvatar name={r.by.name} color={r.by.color} size="sm" className="h-6 w-6 text-4xs" />
              <span>{r.by.name}</span>
            </div>
          ) : <span>On the wall</span>}
          <span title={format(parseISO(r.at), 'PPpp')}>
            {formatDistanceToNow(parseISO(r.at), { addSuffix: true })}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ChoreCompletionsList({
  completions,
  rounds = [],
  completionsLoading,
  onUndo,
}: ChoreCompletionsListProps) {
  const { emojiFor } = useChoreCategories();
  const entries = [
    ...completions.map((c) => ({ kind: 'done' as const, at: c.completedAt, c })),
    ...rounds.map((r) => ({ kind: 'round' as const, at: r.at, r })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    // min-h-full + flex-col so the empty state (below) can center in the
    // space BELOW the heading, matching every other page's toolbar-then-
    // content layout — instead of sitting stuck right under the heading,
    // which is what a plain block flow (no stretch) previously did.
    <div className="max-w-4xl mx-auto space-y-3 min-h-full flex flex-col">
      <h2 className="text-lg font-semibold flex items-center gap-2 shrink-0">
        <History className="h-5 w-5" />
        History, last 14 days
      </h2>
      {completionsLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 bg-muted/50 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState icon={<CheckCircle2 />} title="No completed chores in the last 14 days." />
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => e.kind === 'round' ? <RoundRow key={e.r.id} r={e.r} /> : ((c: ChoreCompletion) => (
            <div
              key={c.id}
              className={cn(
                'flex items-center gap-3 p-3 rounded-lg border bg-card/85 backdrop-blur-xs',
                c.approvedBy
                  ? 'border-border'
                  : 'border-warning/30 bg-warning/10'
              )}
            >
              <span className="text-lg shrink-0">{emojiFor(c.choreCategory)}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium">{c.choreTitle}</span>
                  {c.pointsAwarded > 0 && (
                    <Badge variant="secondary" className="text-xs">
                      +{c.pointsAwarded} pts
                    </Badge>
                  )}
                  {c.approvedBy ? (
                    <Badge variant="outline" className="text-xs text-success border-success/30">
                      <ShieldCheck className="h-3 w-3 mr-0.5" />Approved
                    </Badge>
                  ) : (
                    <Badge variant="default" className="text-xs bg-warning hover:bg-warning">
                      Pending Approval
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <UserAvatar
                      name={c.completedBy.name}
                      color={c.completedBy.color}
                      size="sm"
                      className="h-6 w-6 text-4xs"
                    />
                    <span>{c.completedBy.name}</span>
                  </div>
                  {c.approvedBy && (
                    <div className="flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3 text-success" />
                      <span>{c.approvedBy.name}</span>
                    </div>
                  )}
                  <span title={format(parseISO(c.completedAt), 'PPpp')}>
                    {formatDistanceToNow(parseISO(c.completedAt), { addSuffix: true })}
                  </span>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => onUndo(c.id, c.choreId)}
                title="Undo completion and reverse points"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
            </div>
          ))(e.c))}
        </div>
      )}
    </div>
  );
}
