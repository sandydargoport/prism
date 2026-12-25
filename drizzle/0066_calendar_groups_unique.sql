-- 0066_calendar_groups_unique.sql
--
-- One calendar group per person, and one Family group. The first request for
-- the calendar groups creates them, and two at once on a new install each
-- created the full set, so every name showed twice in the calendar for good.
--
-- Keeps the copy that holds the most calendars (then the oldest), moves the
-- other copies' calendars to it, and deletes the copies. Groups a parent made
-- (type 'custom') are left alone. The indexes stop it happening again.
--
-- Idempotent (safe to re-run).

DO $$
DECLARE
  copy record;
BEGIN
  FOR copy IN
    SELECT id, keep_id
    FROM (
      SELECT g.id,
             first_value(g.id) OVER (
               PARTITION BY g.type, CASE WHEN g.type = 'user' THEN g.user_id END
               ORDER BY (SELECT count(*) FROM calendar_sources s WHERE s.group_id = g.id) DESC,
                        g.created_at, g.id
             ) AS keep_id
      FROM calendar_groups g
      WHERE g.type = 'family' OR (g.type = 'user' AND g.user_id IS NOT NULL)
    ) ranked
    WHERE id <> keep_id
  LOOP
    UPDATE calendar_sources SET group_id = copy.keep_id WHERE group_id = copy.id;
    DELETE FROM calendar_groups WHERE id = copy.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS calendar_groups_user_unique ON calendar_groups (user_id) WHERE type = 'user';
CREATE UNIQUE INDEX IF NOT EXISTS calendar_groups_family_unique ON calendar_groups (type) WHERE type = 'family';
