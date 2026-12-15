#!/bin/sh
# Copies the shared planning code into the push function, with the explicit
# .ts import paths Deno needs. Run before deploying supabase/functions/push.
set -e
cd "$(dirname "$0")/.."
out=supabase/functions/push/_shared
rm -rf "$out" && mkdir -p "$out"
for f in pushPlan reminders diabetes predict; do
  sed -E "s#from '\./([A-Za-z]+)'#from './\1.ts'#g" "lib/$f.ts" > "$out/$f.ts"
done
