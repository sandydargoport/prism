#!/bin/bash
# Lets the app write to ./backups, for Settings > Backups. The folder belongs
# to whoever installed Prism and keeps doing so: the app, which runs as uid
# 1001, gets in through its group. Safe to run again.
set -e
cd "$(dirname "$0")/.."
mkdir -p backups

# The group is the app's own (gid 65533 in the image). A throwaway container
# sets it, so nobody needs sudo.
if ! docker run --rm -v "$PWD/backups":/b alpine sh -c 'chgrp 65533 /b && chmod g+rwx /b' 2>/dev/null; then
    echo "Could not give the app access to the backups folder, so Settings > Backups cannot create or delete one."
    echo "The nightly backup still works. To try again, run: bash scripts/share-backups-folder.sh"
fi
