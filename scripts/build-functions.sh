#!/bin/sh
# Copies the shared code into each Supabase function, with the explicit .ts
# import paths Deno needs. Run before deploying supabase/functions/*.
set -e
cd "$(dirname "$0")/.."
copy() {
  out=supabase/functions/$1/_shared
  shift
  rm -rf "$out" && mkdir -p "$out"
  for f in "$@"; do
    sed -E "s#from '\./([A-Za-z]+)'#from './\1.ts'#g" "lib/$f.ts" > "$out/$f.ts"
  done
}
copy push pump pushPlan upcoming itemTypes reminders diabetes predict circle goals lists
copy carelink carelinkParse diabetes seal
copy sensor sensorParse carelinkParse diabetes
copy widget pump widgetPrefs widgetFeed carelinkParse cgm diabetes itemTypes predict pushPlan reminders upcoming goals lists
copy circle pump circle pushPlan upcoming itemTypes reminders diabetes predict goals lists
copy design stripe
