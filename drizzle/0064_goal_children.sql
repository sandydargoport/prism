-- 0064_goal_children.sql
--
-- A goal can belong to some children (#1288): only their points fill it.
-- Null, the default, means every child, as before.
--
-- Idempotent (safe to re-run).

ALTER TABLE goals ADD COLUMN IF NOT EXISTS child_ids uuid[];
