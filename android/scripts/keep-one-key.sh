#!/bin/sh
# Makes the one signing key of the Android app and puts it into the repository's secrets. Run it once, on your own computer.
# Needs Java's keytool and GitHub's gh, signed in. Shows neither the key nor its password.
set -eu
repo=Ding-Ding-Projects/material-hugging-face
here=$(cd "$(dirname "$0")" && pwd)
home="${1:-$HOME/material-hugging-face-android-key}"
command -v keytool > /dev/null || { echo "Java's keytool is missing."; exit 1; }
gh auth status > /dev/null 2>&1 || { echo "Sign in to GitHub first: gh auth login"; exit 1; }
if gh secret list --repo "$repo" | grep -q '^ANDROID_KEY[[:space:]]'; then echo "The repository holds a key already. A second one would end every update, so nothing was changed."; exit 1; fi
umask 077
mkdir -p "$home"
[ -e "$home/key.p12" ] && { echo "$home/key.p12 is there already. Nothing was changed."; exit 1; }
KEY_PASSWORD=$(LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 40); export KEY_PASSWORD
sh "$here/make-key.sh" "$home/key.p12"
printf '%s' "$KEY_PASSWORD" > "$home/password.txt"
base64 < "$home/key.p12" | tr -d '\n' | gh secret set ANDROID_KEY --repo "$repo"
printf '%s' "$KEY_PASSWORD" | gh secret set ANDROID_KEY_PASSWORD --repo "$repo"
echo "Done. The next release is signed with this key."
echo "Backup: $home. Copy that folder to a safe place, a password manager for example. Never send it to anyone."
