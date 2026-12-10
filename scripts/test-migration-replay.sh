#!/usr/bin/env bash
# ============================================================================
# Prism — Migration Replay Test
# ============================================================================
# Validates the schema's idempotency and migrate.js's resilience by:
#   A) Fresh install + replay     — running migrate.js twice against a freshly
#                                    initialized DB. Catches non-idempotent
#                                    CREATE / ALTER statements.
#   B) Recovery from partial state — simulating a prior interrupted migration
#                                    (tracking table exists but 0000_upgrade
#                                    entry missing) on a fresh-install DB,
#                                    and verifying the next migrate run
#                                    recovers cleanly.
#   C) Data preservation on replay — inserting realistic provider-shaped data
#                                    into tables a DML migration touches, then
#                                    forcing the migration to re-run (via
#                                    __prism_migrations DELETE), and verifying
#                                    the data round-trip is byte-identical.
#                                    Scenario B catches "errors on replay" but
#                                    can miss "succeeds but corrupts" — that
#                                    bit 0011 (provider_config columns wiped
#                                    to all-nulls on second run). C catches it.
#
# A "legacy install with only extensions" path does NOT exist in production —
# every install that ever ran the app already has the original schema in
# place. 0000_upgrade.sql is designed to ALTER on top of an existing schema,
# not build one from scratch. So we don't test that path here.
#
# Spins up an ephemeral postgres:15-alpine container on a random port,
# tears it down on exit. Does NOT touch the live prism-db.
#
# Usage:
#   bash scripts/test-migration-replay.sh
#
# Exit code 0 = all scenarios pass. Non-zero = a regression in idempotency
# or recovery behavior; investigate before merging.
# ============================================================================

set -euo pipefail

CONTAINER_NAME="prism-migration-test-$$"
TEST_PORT="$((5500 + RANDOM % 200))"
DB_PASS="test_migration_replay"
# Use Windows-style path on Git Bash (pwd -W) so Docker Desktop volume mounts
# resolve correctly. Falls back to plain pwd on Linux/macOS.
REPO_ROOT="$(pwd -W 2>/dev/null || pwd)"
INIT_DIR="${REPO_ROOT}/src/lib/db/init"
MIGRATE_SCRIPT="${REPO_ROOT}/scripts/migrate.js"

if [ ! -f "$MIGRATE_SCRIPT" ]; then
  echo "ERROR: $MIGRATE_SCRIPT not found — run from the repo root." >&2
  exit 1
fi

# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

cleanup() {
  if [ -n "${CONTAINER_NAME:-}" ]; then
    docker stop "$CONTAINER_NAME" >/dev/null 2>&1 || true
    docker rm   "$CONTAINER_NAME" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

start_pg() {
  docker run -d \
    --name "$CONTAINER_NAME" \
    -e POSTGRES_USER=prism \
    -e POSTGRES_PASSWORD="$DB_PASS" \
    -e POSTGRES_DB=prism \
    -p "${TEST_PORT}:5432" \
    -v "${INIT_DIR}:/docker-entrypoint-initdb.d:ro" \
    postgres:15-alpine >/dev/null

  log "Waiting for postgres to accept connections + finish init scripts..."
  for _ in $(seq 1 60); do
    # Wait for init to complete: postgres restarts after init scripts run, so
    # we wait for the second "ready" state. A simple approach: query a known
    # post-init table.
    if docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -c "SELECT 1 FROM users LIMIT 1" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "ERROR: postgres never became ready (or init scripts never finished)" >&2
  docker logs "$CONTAINER_NAME" 2>&1 | tail -20 >&2
  exit 1
}

reset_pg() {
  # Tear down + restart fresh between scenarios so each run is independent.
  cleanup
  CONTAINER_NAME="prism-migration-test-$$-${RANDOM}"
  TEST_PORT="$((5500 + RANDOM % 200))"
}

run_migrate() {
  DATABASE_URL="postgresql://prism:${DB_PASS}@localhost:${TEST_PORT}/prism" \
    node "$MIGRATE_SCRIPT"
}

psql_exec() {
  docker exec -i "$CONTAINER_NAME" psql -U prism -d prism -v ON_ERROR_STOP=1 -c "$1"
}

# ----------------------------------------------------------------------------
# Scenario A: fresh install + replay
# ----------------------------------------------------------------------------
log "=== Scenario A: fresh install + replay ==="
start_pg

log "First migrate run (fresh install)..."
run_migrate

log "Second migrate run (replay — must be a no-op)..."
run_migrate

# 0057 (#1345): a fresh install keeps the household starting day 02-schema.sql
# seeds (the dashboard quieter, dusk to dawn, 50% darker); 0057 adds none.
FRESH=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT count(*) || '|' || bool_and(value = '{\"day\": \"dashboard\", \"night\": \"dashboard\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 30, \"dawnOffset\": -30}, \"nightLevel\": 50}'::jsonb) FROM settings WHERE key = 'screenStartingDay'")
if [ "$FRESH" != "1|true" ]; then
  echo "ERROR: a fresh install's household starting day is not the seed, 50% darker (got '$FRESH')" >&2
  exit 1
fi

log "Scenario A: PASS"

# ----------------------------------------------------------------------------
# Scenario B: recovery from partial migration state
# Simulates: a prior run installed the schema and applied numbered migrations
# but was interrupted before recording its progress. Verifies that the next
# run picks up correctly without breaking on idempotency or missing-row errors.
# ----------------------------------------------------------------------------
reset_pg
log "=== Scenario B: recovery from partial migration state ==="
start_pg

log "Bring DB up to date once..."
run_migrate

log "Simulate prior failure: clear migration tracking but leave schema intact..."
psql_exec "DELETE FROM public.__prism_migrations;"

log "Next migrate run should re-apply idempotently with no errors..."
run_migrate

log "And replay still a no-op..."
run_migrate

log "Scenario B: PASS"

# ----------------------------------------------------------------------------
# Scenario C: data preservation on migration replay
# ----------------------------------------------------------------------------
# Insert one row per touched table BEFORE forcing a replay, then snapshot
# the row's contents, replay, and diff. A migration that ALTER-only does
# DDL trivially passes; a migration that does DML (e.g. JSONB key shuffles
# like 0011) must hold the data invariant.
#
# Each added DML migration should append a row + snapshot pair here.
# ----------------------------------------------------------------------------
reset_pg
log "=== Scenario C: data preservation on migration replay ==="
start_pg

log "Bring DB up to date..."
run_migrate

log "Seed a realistic CalDAV calendar_source row (touched by 0011)..."
# Uses provider_config + a non-config sync_errors entry (lastError) to
# mirror the production shape post-migration. If 0011 re-runs and
# accidentally pulls from an empty sync_errors, it'd overwrite
# provider_config with nulls and the diff at the end would fail.
psql_exec "
INSERT INTO calendar_sources (
  provider, source_calendar_id, dashboard_calendar_name, display_name,
  color, access_token, enabled, show_in_event_modal,
  sync_errors, provider_config
) VALUES (
  'caldav',
  'https://caldav.example.com/calendars/test/',
  'Test',
  'Test',
  '#3B82F6',
  'fake-encrypted',
  true,
  false,
  '{\"lastError\": \"prior issue\", \"lastErrorAt\": \"2026-01-01T00:00:00Z\"}'::jsonb,
  '{\"username\": \"test@example.com\", \"serverUrl\": \"https://caldav.example.com\", \"authMethod\": \"basic\", \"supportsEvents\": true, \"supportsTasks\": false}'::jsonb
);
"

log "Snapshot provider_config + sync_errors before replay..."
BEFORE=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT provider_config::text || '|' || sync_errors::text FROM calendar_sources WHERE display_name = 'Test'")

log "Force a replay of every migration (clear tracking, intact schema + data)..."
psql_exec "DELETE FROM public.__prism_migrations;"

run_migrate

log "Snapshot after replay + diff..."
AFTER=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT provider_config::text || '|' || sync_errors::text FROM calendar_sources WHERE display_name = 'Test'")

if [ "$BEFORE" != "$AFTER" ]; then
  echo "ERROR: replay corrupted calendar_sources data" >&2
  echo "  BEFORE: $BEFORE" >&2
  echo "  AFTER:  $AFTER" >&2
  exit 1
fi

log "Scenario C: PASS"

# ----------------------------------------------------------------------------
# Scenario D: 0033 flags existing chores once.
# An install from before 0033 has requires_approval DEFAULT false, and its
# chores must come out flagged. A chore a parent unflags afterwards must stay
# unflagged when the migrations replay.
# ----------------------------------------------------------------------------
log "=== Scenario D: 0033 flags existing chores once ==="

log "Simulate a pre-0033 install with one unflagged chore..."
psql_exec "
ALTER TABLE chores ALTER COLUMN requires_approval SET DEFAULT false;
INSERT INTO chores (title, category, frequency) VALUES ('Replay chore', 'other', 'daily');
DELETE FROM public.__prism_migrations;
"
run_migrate

FLAG=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT requires_approval FROM chores WHERE title = 'Replay chore'")
if [ "$FLAG" != "t" ]; then
  echo "ERROR: 0033 did not flag an existing chore (got '$FLAG')" >&2
  exit 1
fi

log "Unflag it, then replay every migration..."
psql_exec "
UPDATE chores SET requires_approval = false WHERE title = 'Replay chore';
DELETE FROM public.__prism_migrations;
"
run_migrate

FLAG=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT requires_approval FROM chores WHERE title = 'Replay chore'")
if [ "$FLAG" != "f" ]; then
  echo "ERROR: replaying 0033 re-flagged a chore that was unflagged (got '$FLAG')" >&2
  exit 1
fi

log "Scenario D: PASS"

# ----------------------------------------------------------------------------
# Scenario E: 0036 keeps existing dashboards on the separate screensaver.
# An install from before 0036 has no screensaver_mode column. Its dashboards
# must come out 'separate', a dashboard created afterwards must be 'calm', and
# a replay must not undo a mode someone has since picked.
# ----------------------------------------------------------------------------
log "=== Scenario E: 0036 existing dashboards stay separate ==="

layout_mode() {
  docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
    "SELECT screensaver_mode FROM layouts WHERE name = '$1'"
}

log "Simulate a pre-0036 install with one dashboard..."
psql_exec "
ALTER TABLE layouts DROP COLUMN IF EXISTS screensaver_mode;
INSERT INTO layouts (name, widgets) VALUES ('Old dashboard', '[]'::jsonb);
DELETE FROM public.__prism_migrations;
"
run_migrate

psql_exec "INSERT INTO layouts (name, widgets) VALUES ('New dashboard', '[]'::jsonb);"
OLD=$(layout_mode 'Old dashboard')
NEW=$(layout_mode 'New dashboard')
if [ "$OLD" != "separate" ] || [ "$NEW" != "calm" ]; then
  echo "ERROR: 0036 gave old='$OLD' new='$NEW' (want separate, calm)" >&2
  exit 1
fi

log "Switch the old one to calm, then replay every migration..."
psql_exec "
UPDATE layouts SET screensaver_mode = 'calm' WHERE name = 'Old dashboard';
DELETE FROM public.__prism_migrations;
"
run_migrate
OLD=$(layout_mode 'Old dashboard')
if [ "$OLD" != "calm" ]; then
  echo "ERROR: replaying 0036 reset a picked mode (got '$OLD')" >&2
  exit 1
fi

log "Scenario E: PASS"

# ----------------------------------------------------------------------------
# Scenario F: 0039 moves the idle background onto the dashboard.
# An install from before 0039 has screensaver_mode on each dashboard and a
# background on each saved screen. Calm becomes this dashboard, separate
# becomes photos, and a separate dashboard shown on a screen set to the sky
# takes that screen's choice. A replay must not undo a background picked since.
# ----------------------------------------------------------------------------
log "=== Scenario F: 0039 idle background from mode + screen ==="

idle_bg() {
  docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
    "SELECT idle_background::text FROM layouts WHERE name = '$1'"
}
expect_bg() {
  local got
  got=$(idle_bg "$1")
  if [ "$got" != "$2" ]; then
    echo "ERROR: 0039 gave '$1' = $got (want $2)" >&2
    exit 1
  fi
}

log "Simulate a pre-0039 install: four dashboards, three saved screens..."
psql_exec "
ALTER TABLE layouts DROP COLUMN IF EXISTS idle_background;
UPDATE layouts SET is_default = false;
INSERT INTO layouts (name, widgets, screensaver_mode) VALUES
  ('F calm', '[]'::jsonb, 'calm'),
  ('F photos', '[]'::jsonb, 'separate'),
  ('F night', '[]'::jsonb, 'separate'),
  ('F calm sky', '[]'::jsonb, 'calm');
INSERT INTO layouts (name, widgets, screensaver_mode, is_default) VALUES
  ('F default', '[]'::jsonb, 'separate', true);
INSERT INTO displays (name, settings, dashboard_id) VALUES
  ('Hall', '{\"prism-screensaver-backdrop\": \"skyAtNight\"}'::jsonb, (SELECT id FROM layouts WHERE name = 'F night')),
  ('Den', '{\"prism-screensaver-backdrop\": \"sky\"}'::jsonb, (SELECT id FROM layouts WHERE name = 'F night')),
  ('Porch', '{\"prism-screensaver-backdrop\": \"skyAtNight\"}'::jsonb, (SELECT id FROM layouts WHERE name = 'F calm sky')),
  ('Attic', '{\"prism-screensaver-backdrop\": \"sky\"}'::jsonb, NULL);
DELETE FROM public.__prism_migrations;
"
run_migrate

expect_bg 'F calm' '{"source": "dashboard"}'
expect_bg 'F photos' '{"source": "photos"}'
expect_bg 'F night' '{"day": "photos", "night": "sky", "switch": {"by": "sun", "dawnOffset": 0, "duskOffset": 0}}'
expect_bg 'F calm sky' '{"source": "dashboard"}'
expect_bg 'F default' '{"source": "sky"}'

psql_exec "INSERT INTO layouts (name, widgets) VALUES ('F new', '[]'::jsonb);"
expect_bg 'F new' '{"source": "dashboard"}'

log "Pick a new background for one, then replay every migration..."
psql_exec "
UPDATE layouts SET idle_background = '{\"source\": \"sky\"}'::jsonb WHERE name = 'F photos';
DELETE FROM public.__prism_migrations;
"
run_migrate
expect_bg 'F photos' '{"source": "sky"}'
expect_bg 'F night' '{"day": "photos", "night": "sky", "switch": {"by": "sun", "dawnOffset": 0, "duskOffset": 0}}'

log "Scenario F: PASS"

# ----------------------------------------------------------------------------
# Scenario G: 0050 retires the Calendar view.
# A dashboard saved as the Calendar ready-made layout becomes a regular grid
# dashboard with the same widgets. Today and grid dashboards are left alone.
# ----------------------------------------------------------------------------
log "=== Scenario G: 0050 Calendar view becomes a grid dashboard ==="

layout_view() {
  docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
    "SELECT view || '|' || widgets::text FROM layouts WHERE name = '$1'"
}

psql_exec "
INSERT INTO layouts (name, widgets, view) VALUES
  ('G calendar', '[{\"i\": \"calendar\", \"x\": 0, \"y\": 5, \"w\": 32, \"h\": 22}]'::jsonb, 'calendar'),
  ('G today', '[{\"i\": \"clock\", \"x\": 0, \"y\": 0, \"w\": 12, \"h\": 5}]'::jsonb, 'today');
DELETE FROM public.__prism_migrations;
"
run_migrate
GOT=$(layout_view 'G calendar')
if [ "$GOT" != 'grid|[{"h": 22, "i": "calendar", "w": 32, "x": 0, "y": 5}]' ]; then
  echo "ERROR: 0050 gave the Calendar dashboard '$GOT' (want grid, same widgets)" >&2
  exit 1
fi
GOT=$(layout_view 'G today')
case "$GOT" in today\|*) ;; *) echo "ERROR: 0050 changed Today ('$GOT')" >&2; exit 1 ;; esac

log "Scenario G: PASS"

# ----------------------------------------------------------------------------
# Scenario H: a v1.30.1 install upgrades to what it showed (#1154).
# The database is built by v1.30.1 itself: its init schema and its own
# migrate.js, from the release tag. Its dashboards, as v1.30.1 saved them,
# then go through every migration since. Each must come out on the grid,
# resting over photos with the screensaver arrangement it had, the default
# still the default, and nothing added (no Today, no other dashboard).
# ----------------------------------------------------------------------------
reset_pg
log "=== Scenario H: v1.30.1 install upgrades to what it showed ==="

OLD_TAG="v1.30.1"
if ! git rev-parse -q --verify "refs/tags/$OLD_TAG" >/dev/null; then
  git fetch -q --depth 1 origin "refs/tags/$OLD_TAG:refs/tags/$OLD_TAG"
fi
OLD_DIR="$(mktemp -d)"
git archive "$OLD_TAG" src/lib/db/init drizzle scripts/migrate.js | tar -x -C "$OLD_DIR"
# v1.30.1's migrate.js calls require('postgres') as the function postgres 3
# exported. postgres 4 is an ES module whose require() gives its namespace, so
# the old script gets a shim beside it that hands over the default export.
mkdir -p "$OLD_DIR/node_modules/postgres"
echo '{"name":"postgres","main":"index.js"}' > "$OLD_DIR/node_modules/postgres/package.json"
echo "const m = require('${REPO_ROOT}/node_modules/postgres'); module.exports = m.default || m;" \
  > "$OLD_DIR/node_modules/postgres/index.js"

INIT_DIR_SAVED="$INIT_DIR"
INIT_DIR="$OLD_DIR/src/lib/db/init"
start_pg
INIT_DIR="$INIT_DIR_SAVED"

log "Bring it up to v1.30.1 with v1.30.1's own migrate.js..."
DATABASE_URL="postgresql://prism:${DB_PASS}@localhost:${TEST_PORT}/prism" \
  NODE_PATH="${REPO_ROOT}/node_modules" node "$OLD_DIR/scripts/migrate.js"

log "Two dashboards as v1.30.1 saved them: the default, edited (its screensaver saved), and one by link, never edited..."
psql_exec "
INSERT INTO layouts (name, slug, is_default, widgets, screensaver_widgets) VALUES
  ('H kitchen', 'kitchen', true,
   '[{\"i\": \"calendar\", \"x\": 0, \"y\": 0, \"w\": 32, \"h\": 27}, {\"i\": \"clock\", \"x\": 32, \"y\": 0, \"w\": 16, \"h\": 8}]'::jsonb,
   '[{\"i\": \"clock\", \"x\": 2, \"y\": 2, \"w\": 16, \"h\": 10, \"visible\": true}]'::jsonb),
  ('H hall', 'hall', false,
   '[{\"i\": \"weather\", \"x\": 0, \"y\": 0, \"w\": 24, \"h\": 24}]'::jsonb,
   NULL);
"
snapshot() {
  docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
    "SELECT string_agg(name || '|' || COALESCE(slug, '') || '|' || is_default || '|' || widgets::text || '|' || COALESCE(screensaver_widgets::text, 'null'), E'\n' ORDER BY name) FROM layouts"
}
BEFORE=$(snapshot)

log "Upgrade with this checkout's migrate.js..."
run_migrate

AFTER=$(snapshot)
if [ "$BEFORE" != "$AFTER" ]; then
  echo "ERROR: the upgrade changed a v1.30.1 dashboard or added one" >&2
  echo "  BEFORE: $BEFORE" >&2
  echo "  AFTER:  $AFTER" >&2
  exit 1
fi
SHAPE=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT string_agg(name || '|' || view || '|' || idle_background::text, E'\n' ORDER BY name) FROM layouts")
WANT=$'H hall|grid|{"source": "photos"}\nH kitchen|grid|{"source": "photos"}'
if [ "$SHAPE" != "$WANT" ]; then
  echo "ERROR: upgraded dashboards are not grids resting over photos:" >&2
  echo "$SHAPE" >&2
  exit 1
fi
SCREENS=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT count(*) FROM displays")
if [ "$SCREENS" != "0" ]; then
  echo "ERROR: the upgrade named a screen ($SCREENS)" >&2
  exit 1
fi
# 0057 (#1345): the household starting day is the default dashboard's look,
# photos on a v1.30.1 upgrade, not darker.
HOUSE=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT bool_and(value = '{\"day\": \"photos\", \"night\": \"photos\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 30, \"dawnOffset\": -30}, \"nightLevel\": 0}'::jsonb) FROM settings WHERE key = 'screenStartingDay'")
if [ "$HOUSE" != "t" ]; then
  echo "ERROR: a v1.30.1 upgrade's household starting day is not photos, not darker (got '$HOUSE')" >&2
  exit 1
fi

log "And a replay is a no-op on it..."
psql_exec "DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';"
run_migrate
if [ "$(snapshot)" != "$BEFORE" ]; then
  echo "ERROR: replaying the migrations changed an upgraded dashboard" >&2
  exit 1
fi
rm -rf "$OLD_DIR"

log "Scenario H: PASS"

# ----------------------------------------------------------------------------
# Scenario I: 0051 names the built-in dashboard Glance (#1187).
# The built-in (view today) still called Today becomes Glance, with its slug
# kept. One the household renamed, and a grid dashboard someone called Today,
# keep their names. A replay changes nothing more.
# ----------------------------------------------------------------------------
log "=== Scenario I: 0051 Today becomes Glance ==="

psql_exec "
INSERT INTO layouts (name, slug, widgets, view) VALUES
  ('Today', 'today', '[]'::jsonb, 'today'),
  ('I mornings', 'i-mornings', '[]'::jsonb, 'today'),
  ('Today', 'i-grid-today', '[]'::jsonb, 'grid');
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
names() {
  docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
    "SELECT string_agg(slug || '|' || view || '|' || name, E'\n' ORDER BY slug) FROM layouts WHERE slug IN ('today', 'i-mornings', 'i-grid-today')"
}
WANT=$'i-grid-today|grid|Today\ni-mornings|today|I mornings\ntoday|today|Glance'
GOT=$(names)
if [ "$GOT" != "$WANT" ]; then
  echo "ERROR: 0051 named the dashboards:" >&2
  echo "$GOT" >&2
  exit 1
fi
psql_exec "DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';"
run_migrate
if [ "$(names)" != "$WANT" ]; then
  echo "ERROR: replaying 0051 changed the names again" >&2
  exit 1
fi

log "Scenario I: PASS"

# ----------------------------------------------------------------------------
# Scenario J: 0052 adds what a member signs in with (#1197).
# Every member already there has a PIN ('digits'); a replay changes nothing.
# ----------------------------------------------------------------------------
log "=== Scenario J: 0052 members keep their PINs ==="

KINDS=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c \
  "SELECT count(*) || '|' || count(*) FILTER (WHERE pin_kind = 'digits') FROM users")
TOTAL=${KINDS%%|*}
if [ "$KINDS" != "$TOTAL|$TOTAL" ]; then
  echo "ERROR: 0052 left members without a PIN kind: $KINDS (all|digits)" >&2
  exit 1
fi
psql_exec "DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';"
run_migrate
if [ "$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT count(*) FILTER (WHERE pin_kind <> 'digits') FROM users")" != "0" ]; then
  echo "ERROR: replaying 0052 changed a member's PIN kind" >&2
  exit 1
fi

log "Scenario J: PASS"
# ----------------------------------------------------------------------------
# Scenario K: 0053 lets a task have subtasks (#1200).
# A subtask points at its parent; deleting the parent deletes the subtasks,
# and leaves every other task alone. A replay changes nothing.
# ----------------------------------------------------------------------------
log "=== Scenario K: 0053 subtasks go with their parent ==="

psql_exec "
INSERT INTO tasks (id, title) VALUES ('00000000-0000-0000-0000-00000000a001', 'K parent'), ('00000000-0000-0000-0000-00000000a009', 'K other');
INSERT INTO tasks (title, parent_id) VALUES ('K sub 1', '00000000-0000-0000-0000-00000000a001'), ('K sub 2', '00000000-0000-0000-0000-00000000a001');
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
psql_exec "DELETE FROM tasks WHERE id = '00000000-0000-0000-0000-00000000a001';"
LEFT=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT string_agg(title, ',' ORDER BY title) FROM tasks WHERE title LIKE 'K %'")
if [ "$LEFT" != "K other" ]; then
  echo "ERROR: deleting a parent left '$LEFT' (want only K other)" >&2
  exit 1
fi

log "Scenario K: PASS"

# ----------------------------------------------------------------------------
# Scenario L: 0040 turns CalDAV calendars on once (#1228).
# A CalDAV calendar from before 0040 has Show in Add Event off and comes out
# on. One a parent switches off afterwards stays off when migrations replay.
# ----------------------------------------------------------------------------
log "=== Scenario L: 0040 turns CalDAV calendars on once ==="

psql_exec "
COMMENT ON COLUMN calendar_sources.show_in_event_modal IS NULL;
INSERT INTO calendar_sources (provider, source_calendar_id, dashboard_calendar_name, show_in_event_modal)
  VALUES ('caldav', 'l-cal', 'L calendar', false);
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
ON=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT show_in_event_modal FROM calendar_sources WHERE source_calendar_id = 'l-cal'")
if [ "$ON" != "t" ]; then
  echo "ERROR: 0040 did not turn on an existing CalDAV calendar (got '$ON')" >&2
  exit 1
fi

log "Switch it off, then replay every migration..."
psql_exec "
UPDATE calendar_sources SET show_in_event_modal = false WHERE source_calendar_id = 'l-cal';
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
ON=$(docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "SELECT show_in_event_modal FROM calendar_sources WHERE source_calendar_id = 'l-cal'")
if [ "$ON" != "f" ]; then
  echo "ERROR: replaying 0040 turned back on a calendar that was switched off (got '$ON')" >&2
  exit 1
fi

log "Scenario L: PASS"

# ----------------------------------------------------------------------------
# Scenario M: 0054 gives the household its first timeline (#1266).
# There is exactly one after the first run and still one after a replay. It
# takes the default dashboard's idle background, so an upgraded install keeps
# its screensaver. A screen loses the old schedule setting, and a screen on a
# deleted timeline falls back to the first (its timeline_id goes null).
# ----------------------------------------------------------------------------
log "=== Scenario M: 0054 the first timeline ==="

q() { docker exec "$CONTAINER_NAME" psql -U prism -d prism -t -A -c "$1"; }
psql_exec "
DELETE FROM timelines;
UPDATE layouts SET is_default = false;
INSERT INTO layouts (name, widgets, is_default, idle_background) VALUES ('M default', '[]'::jsonb, true, '{\"source\": \"photos\"}'::jsonb);
INSERT INTO displays (name, settings) VALUES ('M wall', '{\"prism-screen-schedule\": \"[]\", \"prism-screensaver-timeout\": \"60\"}'::jsonb);
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
GOT=$(q "SELECT count(*) || '|' || min(name) || '|' || min(idle_background->>'source') FROM timelines")
if [ "$GOT" != "1|Main|photos" ]; then
  echo "ERROR: 0054 made the first timeline as '$GOT' (want 1|Main|photos)" >&2
  exit 1
fi
# Less the day 0057 writes for every screen (Scenario P).
SETTINGS=$(q "SELECT (settings - 'prism-screen-day')::text FROM displays WHERE name = 'M wall'")
if [ "$SETTINGS" != '{"prism-screensaver-timeout": "60"}' ]; then
  echo "ERROR: 0054 left the screen's settings as $SETTINGS" >&2
  exit 1
fi

log "A second timeline, a screen on it, then replay and delete it..."
psql_exec "
INSERT INTO timelines (id, name, position) VALUES ('00000000-0000-0000-0000-00000000b002', 'M other', 1);
UPDATE displays SET timeline_id = '00000000-0000-0000-0000-00000000b002' WHERE name = 'M wall';
DELETE FROM public.__prism_migrations WHERE name <> '0000_upgrade';
"
run_migrate
if [ "$(q "SELECT count(*) FROM timelines")" != "2" ]; then
  echo "ERROR: replaying 0054 added a timeline" >&2
  exit 1
fi
psql_exec "DELETE FROM timelines WHERE id = '00000000-0000-0000-0000-00000000b002';"
if [ "$(q "SELECT coalesce(timeline_id::text, 'first') FROM displays WHERE name = 'M wall'")" != "first" ]; then
  echo "ERROR: a screen on a deleted timeline did not fall back to the first" >&2
  exit 1
fi

log "Scenario M: PASS"

# ----------------------------------------------------------------------------
# Scenario N: 0055 each dashboard's own resting and night look (#1281). A
# first timeline never changed since 0054 made it leaves each dashboard its
# own look; one that was changed gives every dashboard its look, once. A
# replay leaves a look changed since alone.
# ----------------------------------------------------------------------------
log "=== Scenario N: 0055 each dashboard's own day ==="

FIRST="(SELECT id FROM timelines ORDER BY position, created_at LIMIT 1)"
psql_exec "
COMMENT ON COLUMN timelines.idle_background IS NULL;
UPDATE timelines SET idle_background = '{\"day\": \"photos\", \"night\": \"sky\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 30, \"dawnOffset\": -30}}'::jsonb,
  updated_at = created_at WHERE id = $FIRST;
INSERT INTO layouts (name, widgets, idle_background) VALUES ('N one', '[]'::jsonb, '{\"source\": \"dashboard\"}'::jsonb);
INSERT INTO layouts (name, widgets, idle_background) VALUES ('N two', '[]'::jsonb, '{\"source\": \"off\"}'::jsonb);
DELETE FROM public.__prism_migrations WHERE name = '0055_dashboard_own_day';
"
run_migrate
GOT=$(q "SELECT string_agg(idle_background::text, ',' ORDER BY name) FROM layouts WHERE name IN ('N one', 'N two')")
if [ "$GOT" != '{"source": "dashboard"},{"source": "off"}' ]; then
  echo "ERROR: 0055 changed dashboards' own looks for a timeline nobody changed (got '$GOT')" >&2
  exit 1
fi

log "The first timeline changed since it was made: every dashboard takes its look..."
psql_exec "
COMMENT ON COLUMN timelines.idle_background IS NULL;
UPDATE timelines SET updated_at = created_at + interval '1 day' WHERE id = $FIRST;
DELETE FROM public.__prism_migrations WHERE name = '0055_dashboard_own_day';
"
run_migrate
GOT=$(q "SELECT string_agg(idle_background->>'night', ',' ORDER BY name) FROM layouts WHERE name IN ('N one', 'N two')")
if [ "$GOT" != "sky,sky" ]; then
  echo "ERROR: 0055 gave the dashboards the night looks '$GOT' (want sky,sky)" >&2
  exit 1
fi

log "Change one dashboard's look, then replay 0055..."
psql_exec "
UPDATE layouts SET idle_background = '{\"source\": \"off\"}'::jsonb WHERE name = 'N two';
DELETE FROM public.__prism_migrations WHERE name = '0055_dashboard_own_day';
"
run_migrate
if [ "$(q "SELECT idle_background->>'source' FROM layouts WHERE name = 'N two'")" != "off" ]; then
  echo "ERROR: replaying 0055 wrote over a dashboard's look changed since" >&2
  exit 1
fi

log "Scenario N: PASS"

# ----------------------------------------------------------------------------
# Scenario O: 0056 a screen's dashboard and switches (#1282). Each screen
# takes its timeline's dashboard and placements, as set-times switches; one on
# no timeline takes the first's. Runs once: a replay leaves later changes.
# ----------------------------------------------------------------------------
log "=== Scenario O: 0056 a screen's dashboard and switches ==="

psql_exec "
ALTER TABLE displays DROP COLUMN IF EXISTS switches;
DELETE FROM timelines;
INSERT INTO layouts (id, name, widgets) VALUES
  ('00000000-0000-0000-0000-00000000c0a1', 'O kitchen', '[]'::jsonb),
  ('00000000-0000-0000-0000-00000000c0a2', 'O bus', '[]'::jsonb),
  ('00000000-0000-0000-0000-00000000c0a3', 'O hall', '[]'::jsonb);
INSERT INTO timelines (id, name, position, dashboard_id, placements) VALUES
  ('00000000-0000-0000-0000-00000000c0b1', 'O main', 0, '00000000-0000-0000-0000-00000000c0a1',
   '[{\"days\": [1, 2, 3, 4, 5], \"from\": \"07:15\", \"to\": \"08:00\", \"dashboardId\": \"00000000-0000-0000-0000-00000000c0a2\"}]'::jsonb),
  ('00000000-0000-0000-0000-00000000c0b2', 'O quiet', 1, '00000000-0000-0000-0000-00000000c0a3', '[]'::jsonb);
INSERT INTO displays (name, timeline_id) VALUES ('O one', NULL), ('O two', '00000000-0000-0000-0000-00000000c0b2');
DELETE FROM public.__prism_migrations WHERE name = '0056_screen_switches';
"
run_migrate
GOT=$(q "SELECT string_agg(name || '=' || coalesce(dashboard_id::text, 'default') || ':' || switches::text, ' | ' ORDER BY name) FROM displays WHERE name IN ('O one', 'O two')")
WANT='O one=00000000-0000-0000-0000-00000000c0a1:[{"to": "08:00", "days": [1, 2, 3, 4, 5], "from": "07:15", "when": "times", "dashboardId": "00000000-0000-0000-0000-00000000c0a2"}] | O two=00000000-0000-0000-0000-00000000c0a3:[]'
if [ "$GOT" != "$WANT" ]; then
  echo "ERROR: 0056 gave the screens '$GOT'" >&2
  echo "       want '$WANT'" >&2
  exit 1
fi

log "Change a screen's switches, then replay 0056..."
psql_exec "
UPDATE displays SET switches = '[]'::jsonb, dashboard_id = NULL WHERE name = 'O one';
DELETE FROM public.__prism_migrations WHERE name = '0056_screen_switches';
"
run_migrate
if [ "$(q "SELECT coalesce(dashboard_id::text, 'default') || ':' || switches::text FROM displays WHERE name = 'O one'")" != "default:[]" ]; then
  echo "ERROR: replaying 0056 wrote over a screen's dashboard or switches changed since" >&2
  exit 1
fi

log "Scenario O: PASS"

# ----------------------------------------------------------------------------
# Scenario P: 0057 the screen owns its day (#1345). One check per row of the
# migration table:
#   1. each named screen's day comes from its normal dashboard's idle look,
#      the default dashboard's when it shows the household's;
#   2. its prism-screensaver-dim becomes the night level (none is 0), and the
#      key goes;
#   3. a screen whose switch went to a dashboard that idled differently takes
#      its normal dashboard's look, and is logged;
#   4. the household starting day is seeded from the default dashboard, not
#      darker, only when there is none;
#   5. dashboards, switches, the default and each dashboard's own idle look
#      are left as they were.
# Runs once per screen: a replay leaves a day changed since alone.
# ----------------------------------------------------------------------------
log "=== Scenario P: 0057 the screen owns its day ==="

DAY="'{\"day\": \"photos\", \"night\": \"sky\", \"switch\": {\"by\": \"clock\", \"from\": \"21:00\", \"to\": \"06:30\"}}'::jsonb"
psql_exec "
UPDATE layouts SET is_default = false;
INSERT INTO layouts (id, name, widgets, is_default, idle_background) VALUES
  ('00000000-0000-0000-0000-00000000d0a1', 'P main', '[]'::jsonb, true, '{\"source\": \"dashboard\"}'::jsonb),
  ('00000000-0000-0000-0000-00000000d0a2', 'P hall', '[]'::jsonb, false, $DAY),
  ('00000000-0000-0000-0000-00000000d0a3', 'P bus', '[]'::jsonb, false, '{\"source\": \"off\"}'::jsonb),
  ('00000000-0000-0000-0000-00000000d0a4', 'P same', '[]'::jsonb, false, '{\"source\": \"dashboard\"}'::jsonb);
INSERT INTO displays (name, dashboard_id, switches, settings) VALUES
  ('P default', NULL,
   '[{\"when\": \"times\", \"days\": [1], \"from\": \"07:00\", \"to\": \"08:00\", \"dashboardId\": \"00000000-0000-0000-0000-00000000d0a4\"}]'::jsonb,
   '{\"prism-screensaver-timeout\": \"120\"}'::jsonb),
  ('P hallway', '00000000-0000-0000-0000-00000000d0a2',
   '[{\"when\": \"times\", \"days\": [1], \"from\": \"07:00\", \"to\": \"08:00\", \"dashboardId\": \"00000000-0000-0000-0000-00000000d0a3\"}]'::jsonb,
   '{\"prism-screensaver-dim\": \"0.75\"}'::jsonb);
DELETE FROM settings WHERE key = 'screenStartingDay';
"
layouts_snapshot() { q "SELECT string_agg(name || '|' || is_default || '|' || idle_background::text || '|' || coalesce(screensaver_widgets::text, 'null'), E'\n' ORDER BY name) FROM layouts WHERE name LIKE 'P %'"; }
plans_snapshot() { q "SELECT string_agg(name || '|' || coalesce(dashboard_id::text, 'default') || '|' || switches::text, E'\n' ORDER BY name) FROM displays WHERE name LIKE 'P %'"; }
LAYOUTS_BEFORE=$(layouts_snapshot)
PLANS_BEFORE=$(plans_snapshot)
psql_exec "DELETE FROM public.__prism_migrations WHERE name = '0057_screen_owns_day';"
OUT=$(run_migrate 2>&1)
echo "$OUT"

day_is() { q "SELECT (settings->>'prism-screen-day')::jsonb = $2 FROM displays WHERE name = '$1'"; }

log "Row 1: each screen's day is its normal dashboard's idle look..."
if [ "$(day_is 'P default' "'{\"day\": \"dashboard\", \"night\": \"dashboard\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 30, \"dawnOffset\": -30}, \"nightLevel\": 0}'::jsonb")" != "t" ]; then
  echo "ERROR: 0057 gave the screen on the household's dashboard $(q "SELECT settings->>'prism-screen-day' FROM displays WHERE name = 'P default'")" >&2
  exit 1
fi
if [ "$(day_is 'P hallway' "'{\"day\": \"photos\", \"night\": \"sky\", \"switch\": {\"by\": \"clock\", \"from\": \"21:00\", \"to\": \"06:30\"}, \"nightLevel\": 75}'::jsonb")" != "t" ]; then
  echo "ERROR: 0057 gave the screen on its own dashboard $(q "SELECT settings->>'prism-screen-day' FROM displays WHERE name = 'P hallway'")" >&2
  exit 1
fi

log "Row 2: the dim value moved into the night level and its key is gone..."
GOT=$(q "SELECT string_agg(name || '=' || (settings ? 'prism-screensaver-dim') || ',' || ((settings->>'prism-screen-day')::jsonb->>'nightLevel') || ',' || coalesce(settings->>'prism-screensaver-timeout', '-') || ',' || (settings_updated_at IS NOT NULL), ' ' ORDER BY name) FROM displays WHERE name LIKE 'P %'")
if [ "$GOT" != "P default=false,0,120,true P hallway=false,75,-,true" ]; then
  echo "ERROR: 0057 left the screens' settings as '$GOT'" >&2
  exit 1
fi

log "Row 3: the screen whose switch idled differently is logged, the other is not..."
if ! grep -q '0057: screen "P hallway" idled differently during a switch' <<<"$OUT"; then
  echo "ERROR: 0057 did not log the screen whose switched-to dashboard idled differently" >&2
  exit 1
fi
if grep -q '0057: screen "P default"' <<<"$OUT"; then
  echo "ERROR: 0057 logged a screen whose switch idled the same" >&2
  exit 1
fi

log "Row 4: the household starting day is the default dashboard's, not darker..."
HOUSE=$(q "SELECT bool_and(value = '{\"day\": \"dashboard\", \"night\": \"dashboard\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 30, \"dawnOffset\": -30}, \"nightLevel\": 0}'::jsonb) || '|' || count(*) FROM settings WHERE key = 'screenStartingDay'")
if [ "$HOUSE" != "true|1" ]; then
  echo "ERROR: 0057 seeded the household starting day as $(q "SELECT value::text FROM settings WHERE key = 'screenStartingDay'")" >&2
  exit 1
fi

log "Row 5: dashboards, the default, their own looks and the screens' switches are unchanged..."
if [ "$(layouts_snapshot)" != "$LAYOUTS_BEFORE" ] || [ "$(plans_snapshot)" != "$PLANS_BEFORE" ]; then
  echo "ERROR: 0057 changed a dashboard or a screen's dashboard or switches" >&2
  exit 1
fi

log "Change a screen's day and the household's, then replay 0057..."
psql_exec "
UPDATE displays SET settings = jsonb_set(settings, '{prism-screen-day}', to_jsonb('{\"day\": \"off\", \"night\": \"off\", \"switch\": {\"by\": \"sun\", \"duskOffset\": 0, \"dawnOffset\": 0}, \"nightLevel\": 25}'::text)) WHERE name = 'P hallway';
UPDATE settings SET value = jsonb_set(value, '{nightLevel}', '50') WHERE key = 'screenStartingDay';
DELETE FROM public.__prism_migrations WHERE name = '0057_screen_owns_day';
"
OUT=$(run_migrate 2>&1)
if [ "$(q "SELECT (settings->>'prism-screen-day')::jsonb->>'day' FROM displays WHERE name = 'P hallway'")" != "off" ] \
  || [ "$(q "SELECT value->>'nightLevel' FROM settings WHERE key = 'screenStartingDay'")" != "50" ]; then
  echo "ERROR: replaying 0057 wrote over a day changed since" >&2
  exit 1
fi
if grep -q '0057: screen' <<<"$OUT"; then
  echo "ERROR: replaying 0057 logged a screen it did not change" >&2
  exit 1
fi

log "Scenario P: PASS"

# ----------------------------------------------------------------------------
# Scenario Q: schema parity (#1531)
# ----------------------------------------------------------------------------
# One database from today's SQL schema, one from the v1.0 release's SQL schema
# (the start 0000_upgrade says it covers) with every migration replayed on top.
# scripts/schema-parity.ts compares the two with each other and with schema.ts:
# tables, columns, types, nullability, defaults and indexes.
log "=== Scenario Q: schema.ts, the SQL schema and the migrations agree ==="
reset_pg
start_pg
run_migrate >/dev/null

PARITY_BASE=d23d60f4550508c9feadcd7f6fc908d84438d6e0
git cat-file -e "${PARITY_BASE}^{commit}" 2>/dev/null || git fetch -q --depth=1 origin "$PARITY_BASE"
docker exec "$CONTAINER_NAME" createdb -U prism upgraded
for f in 01-init.sql 02-schema.sql; do
  git show "${PARITY_BASE}:src/lib/db/init/${f}" \
    | docker exec -i "$CONTAINER_NAME" psql -q -U prism -d upgraded -v ON_ERROR_STOP=1 >/dev/null 2>&1
done
DATABASE_URL="postgresql://prism:${DB_PASS}@localhost:${TEST_PORT}/upgraded" node "$MIGRATE_SCRIPT" >/dev/null

FRESH_URL="postgresql://prism:${DB_PASS}@localhost:${TEST_PORT}/prism" \
UPGRADED_URL="postgresql://prism:${DB_PASS}@localhost:${TEST_PORT}/upgraded" \
  npx tsx scripts/schema-parity.ts

log "Scenario Q: PASS"

# ----------------------------------------------------------------------------
echo
echo "=========================================="
echo "  All migration-replay scenarios passed"
echo "=========================================="
