#!/bin/sh
# Builds what is in this folder and puts it on https://dev.remeed.fr, without tests.
#   npm run preview                  build, then upload to https://dev.remeed.fr (the latest push)
#   npm run preview -- branch        build, then upload to the branch's own site, https://dev.remeed.fr/b/<slug>/
#   npm run preview -- upload        upload dist/ as it is (built with PREVIEW set; PREVIEW_SLUG set: to /b/<slug>/)
#   sh scripts/preview.sh index <prs.json>    the page at https://dev.remeed.fr/b/, from `gh pr list --json`
#   sh scripts/preview.sh remove <slug>       take a branch's site away
#   sh scripts/preview.sh prune <slug>...     take away the sites untouched for 14 days, except those named
# It talks to the dev database, whose address and public keys are in ~/.config/remeed/dev.env
# or, in GitHub Actions, in the repository's secrets (docs/DEPLOY.md).
# On a computer: uses ~/.ssh/remeed_deploy. In GitHub Actions: .github/workflows/preview*.yml set the variables.
set -eu
cd "$(dirname "$0")/.."
what=${1:-build}
key=${PREVIEW_KEY:-$HOME/.ssh/remeed_deploy}
to=${PREVIEW_HOST:-deploy@213.130.147.107}
ssh_opts="-i $key -p ${PREVIEW_PORT:-22} -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20"
# The branches' sites sit beside the latest push's folder, not in it: an upload there (from any
# branch, even one older than this script) deletes what it doesn't have, but never them.
# nginx serves /b/ from here (deploy/nginx-dev.conf).
branches=/var/www/dev-branches
# A branch site's name (scripts/preview-site.js), checked whole: it goes into the server's commands.
# Small letters, digits and inner dashes only; nothing else, not even a new line.
named() { case $1 in '' | -* | *- | *[!abcdefghijklmnopqrstuvwxyz0123456789-]*) return 1 ;; esac; }
valid() { named "$1" || { echo "\"$1\" is not a branch site's name"; exit 1; }; }
remote() { ssh $ssh_opts "$to" "$@"; }
# Not set up on the server yet (docs/DEPLOY.md): says so, without failing every push. ssh says 255
# when it can't reach the server, which is a failure (preview-upload.yml tries from another machine).
ready() {
  rc=0; remote "test -d $branches" || rc=$?
  [ "$rc" = 255 ] && { echo "can't reach the server"; exit 1; }
  [ "$rc" = 0 ] || { echo "::warning::$branches is missing on the server: the branches' own sites wait for it (docs/DEPLOY.md)."; exit 0; }
}

case $what in
  remove)
    slug=${2:?which site}; valid "$slug"; ready
    remote "rm -rf -- $branches/b/$slug"
    echo "https://dev.remeed.fr/b/$slug/ is gone"; exit 0 ;;
  prune)
    shift; ready
    list=$(mktemp)
    # -mtime +13: whole days, so 14 days and more.
    remote "cd $branches/b 2>/dev/null && find . -mindepth 1 -maxdepth 1 -type d -mtime +13 -printf '%f\n' || true" > "$list"
    # One name a line, as it is: a name with a space is not two names.
    while IFS= read -r old; do
      named "$old" || { echo "left /b/$old/ alone: not a branch site's name"; continue; }
      keep=; for k in "$@"; do [ "$k" = "$old" ] && keep=1; done
      [ -n "$keep" ] && continue
      # Asked again of the folder itself: removed only if it is that old.
      remote "find $branches/b/$old -maxdepth 0 -type d -mtime +13 -exec rm -rf -- {} + 2>/dev/null || true" < /dev/null
      echo "removed /b/$old/ if untouched for 14 days (no pull request open)"
    done < "$list"
    rm -f "$list"
    exit 0 ;;
  index)
    prs=${2:?which pull requests}; ready
    # Only the sites that are there get a link: a branch has one from its first push with preview-branch.yml.
    sites=$(mktemp); page=$(mktemp)
    remote "cd $branches/b 2>/dev/null && find . -mindepth 1 -maxdepth 1 -type d -printf '%f\n' || true" > "$sites"
    node scripts/preview-site.js index "$prs" "$sites" > "$page"
    rsync -z --rsync-path="mkdir -p $branches/b && rsync" -e "ssh $ssh_opts" "$page" "$to:$branches/b/index.html"
    rm -f "$sites" "$page"
    echo "https://dev.remeed.fr/b/ is up to date"; exit 0 ;;
  branch)
    PREVIEW_SLUG=$(node scripts/preview-site.js slug "$(git rev-parse --abbrev-ref HEAD)") ;;
  build|upload) ;;
  *) echo "unknown: $what"; exit 2 ;;
esac

slug=${PREVIEW_SLUG:-}
[ -z "$slug" ] || valid "$slug"
if [ "$what" != upload ]; then
  env=${REMEED_DEV_ENV:-$HOME/.config/remeed/dev.env}
  [ -f "$env" ] || { echo "$env is missing: see docs/DEPLOY.md"; exit 1; }
  # The public part only: the file also holds the database's password.
  export $(grep '^EXPO_PUBLIC_' "$env")
  branch=$(git rev-parse --abbrev-ref HEAD)
  PREVIEW_BASE=${slug:+/b/$slug} PREVIEW="$branch · $(git rev-parse --short HEAD)$(git diff --quiet HEAD || echo ' +')" npm run build:web
fi
grep -q 'content="remeed dev"' dist/index.html || { echo "dist/ is not a preview build"; exit 1; }
# Built for the folder it goes to (PREVIEW_BASE, app.config.js): else no page would find its files.
grep -q "<script src=\"${slug:+/b/$slug}/_expo/" dist/index.html || { echo "dist/ was built for another folder than ${slug:+/b/$slug}/"; exit 1; }
if [ -n "$slug" ]; then
  ready
  dest="$branches/b/$slug/"; url="https://dev.remeed.fr/b/$slug/"
  set -- --rsync-path="mkdir -p $dest && rsync"
else
  dest=/var/www/dev.remeed.fr/; url=https://dev.remeed.fr
  # /_live is uploaded on its own (the roadmap the preview shows): a deploy leaves it alone.
  set -- --exclude=/_live/
fi
for i in $(seq "${PREVIEW_TRIES:-5}"); do
  rsync -az --delete "$@" -e "ssh $ssh_opts" dist/ "$to:$dest" && { echo "$url is up to date"; exit 0; }
  echo "attempt $i failed"; sleep 10
done
exit 1
