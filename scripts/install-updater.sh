#!/bin/bash
# install-updater.sh: let Settings > About > Update now update this install.
#
# Installs two systemd units on this computer. prism-update.path watches for
# data/update/request, which Prism writes when a parent taps Update now, and
# starts prism-update.service, which runs scripts/update.sh as the owner of
# this folder. The app container gets no Docker access: all it can do is ask
# for the update.
#
# Usage, from the prism folder:
#   sudo ./scripts/install-updater.sh             install
#   sudo ./scripts/install-updater.sh --uninstall remove
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="$REPO/data/update"
UNITS=/etc/systemd/system

if [ "$(id -u)" -ne 0 ]; then
  echo "Run it with sudo: sudo ./scripts/install-updater.sh" >&2
  exit 1
fi
if ! command -v systemctl >/dev/null 2>&1 || [ ! -d /run/systemd/system ]; then
  echo "This computer does not run systemd, so the updater cannot be installed." >&2
  echo "Update with ./scripts/update.sh instead." >&2
  exit 1
fi

if [ "${1:-}" = "--uninstall" ]; then
  systemctl disable --now prism-update.path 2>/dev/null || true
  rm -f "$UNITS/prism-update.path" "$UNITS/prism-update.service" "$DIR/watcher"
  systemctl daemon-reload
  echo "Removed. Settings > About shows the update command again."
  exit 0
fi

# The update runs as whoever owns the prism folder, never as root.
OWNER="$(stat -c %U "$REPO")"
if [ "$OWNER" = root ]; then
  echo "The prism folder is owned by root. Give it to the user that runs Docker first." >&2
  exit 1
fi
if ! id -nG "$OWNER" | tr ' ' '\n' | grep -qx docker; then
  echo "$OWNER is not in the docker group, so it cannot restart Prism." >&2
  echo "Add it with: sudo usermod -aG docker $OWNER" >&2
  exit 1
fi

# The app container writes the request here and runs as its own user, so the
# folder is writable by all. Nothing in it is ever run or read as a command.
mkdir -p "$DIR"
chown "$OWNER" "$DIR"
chmod 0777 "$DIR"

cat >"$UNITS/prism-update.path" <<UNIT
[Unit]
Description=Watch for Prism's Update now button

[Path]
PathExists=$DIR/request
Unit=prism-update.service

[Install]
WantedBy=multi-user.target
UNIT

cat >"$UNITS/prism-update.service" <<UNIT
[Unit]
Description=Update Prism
After=docker.service

[Service]
Type=oneshot
User=$OWNER
WorkingDirectory=$REPO
ExecStart=$REPO/scripts/updater/run-requested-update.sh
UNIT

systemctl daemon-reload
systemctl enable --now prism-update.path
touch "$DIR/watcher"
chmod 0644 "$DIR/watcher"
echo "Installed. Settings > About > Update now updates this install."
