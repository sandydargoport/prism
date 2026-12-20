-- 0063_screen_portrait_dashboard.sql
--
-- A named screen can show another dashboard while it is turned upright
-- (#1569). Null, the default, shows its Normally dashboard either way, as
-- before. A deleted dashboard sets it back to null.
--
-- Idempotent (safe to re-run).

ALTER TABLE displays ADD COLUMN IF NOT EXISTS portrait_dashboard_id uuid
  REFERENCES layouts(id) ON DELETE SET NULL;
