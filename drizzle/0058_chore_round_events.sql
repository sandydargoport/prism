-- 0058_chore_round_events.sql
--
-- A chore's round can be postponed by a day or a week, or skipped by a parent
-- (#1185). The chore keeps its usual repeat: `chores.round_due` holds the day
-- the waiting round was normally due while it is postponed, so the round
-- after it is counted from that day, not from the later one. Null when the
-- round is on its normal day.
--
-- `chore_round_events` records each postpone and skip, with who did it, for
-- History. They are kept apart from chore_completions so they never count as
-- done, earn points or wait for approval.
--
-- Idempotent (safe to re-run).

ALTER TABLE chores ADD COLUMN IF NOT EXISTS round_due date;

CREATE TABLE IF NOT EXISTS chore_round_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chore_id uuid NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  action varchar(20) NOT NULL CHECK (action IN ('postponed', 'skipped')),
  by_user uuid REFERENCES users(id) ON DELETE SET NULL,
  due_was date NOT NULL,
  due_now date NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS chore_round_events_created_at_idx ON chore_round_events (created_at);
CREATE INDEX IF NOT EXISTS chore_round_events_chore_id_idx ON chore_round_events (chore_id);
