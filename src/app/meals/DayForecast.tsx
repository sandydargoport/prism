import * as React from 'react';
import { format } from 'date-fns';
import { weatherIcon } from '@/components/calendar/cells';
import type { ForecastDay } from '@/components/widgets/WeatherWidget';
import { floatingUtcToDateKey } from '@/lib/utils/zonedDate';

/**
 * A day's forecast beside its heading on the Meals page (#1251), drawn like
 * the Calendar week view's day headers. Past days, days beyond the forecast
 * and no weather configured all render nothing.
 */
export function DayForecast({ date, isPast, forecast }: {
  date: Date; isPast: boolean; forecast: ForecastDay[] | undefined;
}) {
  if (isPast || !forecast) return null;
  // forecast.date is UTC midnight of its date: compare dates, as the week view does.
  const key = format(date, 'yyyy-MM-dd');
  const day = forecast.find((f) => floatingUtcToDateKey(f.date) === key);
  if (!day) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-caption text-muted-foreground" data-meals-day-forecast>
      {weatherIcon(day.condition)}
      <span className="tabular-nums">{Math.round(day.high)}°/{Math.round(day.low)}°</span>
    </span>
  );
}
