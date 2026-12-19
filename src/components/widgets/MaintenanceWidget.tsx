'use client';

/**
 * Maintenance (#1444): what is overdue or due in the next two weeks, soonest
 * first. The page has the full list and Mark done.
 */

import * as React from 'react';
import { useEffect, useState } from 'react';
import { Wrench } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDisplayToday } from '@/components/providers';
import { daysUntilDue, dueLabel, dueSoon, type MaintenanceReminder } from '@/lib/maintenance';
import { WidgetContainer, WidgetEmpty } from './WidgetContainer';

export interface MaintenanceWidgetProps {
  titleHref?: string;
  maxItems?: number;
  className?: string;
}

export const MaintenanceWidget = React.memo(function MaintenanceWidget({
  titleHref = '/maintenance',
  maxItems = 6,
  className,
}: MaintenanceWidgetProps) {
  const { today } = useDisplayToday();
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/maintenance')
      .then((r) => (r.ok ? r.json() : { reminders: [] }))
      .then((data) => setReminders(data.reminders ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const soon = dueSoon(reminders, today);
  const shown = soon.slice(0, maxItems);

  return (
    <WidgetContainer
      title="Maintenance"
      titleHref={titleHref}
      icon={<Wrench className="h-4 w-4" />}
      size="medium"
      loading={loading}
      className={className}
    >
      {shown.length === 0 ? (
        <WidgetEmpty icon={<Wrench className="h-8 w-8" />} message="Nothing due soon" />
      ) : (
        <div className="overflow-auto h-full -mr-2 pr-2">
          <ul className="space-y-1" data-maintenance-widget-list>
            {shown.map((r) => {
              const overdue = daysUntilDue(r.nextDue, today) < 0;
              return (
                <li key={r.id} className="flex items-center gap-2 p-2 rounded-lg">
                  <span className="text-sm font-medium truncate flex-1">{r.title}</span>
                  <span className={cn('text-xs shrink-0', overdue ? 'text-destructive font-medium' : 'text-muted-foreground')}>
                    {dueLabel(r.nextDue, today)}
                  </span>
                </li>
              );
            })}
          </ul>
          {soon.length > maxItems && (
            <div className="mt-2 text-center text-xs text-muted-foreground">+{soon.length - maxItems} more</div>
          )}
        </div>
      )}
    </WidgetContainer>
  );
});
