#!/bin/sh
# Makes a copy of the game that can be published: the committed files as they are now, in a new repository
# without the old history (which still holds names and pictures that have been replaced since).
#   sh scripts/clean-export.sh ../swingworld-public
set -e
out="${1:?Ange en mapp som inte finns, t.ex. ../swingworld-public}"
[ -e "$out" ] && { echo "$out finns redan"; exit 1; }
mkdir -p "$out"
git archive --format=tar HEAD | tar -x -C "$out"
cd "$out"
git init -q -b main
git add -A
git commit -q -m "Swingworld"
echo "Klart: $out ($(git ls-files | wc -l | tr -d ' ') filer, en commit)"
