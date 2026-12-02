#!/usr/bin/env bash
# update-readme.sh – manual hook: regenerate README sections.
# Triggered by a userPromptSubmit event when the prompt is exactly "Update README".
# Output is added to the agent context; the agent then rewrites the README.

set -euo pipefail

# shellcheck source=log-lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/log-lib.sh"

EVENT=$(cat)

PROMPT=$(echo "$EVENT" | python3 -c "
import json, sys
data = json.load(sys.stdin)
print(data.get('prompt', '').strip())
" 2>/dev/null || true)

if [ "$PROMPT" != "Update README" ]; then
  exit 0
fi

cd "$HOOK_ROOT"

hook_log update-readme README.md "README update context generated"
echo "=== README UPDATE CONTEXT ==="
echo ""
echo "Current packages:"
find packages -name "package.json" -not -path "*/node_modules/*" -not -path "*/dist/*" | sort | while read -r f; do
  NAME=$(python3 -c "import json,sys; d=json.load(open('$f')); print(d.get('name','?'))")
  DESC=$(python3 -c "import json,sys; d=json.load(open('$f')); print(d.get('description',''))")
  echo "  $NAME – $DESC"
done

echo ""
echo "Current test count:"
npm test --silent 2>&1 | tail -5 || true

echo ""
echo "Scripts:"
ls scripts/ 2>/dev/null || echo "  (none yet)"

echo ""
echo "API endpoints:"
ls api/ 2>/dev/null || echo "  (none yet)"

echo ""
echo "INSTRUCTION: Rewrite README.md. Keep the first paragraph. Update or add:"
echo "  ## Features – list what each package does (one line each)"
echo "  ## Kiro usage – how the project uses Kiro hooks and specs"
echo "  ## How to run – npm install, npm test, build-fixtures, Vercel deploy"
exit 0
