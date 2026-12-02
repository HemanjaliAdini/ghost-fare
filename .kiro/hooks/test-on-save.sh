#!/usr/bin/env bash
# test-on-save.sh – run after a file write in packages/**/src/** or packages/**/test/**
# Input: hook event JSON on stdin
# Exits 0 always (postToolUse hooks cannot block)

set -euo pipefail

# shellcheck source=log-lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/log-lib.sh"

EVENT=$(cat)

# Extract the written path from the tool_input JSON
PATH_WRITTEN=$(echo "$EVENT" | python3 -c "
import json, sys
data = json.load(sys.stdin)
tool_input = data.get('tool_input', {})
# write tool uses 'path'
print(tool_input.get('path', ''))
" 2>/dev/null || true)

# Only run tests when the written path matches packages/**/src/** or packages/**/test/**
if echo "$PATH_WRITTEN" | grep -qE 'packages/[^/]+/(src|test)/'; then
  cd "$HOOK_ROOT"
  echo "[hook] Running npm test after write to: $PATH_WRITTEN" >&2
  OUT=$(npm test --silent 2>&1) && RC=0 || RC=$?
  echo "$OUT"
  if [ "$RC" -eq 0 ]; then
    N=$(echo "$OUT" | sed -n 's/^ *Tests .*(\([0-9][0-9]*\)) *$/\1/p' | tail -1)
    P=$(echo "$OUT" | sed -n 's/^ *Tests .*[^0-9]\([0-9][0-9]*\) passed.*/\1/p' | tail -1)
    hook_log test-on-save "$PATH_WRITTEN" "tests passed ${P:-?}/${N:-?}"
    echo "[hook] All tests passed." >&2
  else
    F=$(echo "$OUT" | sed -n 's/^ *Tests  *\([0-9][0-9]*\) failed.*/\1/p' | tail -1)
    hook_log test-on-save "$PATH_WRITTEN" "tests failed: ${F:-unknown}"
    echo "[hook] TEST FAILURES detected after write to $PATH_WRITTEN — see output above." >&2
  fi
else
  hook_log test-on-save "$PATH_WRITTEN" "skipped (not under packages/*/src or test)"
fi

exit 0
