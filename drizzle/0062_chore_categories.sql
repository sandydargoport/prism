-- 0062_chore_categories.sql
--
-- Custom chore categories and category emoji (#841). A row whose key is a
-- built-in category (cleaning, laundry, dishes, yard, pets, trash, other)
-- overrides that category's emoji; any other row is a category the household
-- added. `chores.category` stores the key, so a rename changes only `label`.
-- Deleting a custom category moves its chores to 'other' (done by the API).
--
-- Idempotent (safe to re-run).

CREATE TABLE IF NOT EXISTS chore_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key varchar(50) NOT NULL UNIQUE,
  label varchar(50) NOT NULL,
  emoji varchar(32) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
