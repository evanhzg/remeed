#!/bin/sh
# Sets up https://dev.remeed.fr on the VPS. Run as root from a folder holding nginx-dev.conf and dev-lock.html.
#   sh setup-dev.sh prepare     folders and port 80
#   sh setup-dev.sh key         reads the password's fingerprint on standard input (64 hex characters)
#   sh setup-dev.sh https       certificate, then the full config (DNS and key first)
# Only files of dev.remeed.fr are written. The config is tested first, and undone when nginx refuses it.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
site=/etc/nginx/sites-available/dev.remeed.fr
link=/etc/nginx/sites-enabled/dev.remeed.fr
key=/etc/nginx/remeed-dev.key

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
    install -d -o deploy -g deploy -m 755 /var/www/dev.remeed.fr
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
  *) echo "usage: $0 prepare|key|https"; exit 2 ;;
esac
