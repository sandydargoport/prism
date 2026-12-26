#!/bin/bash
# update.sh: update Prism to the latest version.
#
# Run it from the prism folder. It pulls the latest code, pulls any prebuilt
# images, then rebuilds and restarts the containers. Database migrations run
# on their own when the app container starts.
#
# Usage: ./scripts/update.sh

# Everything sits in main(), which bash reads whole before running it, so a
# `git pull` that changes this file cannot change the steps mid-run.
main() {
  set -e
  if docker compose version >/dev/null 2>&1; then
    compose() { docker compose "$@"; }
  else
    compose() { docker-compose "$@"; }
  fi

  echo "Pulling latest code..."
  git pull --ff-only

  echo "Pulling prebuilt images..."
  compose pull --ignore-buildable --quiet || compose pull --quiet || true

  # Installs from before 1.40.1 kept the app out of its backups folder.
  bash scripts/share-backups-folder.sh

  echo "Rebuilding and restarting containers..."
  compose up -d --build

  echo ""
  echo "Prism updated. Migrations run automatically on startup."
  echo "Check logs with: docker compose logs -f app"
}
main "$@"
exit
