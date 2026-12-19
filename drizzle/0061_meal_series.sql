-- 0061_meal_series.sql
--
-- A meal can repeat (#1572). A repeating meal is a series: `meal_series` keeps
-- the RRULE, the date it counts from, the meal's fields (`template`) and the
-- last date meals have been made through (`made_through`). Meals are made
-- ahead as a date range is read, each an ordinary `meals` row carrying
-- `series_id`, so one can be cooked, edited, moved or deleted on its own, and
-- a deleted one does not come back. Deleting the series row ends the repeat;
-- the meals it made keep their place (ON DELETE SET NULL).
--
-- Idempotent (safe to re-run).

CREATE TABLE IF NOT EXISTS meal_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule text NOT NULL,
  start_date date NOT NULL,
  made_through date NOT NULL,
  template jsonb NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp DEFAULT now() NOT NULL
);

ALTER TABLE meals ADD COLUMN IF NOT EXISTS series_id uuid REFERENCES meal_series(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS meals_series_id_idx ON meals (series_id);
CREATE INDEX IF NOT EXISTS meal_series_made_through_idx ON meal_series (made_through);
