#!/bin/sh
# Sets up https://remeed.fr on the VPS. Run as root from a folder holding nginx-remeed.conf and nginx-old-address.conf.
#   sh setup-remeed-fr.sh prepare   folder, port 80 block, the old address's block
#   sh setup-remeed-fr.sh https     certificate, then the full config (the DNS must already point here)
# Each step saves what it replaces in /root, tests the config, and puts the old one back if the test fails.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
site=/etc/nginx/sites-available/remeed.fr
link=/etc/nginx/sites-enabled/remeed.fr
old=/etc/nginx/snippets/remeed.conf
saved=/root/nginx-before-remeed-fr-$(date +%Y%m%d-%H%M%S)

nginx -t 2>/dev/null || { echo "nginx's config is already broken: nothing done"; exit 1; }
mkdir -p "$saved"
[ -f "$old" ] && cp -p "$old" "$saved/snippet"
[ -f "$site" ] && cp -p "$site" "$saved/site"

apply() {
  if nginx -t; then systemctl reload nginx; echo "nginx reloaded"; return; fi
  echo "refused by nginx: putting the previous config back"
  if [ -f "$saved/snippet" ]; then cp -p "$saved/snippet" "$old"; fi
  if [ -f "$saved/site" ]; then cp -p "$saved/site" "$site"; else unlink "$link"; fi
  nginx -t
  exit 1
}

case "${1:-}" in
  prepare)
    install -d -o deploy -g deploy -m 755 /var/www/remeed.fr
    install -d -m 755 /var/www/letsencrypt
    # The first server block only: the others need the certificate.
    if [ ! -f /etc/letsencrypt/live/remeed.fr/fullchain.pem ]; then
      awk '/^server \{/ { n++ } n < 2' "$here/nginx-remeed.conf" > "$site"
    fi
    ln -sfn "$site" "$link"
    install -m 644 "$here/nginx-old-address.conf" "$old"
    apply
    ;;
  https)
    certbot certonly --non-interactive --webroot -w /var/www/letsencrypt --cert-name remeed.fr -d remeed.fr -d www.remeed.fr \
      --keep-until-expiring --deploy-hook "systemctl reload nginx"
    install -m 644 "$here/nginx-remeed.conf" "$site"
    apply
    ;;
  *) echo "usage: $0 prepare|https"; exit 2 ;;
esac
