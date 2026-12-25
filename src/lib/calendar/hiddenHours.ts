/** Hidden hours in the day and week views, for the server and the browser. */

/** Database settings key (persists across updates + shared across devices). */
export const HIDDEN_HOURS_SETTING_KEY = 'calendarHiddenHours';

export type HiddenHoursSettings = {
  /** Mode for hour filtering */
  mode: 'manual' | 'auto-fit';
  /** Starting hour to hide (0-23) */
  startHour: number;
  /** Ending hour to hide (0-23, exclusive) */
  endHour: number;
  /** Auto-fit buffer in hours to add around visible events */
  bufferHours: number;
  /** Whether the time block is currently hidden */
  enabled: boolean;
};

/**
 * What a new install starts with: the empty hours around the day are hidden.
 * Setup writes it, so an install from before it keeps all 24 hours. The demo
 * seed (init/demo/seed.sql) carries a copy.
 */
export const NEW_INSTALL_HIDDEN_HOURS: HiddenHoursSettings = {
  mode: 'auto-fit',
  startHour: 0,
  endHour: 6,
  bufferHours: 1,
  enabled: true,
};
