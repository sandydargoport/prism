#!/usr/bin/env bash
# Checks the one-container image the way a family uses it: a new install, a
# sign-in, something saved, a restart, a replaced container, a backup and
# restore, https, and moving a backup from the Docker Compose install and back.
#
# Usage: bash scripts/test-all-in-one.sh [all-in-one image] [app image]
#        (both are built from this checkout when not given; needs docker, curl, jq)
set -euo pipefail
cd "$(dirname "$0")/.."

ONE=${1:-prism:test-all-in-one}
APP=${2:-prism:test-app}
[ -n "${1:-}" ] || docker build -q --target all-in-one -t "$ONE" . >/dev/null
[ -n "${2:-}" ] || docker build -q -t "$APP" . >/dev/null

T="prism-aio-test-$$"
WORK=$(mktemp -d)
cleanup() {
  code=$?
  if [ "$code" -ne 0 ]; then
    for c in "$T" "$T-app"; do echo "=== $c"; docker logs --tail 60 "$c" 2>&1 || true; done
  fi
  docker rm -f -v "$T" "$T-app" "$T-db" "$T-redis" >/dev/null 2>&1 || true
  docker volume rm "$T" >/dev/null 2>&1 || true
  docker network rm "$T" >/dev/null 2>&1 || true
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT

ok() { echo "ok: $*"; }
fail() { echo "FAIL: $*"; exit 1; }

start_one() { docker run -d --name "$T" -p 127.0.0.1::3000 -p 127.0.0.1::443 -v "$T:/data" "$@" "$ONE" >/dev/null; }
address() { echo "http://$(docker port "$1" 3000/tcp | head -1)"; }
ready() {
  for _ in $(seq 1 90); do
    curl -sf "$(address "$1")/api/health/ready" >/dev/null 2>&1 && return 0
    [ "$(docker inspect -f '{{.State.Running}}' "$1")" = true ] || fail "$1 stopped"
    sleep 1
  done
  fail "$1 is not ready"
}
# api <container> <method> <path> [json], signed in once sign_in has run for it.
api() {
  local jar="$WORK/$1.jar" base; base=$(address "$1")
  curl -sS --fail-with-body -b "$jar" -c "$jar" -X "$2" -H "Origin: $base" -H 'Content-Type: application/json' ${4:+-d "$4"} "$base$3"
}
# As a parent: children cannot make backups.
sign_in() {
  rm -f "$WORK/$1.jar"
  local parent; parent=$(api "$1" GET /api/family | jq '[.. | objects | select(.role? == "parent")][0].loginIndex')
  api "$1" POST /api/auth/login "{\"memberIndex\":$parent,\"pin\":\"1234\"}" >/dev/null || fail "sign-in on $1"
}
titles() { api "$1" GET '/api/tasks?limit=200' | jq -r '[.. | .title? // empty] | join("|")'; }
add_task() { api "$1" POST /api/tasks "{\"title\":\"$2\"}" >/dev/null || fail "adding a task on $1"; }

# 1. A new install opens the setup wizard.
start_one && ready "$T"
[ "$(curl -sf "$(address "$T")/api/setup/status" | jq -r .complete)" = false ] || fail "a new install did not offer the wizard"
ok "a new install starts and offers the setup wizard"
docker rm -f "$T" >/dev/null && docker volume rm "$T" >/dev/null

# 2. The demo family, a sign-in and a task.
start_one -e PRISM_DEMO_SEED=true && ready "$T"
sign_in "$T" && add_task "$T" "Kept across restarts"
[[ "$(titles "$T")" == *"Kept across restarts"* ]] || fail "the task was not saved"
ok "signs in and saves"

# 3. https answers, with a certificate that is kept.
secure="https://$(docker port "$T" 443/tcp | head -1)"
curl -skf --retry 5 --retry-all-errors "$secure/api/health" >/dev/null || fail "https did not answer"
before=$(docker exec "$T" sha256sum /data/certs/prism.crt /data/secrets.env)
ok "answers on https"

# 4. A clean stop, inside Docker's ten seconds.
start=$(date +%s); docker stop "$T" >/dev/null; took=$(($(date +%s) - start))
[ "$(docker inspect -f '{{.State.ExitCode}}' "$T")" = 0 ] || fail "it did not stop cleanly"
[ "$took" -lt 10 ] || fail "stopping took $took seconds"
ok "stops cleanly in $took s"

# 5. An update: the container is replaced and the volume stays.
docker rm "$T" >/dev/null && start_one && ready "$T"
[ "$before" = "$(docker exec "$T" sha256sum /data/certs/prism.crt /data/secrets.env)" ] || fail "the keys or certificate changed"
[[ "$(titles "$T")" == *"Kept across restarts"* ]] || fail "the sign-in or the task was lost"
ok "a replaced container keeps the data and the sign-in"

# 6. Settings > Backups: create, change something, restore.
backup=$(api "$T" POST /api/admin/backups | jq -r '.filename // .backup.filename')
add_task "$T" "Added after the backup"
api "$T" POST "/api/admin/backups/$backup" >/dev/null || fail "restore"
sign_in "$T"
[[ "$(titles "$T")" == *"Kept across restarts"* && "$(titles "$T")" != *"Added after the backup"* ]] || fail "the restore did not put things back"
ok "a restore puts everything back"

# 7. The commands, and the nightly backup's code.
# Not piped into grep -q: it stops reading at the match, and the command is then
# cut off and counts as failed.
kept=$(docker exec "$T" stat -c %i /data/secrets.env)
said=$(docker exec "$T" prism backup) || fail "prism backup"
[[ "$said" == *"Backup written"* ]] || fail "prism backup said: $said"
said=$(docker exec "$T" prism reset-pin --list) || fail "prism reset-pin"
[[ "$said" == *"Family members"* ]] || fail "prism reset-pin said: $said"
[ "$kept" = "$(docker exec "$T" stat -c %i /data/secrets.env)" ] || fail "a command rewrote the passwords file"
ok "prism backup and prism reset-pin work"

# 8. If one part dies, the container stops, so Docker can restart it whole.
docker exec "$T" sh -c 'kill -9 $(pidof redis-server)'
for _ in $(seq 1 20); do [ "$(docker inspect -f '{{.State.Running}}' "$T")" = false ] && break; sleep 1; done
[ "$(docker inspect -f '{{.State.ExitCode}}' "$T")" = 1 ] || fail "it kept running without Redis"
docker start "$T" >/dev/null && ready "$T" && sign_in "$T"
ok "a part that dies stops the container, and it starts again"

# 9. The Docker Compose install (Postgres 15), and a backup taken there opens here.
docker network create "$T" >/dev/null
docker run -d --name "$T-db" --network "$T" --network-alias db -e POSTGRES_USER=prism -e POSTGRES_DB=prism \
  -e POSTGRES_PASSWORD=testonly -e PRISM_DEMO_SEED=true -v "$PWD/src/lib/db/init:/docker-entrypoint-initdb.d:ro" postgres:15-alpine >/dev/null
docker run -d --name "$T-redis" --network "$T" --network-alias redis redis:7-alpine >/dev/null
for _ in $(seq 1 60); do docker exec "$T-db" psql -h 127.0.0.1 -U prism -d prism -c 'SELECT 1 FROM users' >/dev/null 2>&1 && break; sleep 1; done
docker run -d --name "$T-app" --network "$T" -p 127.0.0.1::3000 -e DB_PASSWORD=testonly \
  -e DATABASE_URL=postgresql://prism:testonly@db:5432/prism -e REDIS_URL=redis://redis:6379 \
  -e SESSION_SECRET=test-only-test-only-test-only-32 -e PIN_ENCRYPTION_KEY=test-only-test-only-test-only-32 \
  --tmpfs /app/backups:uid=1001,gid=1001 "$APP" >/dev/null
ready "$T-app" && sign_in "$T-app" && add_task "$T-app" "From Docker Compose"
docker exec "$T-db" sh -c 'pg_dump -U prism --no-owner --no-acl prism | gzip' > "$WORK/prism_from_compose.sql.gz"
docker cp -q "$WORK/prism_from_compose.sql.gz" "$T:/data/backups/"
api "$T" POST /api/admin/backups/prism_from_compose.sql.gz >/dev/null || fail "restoring the Compose backup"
sign_in "$T"
[[ "$(titles "$T")" == *"From Docker Compose"* ]] || fail "the Compose install's task did not arrive"
ok "a backup from the Compose install opens here"

# 10. And the other way round.
add_task "$T" "From the one container"
backup=$(api "$T" POST /api/admin/backups | jq -r '.filename // .backup.filename')
docker exec "$T" cat "/data/backups/$backup" | docker exec -i "$T-app" sh -c 'cat > /app/backups/prism_from_one.sql.gz'
api "$T-app" POST /api/admin/backups/prism_from_one.sql.gz >/dev/null || fail "restoring on the Compose install"
sign_in "$T-app"
[[ "$(titles "$T-app")" == *"From the one container"* ]] || fail "the task did not arrive on the Compose install"
ok "a backup from here opens on the Compose install"
