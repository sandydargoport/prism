-- 0065_goal_redemptions.sql
--
-- One child redeeming a one-time goal (#1611): the points are spent for that
-- child only. Also the goal history (#1612).
--
-- Idempotent (safe to re-run).

CREATE TABLE IF NOT EXISTS goal_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points integer NOT NULL,
  redeemed_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goal_redemptions_user_id_idx ON goal_redemptions (user_id);
CREATE INDEX IF NOT EXISTS goal_redemptions_goal_id_idx ON goal_redemptions (goal_id);
