#!/usr/bin/env bash
# log-lib.sh – shared helper. Appends one line per hook run to docs/kiro-sessions/hooks.log.
# Format: <ISO-8601 UTC timestamp> | <hook> | <path> | <outcome>
# Never pass file contents or matched secrets to this function.

HOOK_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

hook_log() {
  local hook="$1" path="$2" outcome="$3"
  # Single line only: strip newlines and pipes from the free-text fields.
  path=$(printf '%s' "$path" | tr '\n\r|' '   ')
  outcome=$(printf '%s' "$outcome" | tr '\n\r|' '   ')
  mkdir -p "$HOOK_ROOT/docs/kiro-sessions"
  printf '%s | %s | %s | %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$hook" "${path:--}" "$outcome" \
    >> "$HOOK_ROOT/docs/kiro-sessions/hooks.log" || true
}
