#!/bin/sh
# Builds the Android app: a Trusted Web Activity that opens https://remeed.fr full screen in Chrome.
# Nothing native: the app is the website, so it updates with every deploy. Rebuild only to change
# the icon, the name or the version shown in Android, raising VERSION_CODE each time.
#
#   VERSION_CODE=2 VERSION_NAME=1.17.0 sh deploy/android/build.sh [out.apk]
#
# Needs Java 17, the Android SDK in $ANDROID_HOME (build-tools 35) and the signing key in
# ~/.config/remeed/android (remeed.keystore and keystore.env, kept off the repository: an update must be
# signed with the same key, and public/.well-known/assetlinks.json names its fingerprint).
set -e
here=$(cd "$(dirname "$0")" && pwd)
key=${REMEED_ANDROID_KEY:-$HOME/.config/remeed/android}
out=${1:-$PWD/remeed.apk}
: "${ANDROID_HOME:=$HOME/Android}"; export ANDROID_HOME ANDROID_SDK_ROOT=$ANDROID_HOME
[ -f "$key/remeed.keystore" ] && [ -f "$key/keystore.env" ] || { echo "signing key missing in $key"; exit 1; }
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp "$here/generate.mjs" "$work/"
cd "$work"
npm init -y >/dev/null && npm i -s @bubblewrap/core@1.28.1 >/dev/null
KEYSTORE="$key/remeed.keystore" node generate.mjs
cd app && chmod +x gradlew && ./gradlew --no-daemon -q assembleRelease
bt=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
apk=app/build/outputs/apk/release
"$bt/zipalign" -f -p 4 "$apk/app-release-unsigned.apk" "$apk/aligned.apk"
. "$key/keystore.env"
KSP="$KEYSTORE_PASSWORD" "$bt/apksigner" sign --ks "$key/remeed.keystore" --ks-key-alias remeed --ks-pass env:KSP --key-pass env:KSP --out "$out" "$apk/aligned.apk"
"$bt/apksigner" verify "$out" && echo "built $out"
