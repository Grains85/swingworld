#!/bin/bash
# Run one command while holding the machine-wide Unreal lock (24 GB Mac: one Unreal at a time).
#   unreal_lock.sh OWNER COMMAND [ARGS...]
# Waits up to LOCK_WAIT seconds (default 900). Hold it at most ~10 minutes. Exit 75 = still busy.
[ $# -ge 2 ] || { sed -n '2,4p' "$0"; exit 2; }
lock="$HOME/.swi_unreal_lock"; owner=$1; shift
end=$((SECONDS + ${LOCK_WAIT:-900}))
ps -axo comm= >/dev/null 2>&1 || { echo "Cannot list processes (sandboxed?). Run this outside the sandbox." >&2; exit 2; }
busy() { ps -axo comm= | grep -Eq 'UnrealEditor|Swingworld\.app'; }
until ! busy && mkdir "$lock" 2>/dev/null; do
  if [ $SECONDS -ge $end ]; then echo "Unreal is busy: $(cat "$lock/owner" 2>/dev/null)" >&2; exit 75; fi
  sleep 5
done
echo "$owner pid=$$ $(date '+%F %T')" > "$lock/owner"
trap 'rm -rf "$lock"' EXIT
trap 'exit 130' INT TERM
"$@"
