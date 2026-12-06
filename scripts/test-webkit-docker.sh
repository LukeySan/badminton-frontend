#!/usr/bin/env bash
# WebKit (Safari's engine) tests on a Mac (desktop Safari + iPhone projects), in Linux WebKit inside Docker, like CI.
# Playwright's own macOS WebKit hangs opening pages on macOS 26.0 (Nov 2026).
# Needs: the backend repo next to this one (Postgres and Mailpit up), Docker running.
# Runs against the e2e API (scripts/e2e-api.sh on :8001, started here unless it's
# already up) and the production build on :5175; your dev servers aren't used.
#   bun run test:webkit                       # whole suite
#   bun run test:webkit tests/videos.spec.ts  # extra args go to `playwright test`
#   E2E_OUTPUT=/app/test-results-wk bun run test:webkit --trace=retain-on-failure
#                                             # keep results (traces) in the repo
# One browser at a time by default (E2E_WORKERS): Linux WebKit draws in software and
# two of them saturated a Mac's Docker VM (load 10 on 11 cores), timing tests out.
set -euo pipefail
cd "$(dirname "$0")/.."

PW_VERSION=$(node -p 'require("@playwright/test/package.json").version')
API_URL=http://localhost:8001
APP_PORT=5175
pids=()
started_api=false
# On exit: stop what was started here, and wait until it's really gone. A run started
# right after (e.g. three in a row) would otherwise find this run's API still
# answering, reuse it, and lose it a moment later (every request refused).
# (${pids[@]+...}: an empty array is "unbound" for macOS's bash 3.2 under set -u)
cleanup() {
  for pid in ${pids[@]+"${pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
  for pid in ${pids[@]+"${pids[@]}"}; do wait "$pid" 2>/dev/null || true; done
  if [ "$started_api" = true ]; then
    for _ in $(seq 1 60); do
      curl -sf -m 1 "$API_URL/api/v1/utils/health-check/" >/dev/null || break
      sleep 0.5
    done
  fi
}
trap cleanup EXIT

wait_for() {
  for _ in $(seq 1 60); do
    curl -sf "$1" >/dev/null && return 0
    sleep 0.5
  done
  echo "Not up: $1" >&2
  return 1
}

# The e2e API (several workers): started here unless it's already running
if ! curl -sf "$API_URL/api/v1/utils/health-check/" >/dev/null; then
  bash scripts/e2e-api.sh >/tmp/badminton-e2e-api.log 2>&1 &
  pids+=($!)
  started_api=true
  wait_for "$API_URL/api/v1/utils/health-check/" || {
    cat /tmp/badminton-e2e-api.log
    exit 1
  }
fi

# Test the production build (what users get), pointed at the e2e API: the dev
# server's on-demand module loading made WebKit runs slow and flaky through Docker.
VITE_API_URL=$API_URL bun run build
bunx vite preview --host 127.0.0.1 --port "$APP_PORT" --strictPort >/dev/null 2>&1 &
pids+=($!)
wait_for "http://127.0.0.1:$APP_PORT/"

# Playwright's image plus ffmpeg (the export tests read frames of exported MP4s with
# it), built once per Playwright version and kept by Docker.
IMAGE="badminton-playwright-ffmpeg:v$PW_VERSION"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "Building $IMAGE (Playwright's image + ffmpeg, once)..."
  docker build -t "$IMAGE" - <<DOCKERFILE
FROM mcr.microsoft.com/playwright:v$PW_VERSION-noble
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
DOCKERFILE
fi

# The two groups (scripts/e2e.sh): the suite in parallel, then the @render tests
# one at a time
docker run --rm --ipc=host \
  -v "$PWD:/app" -w /app \
  -e PLAYWRIGHT_BASE_URL="http://localhost:$APP_PORT" -e E2E_API_URL="$API_URL" \
  -e PW_WEBKIT=1 -e PLAYWRIGHT="node node_modules/@playwright/test/cli.js" \
  -e E2E_WORKERS="${E2E_WORKERS:-1}" \
  -e E2E_OUTPUT="${E2E_OUTPUT:-/tmp/pw-results}" \
  -e FORWARD_LOG="${FORWARD_LOG:-}" \
  "$IMAGE" \
  sh -c 'node scripts/docker-forward.cjs & sleep 1;
         bash scripts/e2e.sh webkit iphone -- --workers="${E2E_WORKERS:-1}" "$@"' \
  -- "$@"
