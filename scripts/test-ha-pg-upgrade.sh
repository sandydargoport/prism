#!/usr/bin/env bash
# Checks ha-app/pg-upgrade.sh (#1570) in the add-on's base image: a bundled
# database made by an older Postgres major opens under the image's default
# major with its data, and the cases it must refuse leave the data alone.
#
# Run:  bash scripts/test-ha-pg-upgrade.sh     (needs docker)

set -euo pipefail
cd "$(dirname "$0")/.."

# The packages and default major come from the Dockerfile, so this checks
# what the image actually ships.
PKGS="sudo $(grep -oE 'postgresql[0-9]+(-[a-z]+)?' ha-app/Dockerfile | sort -u | tr '\n' ' ')"
NEW_MAJOR=$(grep -oE 'pg_versions set-default [0-9]+' ha-app/Dockerfile | awk '{print $3}')
OLD_MAJORS=$(grep -oE 'postgresql[0-9]+ ' ha-app/Dockerfile | grep -oE '[0-9]+' | grep -vx "$NEW_MAJOR" | sort -n | tr '\n' ' ')
[ -n "$NEW_MAJOR" ] && [ -n "$OLD_MAJORS" ] || { echo "FAIL: could not read the Postgres majors from ha-app/Dockerfile"; exit 1; }
BASE=$(grep -m1 '^FROM ' ha-app/Dockerfile | awk '{print $2}')

docker run --rm -i -e OLDS="$OLD_MAJORS" -e PKGS="$PKGS" -e NEWMAJ="$NEW_MAJOR" -v "$PWD/ha-app/pg-upgrade.sh:/pg-upgrade.sh:ro" "$BASE" sh -s <<'EOF'
set -eu
apk add -q --no-cache sudo $PKGS && pg_versions set-default $NEWMAJ >/dev/null 2>&1
fail() { echo "FAIL: $*"; exit 1; }
mkdir -p /run/postgresql /data && chown postgres:postgres /run/postgresql /data
for OLD in $OLDS; do
D=/data/pg$OLD/postgres
mkdir -p /data/pg$OLD && chown postgres:postgres /data/pg$OLD
OLDB=/usr/libexec/postgresql$OLD

# A cluster made the way run.sh makes one, by the old major.
sudo -u postgres "$OLDB/initdb" -D "$D" --auth=trust --encoding=UTF8 --no-locale >/dev/null
sudo -u postgres "$OLDB/pg_ctl" -D "$D" -l /data/pg$OLD/old.log -w start >/dev/null
sudo -u postgres "$OLDB/psql" -q -c "CREATE DATABASE prism" \
  -c "\c prism" \
  -c 'CREATE EXTENSION "uuid-ossp"' -c 'CREATE EXTENSION pg_trgm' \
  -c "CREATE TABLE meals (id uuid DEFAULT uuid_generate_v4(), name text)" \
  -c "INSERT INTO meals (name) VALUES ('Lasagna')" >/dev/null
sudo -u postgres "$OLDB/pg_ctl" -D "$D" -w stop >/dev/null

# 1. Upgrade.
sh /pg-upgrade.sh "$D" || fail "the upgrade exited non-zero"
NEW=$(cat "$D/PG_VERSION")
[ "$NEW" != "$OLD" ] || fail "PG_VERSION is still $OLD"
[ "$(cat "$D.pg$OLD/PG_VERSION")" = "$OLD" ] || fail "the old data was not kept in $D.pg$OLD"
sudo -u postgres pg_ctl -D "$D" -l /data/pg$OLD/new.log -w start >/dev/null || { cat /data/pg$OLD/new.log; fail "Postgres $NEW did not start on the upgraded data"; }
ROW=$(sudo -u postgres psql -d prism -tAc "SELECT name FROM meals WHERE similarity(name, 'Lasagna') = 1")
[ "$ROW" = "Lasagna" ] || fail "the row did not survive (got '$ROW')"
sudo -u postgres pg_ctl -D "$D" -w stop >/dev/null
echo "ok: Postgres $OLD data opens under $NEW with its rows and extensions"

done

# 2. Same major: nothing happens.
sh /pg-upgrade.sh "$D" || fail "a same-major start exited non-zero"
[ ! -e "$D.upgrading" ] || fail "a same-major start touched the data"
echo "ok: same major is left alone"

# 3. A major the image cannot read: refused, data untouched.
echo 99 > /data/v; mkdir -p /data/future && cp /data/v /data/future/PG_VERSION
if sh /pg-upgrade.sh /data/future 2>/dev/null; then fail "newer data was not refused"; fi
mkdir -p /data/ancient && echo 11 > /data/ancient/PG_VERSION
if sh /pg-upgrade.sh /data/ancient 2>/dev/null; then fail "data with no binaries to read it was not refused"; fi
[ "$(cat /data/ancient/PG_VERSION)" = 11 ] || fail "refused data was changed"
echo "ok: unreadable majors are refused without changes"
EOF
