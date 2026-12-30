#!/bin/sh
# Makes a new signing key that is good for 40 years.   make-key.sh <file.p12>     Its password is taken from KEY_PASSWORD.
set -eu
umask 077
export KEY_PASSWORD
keytool -genkeypair -keystore "$1" -storetype PKCS12 -storepass:env KEY_PASSWORD -alias app -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 14610 \
  -dname "CN=Material Hugging Face for Android, O=Ding-Ding-Projects" 2>&1 | grep -v -i password || true
test -s "$1"
