#!/bin/sh
# Sets up https://dev.remeed.fr on the VPS. Run as root from a folder holding nginx-dev.conf and dev-lock.html.
#   sh setup-dev.sh prepare     folders and port 80
#   sh setup-dev.sh key         reads the password's fingerprint on standard input (64 hex characters)
#   sh setup-dev.sh https       certificate, then the full config (DNS and key first)
#   sh setup-dev.sh branches    the branches' own sites (/b/<slug>/): shows how the live config would change, and stops
#   sh setup-dev.sh branches --yes   ...then makes their folder and installs the full config
#   sh setup-dev.sh db          its database (needs the folder dev-db too); run again after changing dev-db
#   sh setup-dev.sh db-keys     prints what ~/.config/remeed/dev.env holds: send it to that file, not to the screen
# Only files of dev.remeed.fr are written. The config is tested first, and undone when nginx refuses it.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
site=/etc/nginx/sites-available/dev.remeed.fr
link=/etc/nginx/sites-enabled/dev.remeed.fr
key=/etc/nginx/remeed-dev.key
home=/srv/remeed-dev

nginx -t 2>/dev/null || { echo "nginx's config is already broken: nothing done"; exit 1; }
before=$(mktemp)
[ -f "$site" ] && cp -p "$site" "$before"

apply() {
  ln -sfn "$site" "$link"
  if nginx -t; then systemctl reload nginx; echo "nginx reloaded"; return; fi
  echo "refused by nginx: putting the previous config back"
  if [ -s "$before" ]; then cp -p "$before" "$site"; else unlink "$link"; fi
  nginx -t
  exit 1
}

case "${1:-}" in
  prepare)
    install -d -o deploy -g deploy -m 755 /var/www/dev.remeed.fr /var/www/dev-branches
    install -d -m 755 /var/www/letsencrypt /var/www/dev-lock
    install -m 644 "$here/dev-lock.html" /var/www/dev-lock/index.html
    # The port 80 block alone: the rest needs the certificate.
    awk '/^server \{/ { n++ } n == 1 { print } n == 1 && /^\}/ { exit }' "$here/nginx-dev.conf" > "$site"
    apply
    ;;
  key)
    read -r k
    echo "$k" | grep -Eq '^[0-9a-f]{64}$' || { echo "not a fingerprint"; exit 1; }
    # As a pattern: a plain entry this long would need a larger hash table for the whole server.
    (umask 077; printf '"~^%s$" 1;\n' "$k" > "$key")
    echo "key saved"
    if [ -f /etc/letsencrypt/live/dev.remeed.fr/fullchain.pem ]; then apply; fi
    ;;
  https)
    [ -f "$key" ] || { echo "set the key first"; exit 1; }
    certbot certonly --non-interactive --webroot -w /var/www/letsencrypt --cert-name dev.remeed.fr -d dev.remeed.fr \
      --keep-until-expiring --deploy-hook "systemctl reload nginx"
    install -m 644 "$here/dev-lock.html" /var/www/dev-lock/index.html
    install -m 644 "$here/nginx-dev.conf" "$site"
    apply
    ;;
  branches)
    [ -f /etc/letsencrypt/live/dev.remeed.fr/fullchain.pem ] || { echo "run https first"; exit 1; }
    # The whole file replaces the live one: whatever was changed by hand on the server would go too.
    # So first what would change, read before anything is done.
    if [ "${2:-}" != --yes ]; then
      if diff -u "$site" "$here/nginx-dev.conf"; then
        echo "the live config is already this one: sh setup-dev.sh branches --yes makes the sites' folder"
      else
        echo
        echo "Above: the live config (-) against the new one (+). Only the /b/ map lines and the 'location ^~ /b/' block"
        echo "should change. If so: sh setup-dev.sh branches --yes. If not, bring those changes into nginx-dev.conf first."
      fi
      exit 0
    fi
    # Beside /var/www/dev.remeed.fr, not in it: an upload there deletes what it doesn't have (scripts/preview.sh).
    install -d -o deploy -g deploy -m 755 /var/www/dev-branches
    install -m 644 "$here/nginx-dev.conf" "$site"
    apply
    ;;
  db)
    room=$(awk '/MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
    [ "$room" -ge 1100 ] || docker compose -p remeed-dev ps -q 2>/dev/null | grep -q . || { echo "only $room MB of memory left on this server: nothing done"; exit 1; }
    install -d -m 755 $home $home/main $home/init
    install -d -o deploy -g deploy -m 755 $home/functions
    install -m 644 "$here/dev-db/compose.yml" "$here/dev-db/gateway.conf" $home/
    install -m 644 "$here"/dev-db/main/*.ts $home/main/
    install -m 644 "$here"/dev-db/init/*.sql $home/init/
    # Once: new keys would shut every account and phone out.
    [ -s $home/.env ] || (umask 077; node "$here/dev-db/secrets.mjs" > $home/.env)
    cd $home && docker compose up -d --quiet-pull && docker compose ps --format '{{.Service}} {{.Status}}'
    ;;
  db-keys)
    . $home/.env
    printf 'EXPO_PUBLIC_SUPABASE_URL=https://dev.remeed.fr\nEXPO_PUBLIC_SUPABASE_KEY=%s\nEXPO_PUBLIC_VAPID_KEY=%s\nDEV_DB_PASSWORD=%s\nDEV_CRON_SECRET=%s\n' \
      "$ANON_KEY" "$VAPID_PUBLIC_KEY" "$POSTGRES_PASSWORD" "$PUSH_CRON_SECRET"
    ;;
  *) echo "usage: $0 prepare|key|https|branches [--yes]|db|db-keys"; exit 2 ;;
esac
