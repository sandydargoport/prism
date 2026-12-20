'use client';

/**
 * Sun arc (#995): the Glance sun arc (#909) as a dashboard widget. Today's
 * path of the sun, the sun at now, and today's timed events as beads, drawn
 * to fill the widget's box. The arc itself is SunArc, unchanged.
 */
import * as React from 'react';
import { WidgetContainer } from './WidgetContainer';
import { Emoji } from '@/components/ui/Emoji';
import { SunArc } from '@/components/today/SunArc';
import { useNow } from '@/lib/hooks/useNow';
import type { CalendarEvent } from '@/types/calendar';
import type { WeatherData } from './WeatherWidget';

export type SunArcWidgetProps = {
  /** Calendar events; today's timed ones become beads. */
  events?: CalendarEvent[];
  /** Sunrise, sunset and the moon come from the weather. */
  data?: WeatherData;
  /** Tests pass a fixed clock. */
  now?: Date;
  gridW?: number;
  gridH?: number;
};

export function SunArcWidget({ events, data, now: fixedNow, gridH }: SunArcWidgetProps) {
  const tick = useNow();
  const now = fixedNow ?? tick;
  const compact = (gridH ?? 10) < 7;
  return (
    <WidgetContainer title="Sun arc" widgetType="sunArc" icon={<Emoji e="☀️" />} showHeader={!compact}>
      <div className="relative h-full min-h-0 w-full" data-sun-arc-box>
        <SunArc
          events={events ?? []}
          now={now}
          sunrise={data?.sunrise}
          sunset={data?.sunset}
          moonrise={data?.moonrise}
          moonset={data?.moonset}
          moonPhase={data?.moonPhase}
        />
      </div>
    </WidgetContainer>
  );
}
