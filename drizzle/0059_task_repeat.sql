-- 0059_task_repeat.sql
--
-- A task can repeat (#1495). `tasks.recurrence_rule` holds an RRULE, the same
-- kind of rule a repeating event stores, built by the same Repeat picker.
-- Ticking a repeating task completes it and makes the next one, due on the
-- rule's next date; `tasks.repeat_of_id` names the task it was made from, so
-- unticking can take back a next one nobody has touched yet.
--
-- Idempotent (safe to re-run).

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS recurrence_rule text;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat_of_id uuid REFERENCES tasks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tasks_repeat_of_id_idx ON tasks (repeat_of_id);
