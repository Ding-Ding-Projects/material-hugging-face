#!/bin/sh
# Only when the key got out: makes a second key and the proof that the first one vouches for it.
#   next-key.sh <folder with key.p12 and password.txt>
# Puts ANDROID_KEY, ANDROID_KEY_PASSWORD, ANDROID_OLD_KEY, ANDROID_OLD_KEY_PASSWORD and ANDROID_LINEAGE into the secrets.
# Needs keytool, gh (signed in) and Android's build tools in ANDROID_HOME.
set -eu
repo=Ding-Ding-Projects/material-hugging-face
here=$(cd "$(dirname "$0")" && pwd)
old=$1 new="$1/next"
[ -e "$old/key.p12" ] && [ -e "$old/password.txt" ] || { echo "No key.p12 and password.txt in $old."; exit 1; }
[ -e "$new/key.p12" ] && { echo "$new is there already. Nothing was changed."; exit 1; }
[ -e "$old/lineage" ] && { echo "This key is a second one already. A third needs its own look; see the README."; exit 1; }
umask 077
mkdir -p "$new"
tools=$(ls -d "$ANDROID_HOME"/build-tools/[0-9]* | sort -V | tail -1)
KEY_PASSWORD=$(LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40); OLD_KEY_PASSWORD=$(cat "$old/password.txt"); export KEY_PASSWORD OLD_KEY_PASSWORD
sh "$here/make-key.sh" "$new/key.p12"
printf '%s' "$KEY_PASSWORD" > "$new/password.txt"
"$tools/apksigner" rotate --out "$new/lineage" --old-signer --ks "$old/key.p12" --ks-pass env:OLD_KEY_PASSWORD --set-rollback false --new-signer --ks "$new/key.p12" --ks-pass env:KEY_PASSWORD
put() { base64 < "$2" | tr -d '\n' | gh secret set "$1" --repo "$repo"; }
put ANDROID_OLD_KEY "$old/key.p12"; gh secret set ANDROID_OLD_KEY_PASSWORD --repo "$repo" < "$old/password.txt"
put ANDROID_LINEAGE "$new/lineage"
put ANDROID_KEY "$new/key.p12"; gh secret set ANDROID_KEY_PASSWORD --repo "$repo" < "$new/password.txt"
echo "Done. The next release carries the new key and the proof. Keep both keys: $old and $new."
