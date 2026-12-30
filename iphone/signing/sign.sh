#!/bin/bash
# Signs a built app with a key and a certificate, inside a keychain that exists only for this.
#   sign.sh APP KEY.pem CERT.pem [PROFILE.mobileprovision] [ENTITLEMENTS.plist]
# Refuses a certificate that has ended or does not belong to the key.
set -euo pipefail
app=$1 key=$2 cert=$3 profile=${4:-} rights=${5:-}
openssl x509 -in "$cert" -noout -checkend 0 >/dev/null || { echo "::error::This certificate has ended: $(openssl x509 -in "$cert" -noout -enddate)"; exit 3; }
[ "$(openssl pkey -in "$key" -pubout)" = "$(openssl x509 -in "$cert" -noout -pubkey)" ] || { echo '::error::This certificate was not made for this key.'; exit 4; }
work=$(mktemp -d); chain=$work/sign.keychain-db; pass=$(openssl rand -hex 24)
before=$(security list-keychains -d user | tr -d '"' | xargs)
finish() { security list-keychains -d user -s $before; security delete-keychain "$chain" 2>/dev/null || true; rm -rf "$work"; }
trap finish EXIT
security create-keychain -p "$pass" "$chain"
security set-keychain-settings -lut 1800 "$chain"
security unlock-keychain -p "$pass" "$chain"
security list-keychains -d user -s "$chain" $before
P12=$pass openssl pkcs12 -export -inkey "$key" -in "$cert" -out "$work/id.p12" -passout env:P12 -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1
security import "$work/id.p12" -k "$chain" -P "$pass" -T /usr/bin/codesign >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$chain" >/dev/null
id=$(openssl x509 -in "$cert" -noout -fingerprint -sha1 | sed 's/.*=//; s/://g')
[ -z "$profile" ] || cp "$profile" "$app/embedded.mobileprovision"
codesign --force --sign "$id" --keychain "$chain" --timestamp=none ${rights:+--entitlements "$rights"} --generate-entitlement-der "$app"
codesign --verify --strict --verbose=2 "$app"
