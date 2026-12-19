#!/usr/bin/env bash
# Fails when the add-on image could not open the database the last release
# made (#1570). The server major in ha-app/Dockerfile may only move forward,
# and the last release's major must stay installed so pg-upgrade.sh can bring
# existing installs along.
#
# Run:  bash scripts/check-ha-pg-majors.sh   (needs the release tags)

set -euo pipefail
cd "$(dirname "$0")/.."

majors() { grep -oE 'postgresql[0-9]+ ' | grep -oE '[0-9]+' | sort -un; }
server() { grep -oE 'pg_versions set-default [0-9]+' | awk '{print $3}'; }

NOW_SERVER=$(server < ha-app/Dockerfile)
NOW_KEPT=$(majors < ha-app/Dockerfile)
[ -n "$NOW_SERVER" ] || { echo "ERROR: ha-app/Dockerfile sets no default Postgres major (pg_versions set-default N)."; exit 1; }
echo "$NOW_KEPT" | grep -qx "$NOW_SERVER" || { echo "ERROR: the default Postgres $NOW_SERVER is not installed in ha-app/Dockerfile."; exit 1; }

LAST_TAG=$(git tag --list 'v*' --sort=-v:refname | head -1)
[ -n "$LAST_TAG" ] || { echo "No release tag found; nothing to compare."; exit 0; }
# Releases before #1570 installed the unversioned package; 1.32.0 to 1.33.0
# shipped Postgres 19 that way.
LAST_SERVER=$(git show "$LAST_TAG:ha-app/Dockerfile" | server || true)
LAST_SERVER=${LAST_SERVER:-19}

if [ "$NOW_SERVER" -lt "$LAST_SERVER" ]; then
  echo "ERROR: the add-on's Postgres would go back from $LAST_SERVER ($LAST_TAG) to $NOW_SERVER; data made by $LAST_SERVER cannot be opened."
  exit 1
fi
if ! echo "$NOW_KEPT" | grep -qx "$LAST_SERVER"; then
  echo "ERROR: $LAST_TAG ran Postgres $LAST_SERVER, but ha-app/Dockerfile no longer installs postgresql$LAST_SERVER."
  echo "       Existing installs could not be upgraded. Keep it beside the new default."
  exit 1
fi
echo "ok: Postgres $NOW_SERVER is the server; $LAST_TAG's $LAST_SERVER is kept ($(echo $NOW_KEPT))."
