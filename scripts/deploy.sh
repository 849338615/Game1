#!/usr/bin/env bash
# Build the game and publish dist/ to the gh-pages branch (GitHub Pages: Settings → Pages → Deploy from branch → gh-pages / root).
# Uses a worktree of this repository, so media blobs already pushed with main are not uploaded again.
#   bash scripts/deploy.sh            build + deploy
#   bash scripts/deploy.sh --no-build deploy the existing dist/
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)

if [[ "${1:-}" != "--no-build" ]]; then
  npm run build
fi
[[ -f dist/index.html ]] || { echo "dist/index.html missing: build first" >&2; exit 1; }

SHA=$(git rev-parse --short HEAD)
WT=$(mktemp -d "${TMPDIR:-/tmp}/dorm7-pages.XXXXXX")
cleanup() { git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || rm -rf "$WT"; }
trap cleanup EXIT

git fetch -q origin gh-pages 2>/dev/null || true
if git rev-parse -q --verify origin/gh-pages >/dev/null; then
  git worktree add -q --force -B gh-pages "$WT" origin/gh-pages
else
  git worktree add -q --force --detach "$WT"
  git -C "$WT" checkout -q --orphan gh-pages
fi

# replace the whole tree with the fresh build
git -C "$WT" rm -rq --ignore-unmatch . >/dev/null 2>&1 || true
find "$WT" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a dist/. "$WT"/
touch "$WT/.nojekyll"   # serve files and folders verbatim (no Jekyll processing)

git -C "$WT" add -A
if git -C "$WT" diff --cached --quiet; then
  echo "gh-pages already up to date"
else
  git -C "$WT" -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -q -m "Deploy ${SHA}"
fi

for i in 1 2 3 4; do
  if git -C "$WT" push -q origin gh-pages; then echo "deployed ${SHA} to gh-pages"; exit 0; fi
  sleep $((2 ** i))
done
echo "push failed" >&2
exit 1
