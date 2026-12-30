#!/bin/sh
# Signs an APK and checks the result.   sign.sh <in.apk> <out.apk>
# The key comes from the environment, never from the repository and never as an argument that others could read:
#   KEY_FILE       a PKCS#12 or JKS file          KEY_PASSWORD   its password
#   LINEAGE_FILE   optional, after a change of key: the proof that the old key vouches for the new one
#   OLD_KEY_FILE, OLD_KEY_PASSWORD                needed together with it
set -eu
in=$1 out=$2
tools=$(ls -d "$ANDROID_HOME"/build-tools/[0-9]* | sort -V | tail -1)
export KEY_PASSWORD OLD_KEY_PASSWORD="${OLD_KEY_PASSWORD:-}"
if [ -n "${LINEAGE_FILE:-}" ]; then
  # From Android 9 on the new key counts, so everything this app runs on takes it.
  "$tools/apksigner" sign --out "$out" --min-sdk-version 29 --rotation-min-sdk-version 28 --lineage "$LINEAGE_FILE" \
    --ks "$OLD_KEY_FILE" --ks-pass env:OLD_KEY_PASSWORD --next-signer --ks "$KEY_FILE" --ks-pass env:KEY_PASSWORD "$in"
else
  "$tools/apksigner" sign --out "$out" --min-sdk-version 29 --ks "$KEY_FILE" --ks-pass env:KEY_PASSWORD "$in"
fi
rm -f "$out.idsig"
"$tools/apksigner" verify --min-sdk-version 29 --print-certs "$out" | grep -E 'SHA-256 digest|DN'
