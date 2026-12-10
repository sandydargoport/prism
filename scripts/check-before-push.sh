#!/usr/bin/env bash
# The quick CI checks, run locally before a push, so a slip fails here and not
# in a CI run that emails the maintainer: types, lint on the changed files,
# the writing check, and the jest tests related to the changed source files.
#
#   bash scripts/check-before-push.sh [base]   (base defaults to origin/master)
#
# Exits non-zero on the first failure. Browser tests are not run here: they
# need a stack (prism-e2e) and take minutes.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

base=${1:-origin/master}
changed=$(git diff --name-only --diff-filter=ACMR "$(git merge-base "$base" HEAD)" HEAD; git diff --name-only --diff-filter=ACMR HEAD)
changed=$(printf '%s\n' "$changed" | sort -u | grep -v '^$' || true)
if [[ -z "$changed" ]]; then echo "check-before-push: nothing changed against $base"; exit 0; fi

step() { echo; echo "== $1"; }

step "Type-check"
npx tsc --noEmit

code=$(printf '%s\n' "$changed" | grep -E '\.(ts|tsx|js|mjs)$' || true)
if [[ -n "$code" ]]; then
  step "Lint (changed files)"
  # shellcheck disable=SC2086
  npx eslint --max-warnings=-1 $code
fi

if printf '%s\n' "$changed" | grep -qE '\.(md|tsx)$|^scripts/check-prose'; then
  step "Writing check (as CI runs it)"
  python3 scripts/check-prose.py
fi

src=$(printf '%s\n' "$changed" | grep -E '^src/.*\.(ts|tsx)$' || true)
if [[ -n "$src" ]]; then
  step "Jest (tests related to the changed files)"
  # shellcheck disable=SC2086
  npx jest --findRelatedTests --passWithNoTests $src
fi

echo; echo "check-before-push: all clear"
