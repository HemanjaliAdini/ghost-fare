#!/usr/bin/env bash
# block-api-keys.sh – run before any file write (preToolUse, matcher: write)
# Blocks writes that contain API-key-shaped strings.
# Exit 2 to block; exit 0 to allow.

set -euo pipefail

# shellcheck source=log-lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/log-lib.sh"

EVENT=$(cat)

TARGET=$(echo "$EVENT" | python3 -c "
import json, sys
print(json.load(sys.stdin).get('tool_input', {}).get('path', ''))
" 2>/dev/null || true)

CONTENT=$(echo "$EVENT" | python3 -c "
import json, sys
data = json.load(sys.stdin)
tool_input = data.get('tool_input', {})
# 'write' tool uses 'content', 'newStr', or 'oldStr'
parts = []
for field in ('content', 'newStr', 'oldStr'):
    v = tool_input.get(field, '')
    if v:
        parts.append(v)
print('\n'.join(parts))
" 2>/dev/null || true)

if echo "$CONTENT" | grep -qE 'AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}'; then
  hook_log block-api-keys "$TARGET" "blocked write: API-key pattern found"
  echo "BLOCKED: The content you are about to write contains what looks like an API key." >&2
  echo "API keys must never be written into source files, fixtures, logs or tests." >&2
  echo "Read secrets from environment variables only (see .kiro/steering/tech.md)." >&2
  exit 2
fi

hook_log block-api-keys "$TARGET" "allowed"
exit 0
