-- 0060_wish_list_indexes.sql
--
-- Schema parity (#1531). Installs that began on v1.0 reached the wish list and
-- gift ideas through 0000_upgrade, which created their tables but not all of
-- the indexes a fresh install has. This adds the missing ones, and gives
-- wish_items_external_id_idx the same definition everywhere: a plain index on
-- external_id, as schema.ts and the SQL schema declare it. Nothing writes with
-- ON CONFLICT against it.
--
-- Idempotent (safe to re-run).

CREATE INDEX IF NOT EXISTS gift_ideas_for_user_idx ON gift_ideas (for_user_id);
CREATE INDEX IF NOT EXISTS wish_item_sources_member_idx ON wish_item_sources (member_id);
CREATE INDEX IF NOT EXISTS wish_item_sources_user_provider_idx ON wish_item_sources (user_id, provider);
CREATE INDEX IF NOT EXISTS wish_items_claimed_idx ON wish_items (claimed);
CREATE INDEX IF NOT EXISTS wish_items_source_idx ON wish_items (wish_item_source_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'wish_items_external_id_idx'
      AND indexdef LIKE 'CREATE UNIQUE INDEX%'
  ) THEN
    DROP INDEX public.wish_items_external_id_idx;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS wish_items_external_id_idx ON wish_items (external_id);
