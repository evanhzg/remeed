#!/bin/sh
# Takes away the branches' own sites (https://dev.remeed.fr/b/<slug>/) that are no longer needed,
# from .github/workflows/preview-cleanup.yml:
#   BRANCH set: that branch's site, unless an open pull request still comes from it;
#   always: the sites untouched for 14 days that no open pull request comes from; then the list at /b/.
# Never anything else: scripts/preview.sh only removes a folder of /b/ by its checked name.
set -eu
cd "$(dirname "$0")/.."
tmp=${RUNNER_TEMP:-$(mktemp -d)}
gh pr list --repo "$GITHUB_REPOSITORY" --state open --limit 200 --json number,title,headRefName,url,isCrossRepository --jq '[.[] | select(.isCrossRepository | not)]' > "$tmp/prs.json"
open=$(node scripts/preview-site.js slugs "$tmp/prs.json")
if [ -n "${BRANCH:-}" ]; then
  slug=$(node scripts/preview-site.js slug "$BRANCH")
  if printf '%s\n' "$open" | grep -qx -- "$slug"; then
    echo "https://dev.remeed.fr/b/$slug/ stays: a pull request from $BRANCH is still open"
  else
    sh scripts/preview.sh remove "$slug"
  fi
fi
# shellcheck disable=SC2086 # one name a word
sh scripts/preview.sh prune $open
node scripts/preview-site.js index "$tmp/prs.json" > "$tmp/index.html"
sh scripts/preview.sh index "$tmp/index.html"
