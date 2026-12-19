#!/bin/bash
# Runs on the host, started by the prism-update systemd units that
# scripts/install-updater.sh installs. Prism's Update now button writes an
# empty file, data/update/request. This script removes it and runs
# scripts/update.sh, writing what happened to data/update/status.json and
# the output to data/update/last.log for Settings > About to show.
#
# Nothing is read from the request file: the app can only ask for the
# update to run, never say what runs.

# main() is read whole before it runs, so the git pull inside update.sh
# cannot change this script mid-run.
main() {
  set -u
  local repo dir
  repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  dir="${PRISM_UPDATE_DIR:-$repo/data/update}"
  local cmd="${PRISM_UPDATE_CMD:-$repo/scripts/update.sh}"

  [ -e "$dir/request" ] || exit 0
  rm -f "$dir/request"

  local started
  started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  write_status "$dir" running "$started" ""

  local state=done
  (cd "$repo" && "$cmd") >"$dir/last.log" 2>&1 || state=failed

  write_status "$dir" "$state" "$started" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  chmod 0644 "$dir/last.log" 2>/dev/null || true
}

# Written to a temp file and renamed, so the app never reads half a file.
write_status() {
  local dir="$1" state="$2" started="$3" finished="$4"
  printf '{"state":"%s","startedAt":"%s","finishedAt":"%s"}\n' "$state" "$started" "$finished" >"$dir/status.json.tmp"
  chmod 0644 "$dir/status.json.tmp"
  mv -f "$dir/status.json.tmp" "$dir/status.json"
}

main "$@"
exit
