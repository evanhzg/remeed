#!/bin/sh
# Builds what is in this folder and puts it on https://dev.remeed.fr, without tests.
#   npm run preview            build, then upload
#   npm run preview -- upload  upload dist/ as it is (built with PREVIEW set)
# It talks to the dev database, whose address and public keys are in ~/.config/remeed/dev.env
# or, in GitHub Actions, in the repository's secrets (docs/DEPLOY.md).
# On a computer: uses ~/.ssh/remeed_deploy. In GitHub Actions: .github/workflows/preview.yml sets the variables.
set -eu
cd "$(dirname "$0")/.."
if [ "${1:-}" != upload ]; then
  env=${REMEED_DEV_ENV:-$HOME/.config/remeed/dev.env}
  [ -f "$env" ] || { echo "$env is missing: see docs/DEPLOY.md"; exit 1; }
  # The public part only: the file also holds the database's password.
  export $(grep '^EXPO_PUBLIC_' "$env")
  branch=$(git rev-parse --abbrev-ref HEAD)
  PREVIEW="$branch · $(git rev-parse --short HEAD)$(git diff --quiet HEAD || echo ' +')" npm run build:web
fi
grep -q 'content="remeed dev"' dist/index.html || { echo "dist/ is not a preview build"; exit 1; }
key=${PREVIEW_KEY:-$HOME/.ssh/remeed_deploy}
to=${PREVIEW_HOST:-deploy@213.130.147.107}
# /_live is uploaded on its own (the roadmap the preview shows): a deploy leaves it alone.
for i in $(seq "${PREVIEW_TRIES:-5}"); do
  rsync -az --delete --exclude=/_live/ -e "ssh -i $key -p ${PREVIEW_PORT:-22} -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20" dist/ "$to:/var/www/dev.remeed.fr/" && { echo "https://dev.remeed.fr is up to date"; exit 0; }
  echo "attempt $i failed"; sleep 10
done
exit 1
