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
  # Types only, from a file that isn't sent: Supabase's packager skips such an import, the dev server's doesn't.
  for dep in $(sed -nE "s#^import type .* from '\./([A-Za-z]+)\.ts';\$#\1#p" "$out"/*.ts | sort -u); do
    [ -f "$out/$dep.ts" ] || sed -i -E "/^import type .* from '\.\/$dep\.ts';\$/d" "$out"/*.ts
  done
}
copy push mayStore insist quiet pump pushPlan tagName medSafety upcoming itemTypes reminders diabetes cgm predict circle goals lists groceries actionToken checkin checkinToken pushOnce days dayPush prescriptions rxPush tutorPush units
copy reminder-action mayStore actionToken checkinToken reminderAction reminderLearn consume insist quiet pump pushPlan tagName medSafety upcoming itemTypes reminders diabetes cgm predict goals lists groceries units
copy carelink mayStore carelinkParse diabetes cgm seal
copy sensor mayStore sensorParse carelinkParse diabetes cgm
copy widget insist quiet pump widgetPrefs widgetFeed carelinkParse cgm diabetes itemTypes predict pushPlan tagName medSafety reminders upcoming goals lists groceries units
copy circle mayStore insist quiet pump circle pushPlan tagName medSafety upcoming itemTypes reminders diabetes cgm predict goals lists groceries units
copy design stripe
