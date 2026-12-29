#!/bin/bash
# Ask Claude Code (specialist engineer) on the signed-in Claude subscription.
#   ask_claude.sh PROMPT_FILE OUT_PREFIX [review|edit] [WORKDIR]
# review: read-only (default). edit: may change files in WORKDIR; use a worktree nobody else is editing.
# Env: CLAUDE_BIN, CLAUDE_MODEL (default claude-opus-5-6), CLAUDE_EFFORT (default high).
# Writes OUT_PREFIX.json (full result) and OUT_PREFIX.txt (answer). Exit 3 = usage or rate limit.
set -uo pipefail
[ $# -ge 2 ] || { sed -n '2,7p' "$0"; exit 2; }
prompt=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
mkdir -p "$(dirname "$2")"; out=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
mode=${3:-review}; dir=${4:-$PWD}
bin=${CLAUDE_BIN:-$(command -v claude || find "$HOME/Library/Application Support/Claude/claude-code" -type f -path '*/MacOS/claude' 2>/dev/null | sort -V | tail -1)}
[ -x "$bin" ] || { echo "Claude Code not found; set CLAUDE_BIN." >&2; exit 2; }
# These variables outrank the subscription login and would bill the API instead.
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN
"$bin" auth status 2>/dev/null | grep -q '"authMethod": "claude.ai"' || {
  echo "Claude Code is not signed in with a Claude subscription. Run: \"$bin\" auth login" >&2; exit 2; }
case $mode in
  review) tools=(--allowedTools "Read,Grep,Glob" --disallowedTools "Edit,Write,NotebookEdit,Bash,Task,Agent") ;;
  edit)   tools=(--permission-mode acceptEdits --allowedTools "Read,Grep,Glob,Edit,Write,Bash(npm run build),Bash(npm run test:*),Bash(node server/*),Bash(git diff:*),Bash(git status:*)") ;;
  *) echo "mode must be review or edit" >&2; exit 2 ;;
esac
cd "$dir" || exit 2
"$bin" -p --model "${CLAUDE_MODEL:-claude-opus-5-6}" --effort "${CLAUDE_EFFORT:-high}" "${tools[@]}" \
  --output-format json < "$prompt" > "$out.json" 2> "$out.err"
code=$?
python3 - "$out" "$code" <<'P'
import json, sys
out, code = sys.argv[1], int(sys.argv[2])
raw = open(out + ".json").read() + open(out + ".err").read()
try:
    d = json.load(open(out + ".json"))
    d = d[-1] if isinstance(d, list) else d
except ValueError:
    d = {"is_error": True, "result": raw[-800:]}
text = d.get("result") or ""
open(out + ".txt", "w").write(text + "\n")
print("models:", ", ".join(d.get("modelUsage", {})) or "unknown", "| session:", d.get("session_id"), file=sys.stderr)
print(text)
if d.get("is_error") or code:
    low = raw.lower()
    sys.exit(3 if any(w in low for w in ("usage limit", "rate limit", "rate_limit", "hit your limit", "overloaded")) else 5)
P
