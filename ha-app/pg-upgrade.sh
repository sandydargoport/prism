#!/bin/sh
# Brings a bundled Postgres data directory up to the image's Postgres major
# (#1570). The image's unversioned `postgresql` package follows the Alpine
# base, so an add-on update can ship a newer major than the one that created
# /data/postgres, and Postgres refuses to open another major's data.
#
# Usage: pg-upgrade.sh <data dir>   (run as root, server stopped)
#
# - Same major, or no cluster yet: does nothing.
# - Older major whose binaries the image keeps: pg_upgrade into a new
#   directory, then swaps it in. The old directory is kept beside it as
#   <data dir>.pg<old major> until someone removes it.
# - Anything else: exits non-zero without touching the data.

set -eu

PG_DATA="$1"
LIBEXEC="${PG_LIBEXEC:-/usr/libexec}"

log() { echo "[prism-addon] $*"; }

[ -f "$PG_DATA/PG_VERSION" ] || exit 0

OLD="$(cat "$PG_DATA/PG_VERSION")"
NEW="$("$LIBEXEC/postgresql/postgres" --version | sed -E 's/.* ([0-9]+)(\.[0-9]+)?.*/\1/')"

[ "$OLD" = "$NEW" ] && exit 0

OLD_BIN="$LIBEXEC/postgresql$OLD"
NEW_BIN="$LIBEXEC/postgresql$NEW"

if [ "$OLD" -gt "$NEW" ]; then
    log "the data in $PG_DATA is from Postgres $OLD, newer than this image's Postgres $NEW; not touching it"
    exit 1
fi
if [ ! -x "$OLD_BIN/postgres" ]; then
    log "the data in $PG_DATA is from Postgres $OLD, and this image has no Postgres $OLD to upgrade it from; not touching it"
    exit 1
fi

NEW_DIR="$PG_DATA.upgrading"
KEEP_DIR="$PG_DATA.pg$OLD"
WORK_DIR="$(dirname "$PG_DATA")/pg-upgrade-work"

if [ -e "$KEEP_DIR" ]; then
    log "$KEEP_DIR already exists; move it away to let the upgrade run"
    exit 1
fi

log "Upgrading the bundled database from Postgres $OLD to $NEW (the old data stays in $KEEP_DIR)"

rm -rf "$NEW_DIR" "$WORK_DIR"
mkdir -p "$NEW_DIR" "$WORK_DIR"
chown postgres:postgres "$NEW_DIR" "$WORK_DIR"
chmod 700 "$NEW_DIR"

# The same options run.sh gives initdb on first boot, so pg_upgrade finds
# matching encoding and locale. Checksums must match the old data too:
# Postgres 18 turned them on by default, so data made by 17 has none.
CHECKSUMS=--data-checksums
if sudo -u postgres "$OLD_BIN/pg_controldata" "$PG_DATA" | grep -qE '^Data page checksum version: +0$'; then
    CHECKSUMS=--no-data-checksums
fi
sudo -u postgres "$NEW_BIN/initdb" -D "$NEW_DIR" --auth=trust --encoding=UTF8 --no-locale "$CHECKSUMS" >/dev/null

# pg_upgrade writes its logs into the current directory.
if ! (cd "$WORK_DIR" && sudo -u postgres "$NEW_BIN/pg_upgrade" \
        -b "$OLD_BIN" -B "$NEW_BIN" -d "$PG_DATA" -D "$NEW_DIR" \
        -s /tmp); then
    log "pg_upgrade failed; the data in $PG_DATA is unchanged. Its logs:"
    find "$WORK_DIR" "$NEW_DIR" -name '*.log' -exec cat {} + >&2 2>/dev/null || true
    rm -rf "$NEW_DIR"
    exit 1
fi

mv "$PG_DATA" "$KEEP_DIR"
mv "$NEW_DIR" "$PG_DATA"
rm -rf "$WORK_DIR"
log "Upgrade to Postgres $NEW done"
