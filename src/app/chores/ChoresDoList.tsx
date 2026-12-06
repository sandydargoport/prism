'use client';

/**
 * The Chores page's first view (#880): what to do, not how chores are set up.
 * Due today (and overdue), Tomorrow, Later this week, as list rows with the
 * person's dot; a tap strikes the title through while the tick saves, then the
 * chore leaves the list, with Undo in the toast (#1051). Chores waiting for a
 * parent are one line each with Approve. Switches, points and categories are
 * behind Manage. With Group by Person chosen under Manage (#985), a block per
 * person, side by side as the width allows, each with its own due days.
 */
import { useState } from 'react';
import { ListRow } from '@/components/ui/ListRow';
import { PersonMark } from '@/components/ui/PersonMark';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import type { Chore } from '@/types';
import { isLate, formatReminderTime, petTickLine, householdClock } from '@/lib/utils/reminders';
import { getDisplayDateKey } from '@/lib/utils/timeFormat';
import { addDaysToKey } from '@/lib/utils/zonedDate';

/** Ticks a chore needs each day (#1107): more than one only for a daily chore. */
export function timesADay(c: Chore): number {
  return c.frequency === 'daily' ? Math.max(1, c.timesPerDay ?? 1) : 1;
}

/**
 * The Do list's sections. `today` is now; the days are the household's
 * (`timeZone`, the display zone), not the device's (#1227).
 */
export function choreGroups(chores: Chore[], today: Date, timeZone?: string) {
  const key = (d: Date) => getDisplayDateKey(d, timeZone);
  const t = key(today), tomorrow = addDaysToKey(t, 1), week = addDaysToKey(t, 7);
  const live = chores.filter((c) => c.enabled);
  // No due date means due now (#1329), as the chores API and the dashboard
  // widget already treat it: listed under Due today.
  const due = (c: Chore) => c.nextDue ? c.nextDue.slice(0, 10) : t;
  // Done today (#984): not the next round waiting under Tomorrow or Later;
  // the page leaves it out altogether (#1051). A chore done more than once a
  // day (#1107) is done only once the server has moved it past today.
  const doneToday = (c: Chore) => timesADay(c) > 1
    ? due(c) > t
    : !!c.lastCompleted && key(new Date(c.lastCompleted)) === t;
  const open = live.filter((c) => !c.pendingApproval && !doneToday(c));
  return {
    waiting: chores.filter((c) => c.pendingApproval),
    today: open.filter((c) => due(c) <= t),
    done: live.filter((c) => !c.pendingApproval && doneToday(c)),
    tomorrow: open.filter((c) => due(c) === tomorrow),
    later: open.filter((c) => due(c) > tomorrow && due(c) <= week),
    // A pet's chore stays once done (#856), with who did it and when, so
    // nobody feeds the dog twice. Every other done chore leaves (#1051).
    petsDone: live.filter((c) => c.pet && !c.pendingApproval && doneToday(c)),
  };
}

type Person = { id: string; name: string; color: string };

/** Chores split by person, in the given order, then anyone's; people with nothing this week are left out. */
export function choresByPerson(chores: Chore[], people: Person[]): Array<{ person: Person | null; chores: Chore[] }> {
  const order = [...people];
  for (const c of chores) if (c.assignedTo && !order.some((p) => p.id === c.assignedTo!.id)) order.push(c.assignedTo);
  const blocks: Array<{ person: Person | null; chores: Chore[] }> = order
    .map((p) => ({ person: p, chores: chores.filter((c) => c.assignedTo?.id === p.id) }));
  blocks.push({ person: null, chores: chores.filter((c) => !c.assignedTo) });
  return blocks;
}

export function ChoresDoList({ chores, today, timeZone, onTick, onApprove, canApprove, onPostpone, onSkip, groupBy = 'none', people = [] }: {
  chores: Chore[];
  /** Now. */
  today: Date;
  /** The household's zone (useTimeFormat's display zone) for today, Late and tick times (#1227). */
  timeZone?: string;
  /** Manage's Group by (#985): a block per person, or one list. */
  groupBy?: 'none' | 'person';
  /** Household order for the person blocks. */
  people?: Person[];
  /** Resolves once the tick is saved, or was cancelled. */
  onTick: (chore: Chore) => Promise<unknown> | void;
  onApprove: (chore: Chore) => void;
  canApprove: boolean;
  /** A round a day or a week later (#1185). */
  onPostpone?: (chore: Chore, by: 'day' | 'week') => void;
  /** Let this round go, with a parent's PIN (#1185). */
  onSkip?: (chore: Chore) => void;
}) {
  const g = choreGroups(chores, today, timeZone);
  // Struck through while its tick saves; the refreshed list then leaves it out.
  const [striking, setStriking] = useState<ReadonlySet<string>>(new Set());
  const strike = async (c: Chore) => {
    if (striking.has(c.id)) return;
    setStriking((s) => new Set(s).add(c.id));
    try {
      await Promise.all([onTick(c), new Promise((r) => setTimeout(r, 450))]);
    } finally {
      setStriking((s) => { const n = new Set(s); n.delete(c.id); return n; });
    }
  };
  // Late (#1109): its time has passed today, or its day has gone. The
  // household's clock is the wall's, whatever zone the device is in (#1227).
  const { today: nowKey, now: nowTime } = householdClock(timeZone, today);
  // The round's own menu (#1185): later, or let it go.
  const roundMenu = (c: Chore) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`More for ${c.title}`} data-chore-round-menu>
          <MoreHorizontal className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onPostpone && <DropdownMenuItem onSelect={() => onPostpone(c, 'day')}>Postpone a day</DropdownMenuItem>}
        {onPostpone && <DropdownMenuItem onSelect={() => onPostpone(c, 'week')}>Postpone a week</DropdownMenuItem>}
        {onPostpone && onSkip && <DropdownMenuSeparator />}
        {onSkip && <DropdownMenuItem onSelect={() => onSkip(c)}>Skip this round</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const row = (c: Chore, done = false) => {
    const struck = !done && striking.has(c.id);
    const late = isLate(c, nowKey, nowTime);
    const meta = [
      // Who did it today and when, for a pet (#856).
      c.pet ? petTickLine(c.todayTicks, timeZone) || null : null,
      // Under a person's heading the name would only repeat it.
      done || groupBy === 'person' ? null : c.assignedTo?.name,
      // A reminder's time (#1109), or any chore's that has one.
      c.nextDueTime ? formatReminderTime(c.nextDueTime) : null,
      // How many of today's ticks are done, for a chore done more than once a day (#1107).
      timesADay(c) > 1 ? `${Math.min(c.doneToday ?? 0, timesADay(c))} of ${timesADay(c)}` : null,
      c.pointValue ? `${c.pointValue} pts` : null,
      // Moved from its normal day (#1185).
      c.roundDue ? 'Postponed' : null,
    ].filter(Boolean).join(' · ');
    return (
      <ListRow
        key={c.id}
        mark={<PersonMark color={c.assignedTo?.color ?? '#888888'} kind="dot" ground="paper" />}
        title={<span className={struck ? 'text-muted-foreground line-through' : undefined} data-chore-struck={struck || undefined}>{c.title}</span>}
        meta={<>
          {late && <><span className="font-medium text-destructive" data-chore-late>Late</span>{(c.pet || meta) && ' · '}</>}
          {/* Who it is for, in the pet's colour (#996). */}
          {c.pet && <><span className="inline-flex items-center gap-1" data-chore-pet={c.pet.name}>
            <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: c.pet.color }} />
            {c.pet.name}
          </span>{meta && ' · '}</>}
          {meta}
        </>}
        onClick={done ? undefined : () => void strike(c)}
        trailing={!done && (onPostpone || onSkip) ? roundMenu(c) : undefined}
        className={done ? 'opacity-70' : undefined}
      />
    );
  };
  const section = (title: string, list: Chore[], id: string, small = false, done = false) => list.length > 0 && (
    <section key={id} className="flex flex-col gap-1" data-chores-section={id}>
      {small
        ? <h3 className="m-0 px-3 pb-1 text-caption font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
        : <h2 className="m-0 px-3 pb-1 text-title font-medium" style={{ fontFamily: 'var(--font-display)' }}>{title}</h2>}
      {list.map((c) => row(c, done))}
    </section>
  );
  const days = (d: ReturnType<typeof choreGroups>, small = false) => [
    section('Due today', d.today, 'today', small),
    section('Tomorrow', d.tomorrow, 'tomorrow', small),
    section('Later this week', d.later, 'later', small),
    section('Pets, done today', d.petsDone, 'pets-done', small, true),
  ];

  if (g.today.length + g.tomorrow.length + g.later.length + g.waiting.length + g.petsDone.length === 0) {
    return <p className="mx-auto max-w-3xl p-6 text-body text-muted-foreground" data-chores-done>Nothing to do this week.</p>;
  }

  return (
    <div className={`mx-auto flex w-full flex-col gap-6 ${groupBy === 'person' ? 'max-w-7xl' : 'max-w-3xl'}`} data-chores-do>
      {g.waiting.map((c) => (
        <div key={c.id} className="flex min-h-[56px] items-center gap-3 rounded-2xl bg-foreground/[0.06] px-4" data-chores-waiting>
          <span className="flex-1 text-body">
            {c.title}: waiting for a parent to approve{c.pendingApproval?.completedBy?.name ? ` (done by ${c.pendingApproval.completedBy.name})` : ''}.
          </span>
          {canApprove && <Button onClick={() => onApprove(c)}>Approve</Button>}
        </div>
      ))}
      {groupBy === 'person'
        // Side by side as the width allows (#1051), one column on a phone.
        ? <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3" data-chores-people>{choresByPerson(chores.filter((c) => !c.pendingApproval), people).map(({ person, chores: mine }) => {
          const d = choreGroups(mine, today, timeZone);
          if (d.today.length + d.tomorrow.length + d.later.length + d.petsDone.length === 0) return null;
          return (
            <div key={person?.id ?? 'anyone'} className="flex flex-col gap-3" data-chores-person={person?.id ?? 'anyone'}>
              <h2 className="m-0 flex items-center gap-3 px-3 text-title font-medium" style={{ fontFamily: 'var(--font-display)' }}>
                <PersonMark color={person?.color ?? '#888888'} kind="dot" ground="paper" />
                {person?.name ?? 'Anyone'}
              </h2>
              {days(d, true)}
            </div>
          );
        })}</div>
        : days(g)}
    </div>
  );
}
