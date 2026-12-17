#!/bin/sh
# Builds what is in this folder and puts it on https://dev.remeed.fr, without tests.
#   npm run preview            build, then upload
#   npm run preview -- upload  upload dist/ as it is (built with PREVIEW set)
# It talks to the dev database, whose address and public keys are in .env.dev.local (not in
# git; `npm run dev:db -- setup` writes it) or, in GitHub Actions, in the repository's secrets.
# On a computer: uses ~/.ssh/remeed_deploy. In GitHub Actions: .github/workflows/preview.yml sets the variables.
set -eu
cd "$(dirname "$0")/.."
if [ "${1:-}" != upload ]; then
  [ -f .env.dev.local ] || { echo "No .env.dev.local: see docs/DEPLOY.md"; exit 1; }
  set -a; . ./.env.dev.local; set +a
  branch=$(git rev-parse --abbrev-ref HEAD)
  PREVIEW="$branch · $(git rev-parse --short HEAD)$(git diff --quiet HEAD || echo ' +')" npm run build:web
fi
grep -q 'content="remeed dev"' dist/index.html || { echo "dist/ is not a preview build"; exit 1; }
key=${PREVIEW_KEY:-$HOME/.ssh/remeed_deploy}
to=${PREVIEW_HOST:-deploy@213.130.147.107}
for i in $(seq "${PREVIEW_TRIES:-5}"); do
  rsync -az --delete -e "ssh -i $key -p ${PREVIEW_PORT:-22} -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20" dist/ "$to:/var/www/dev.remeed.fr/" && { echo "https://dev.remeed.fr is up to date"; exit 0; }
  echo "attempt $i failed"; sleep 10
done
exit 1
