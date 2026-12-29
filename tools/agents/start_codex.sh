#!/bin/bash
# Start Codex as Swingworld coordinator with the access the workflow needs.
#   start_codex.sh          interactive, prompt from HANDOVER.md
#   start_codex.sh exec     unattended run, same prompt
#   start_codex.sh prompt   print the prompt only
# Sandbox: workspace-write plus the folders below. Unreal, the lock and process listing need
# escalation, which --approve-for-me sends to Codex's own automatic reviewer.
root=$(cd "$(dirname "$0")/../.." && pwd)
bin=${CODEX_BIN:-$(command -v codex || echo /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex)}
prompt=$(awk '/^<!-- PROMPT START -->/{p=1;next} /^<!-- PROMPT END -->/{p=0} p && !/^```/' "$root/HANDOVER.md")
[ "$1" = prompt ] && { echo "$prompt"; exit; }
args=(-C "$root" --approve-for-me -c sandbox_workspace_write.network_access=true)
for d in "$root/.git" ~/.claude ~/.codex ~/swingworld-handover ~/swi163 ~/swi164 ~/swi165 ~/swi166 ~/swi167; do
  [ -d "$d" ] && args+=(--add-dir "$d")
done
if [ "$1" = exec ]; then exec "$bin" exec "${args[@]}" "$prompt" < /dev/null; fi
exec "$bin" "${args[@]}" "$prompt"
