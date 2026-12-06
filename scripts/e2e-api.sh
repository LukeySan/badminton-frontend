#!/usr/bin/env bash
# The API the end-to-end tests run against: the backend repo's, in production mode
# (no auto-reload) with several uvicorn workers, so one request that renders an MP4
# (the export fixtures) or streams a video doesn't hold up the others. Its own port
# (8001), so your dev API (`fastapi dev` on 8000) keeps running as it is. Same
# database and storage (the backend's .env, which also turns on the development-only
# test fixtures); CORS allows the tests' app origin (http://localhost:5175).
#
# Started by Playwright (playwright.config.ts webServer) and by test-webkit-docker.sh.
#   E2E_API_PORT (8001) · E2E_API_WORKERS (4) · E2E_APP_ORIGIN · BACKEND_DIR
set -euo pipefail
cd "$(dirname "$0")/.."

PORT=${E2E_API_PORT:-8001}
WORKERS=${E2E_API_WORKERS:-4}
ORIGIN=${E2E_APP_ORIGIN:-http://localhost:5175}
BACKEND=${BACKEND_DIR:-../badminton-backend}

if [ ! -d "$BACKEND/backend" ]; then
  echo "Backend repo not found at $BACKEND (set BACKEND_DIR)" >&2
  exit 1
fi

# macOS: Pillow's text layout (Thai overlays in the render fixture) loads FriBiDi
# from Homebrew (see the backend's worker/caption_image.py)
if [ "$(uname)" = "Darwin" ]; then
  export DYLD_FALLBACK_LIBRARY_PATH="/opt/homebrew/lib:/usr/local/lib:/usr/lib${DYLD_FALLBACK_LIBRARY_PATH:+:$DYLD_FALLBACK_LIBRARY_PATH}"
fi

cd "$BACKEND/backend"
FRONTEND_HOST="$ORIGIN" exec uv run fastapi run --port "$PORT" --workers "$WORKERS"
