#!/usr/bin/env bash
# Runs the end-to-end tests for some browsers in two groups, one after the other:
# first everything except the @render tests (in parallel), then the @render tests
# (they render MP4s: one at a time, with nothing else running). See
# playwright.config.ts. Both groups run even if the first fails; the exit code is
# non-zero if either did.
#
#   bash scripts/e2e.sh chromium [-- playwright args]
#   bash scripts/e2e.sh webkit iphone -- tests/video-screen.spec.ts
# PLAYWRIGHT: the command that runs Playwright (default: bunx playwright).
# E2E_OUTPUT: where results go (default test-results): each group in its own folder
# (main/, render/) and its own HTML report (playwright-report/main, /render), since
# a Playwright run empties its output folder first and would wipe the other's.
set -uo pipefail
cd "$(dirname "$0")/.."

projects=()
while [ $# -gt 0 ] && [ "$1" != "--" ]; do
  projects+=("$1")
  shift
done
[ "${1:-}" = "--" ] && shift

read -r -a playwright <<<"${PLAYWRIGHT:-bunx playwright}"
main=()
render=()
for project in "${projects[@]}"; do
  main+=("--project=$project")
  render+=("--project=$project-render")
done

output=${E2E_OUTPUT:-test-results}
status=0
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/main \
  "${playwright[@]}" test "${main[@]}" --output="$output/main" \
  --pass-with-no-tests "$@" || status=1
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/render \
  "${playwright[@]}" test "${render[@]}" --output="$output/render" \
  --pass-with-no-tests "$@" || status=1
exit $status
