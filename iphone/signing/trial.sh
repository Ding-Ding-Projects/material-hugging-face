#!/bin/bash
# The free trial of the signing steps: everything Apple would do is played by a certificate maker of
# our own. It shows that the steps run on GitHub's Mac. An iPhone does not accept the result.
#   trial.sh APP
set -euo pipefail
app=$1; here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); trap 'c=$?; [ $c = 0 ] || { tail -20 "$work/err"; echo "stopped with $c"; }; rm -rf "$work"' EXIT; trap 'echo "line $LINENO"' ERR; cd "$work"; umask 077
say() { echo "- $1" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }
printf '[ca]\nbasicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign\n[leaf]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' > ext.cnf
openssl req -new -newkey rsa:2048 -nodes -keyout ca.key -out ca.csr -subj '/CN=Trial maker, not Apple' 2>>"$work/err"
openssl x509 -req -in ca.csr -signkey ca.key -out ca.pem -days 2 -extfile ext.cnf -extensions ca 2>>"$work/err"
openssl req -new -newkey rsa:2048 -nodes -keyout key.pem -out request.csr -subj '/CN=Web Control trial' 2>>"$work/err"
issue() { openssl x509 -req -in request.csr -CA ca.pem -CAkey ca.key -set_serial "$1" -days "$2" -extfile ext.cnf -extensions leaf -out "$3" 2>>"$work/err"; }
issue 1 1 first.pem
# Apple's own root is known to every Mac. Ours has to be introduced, on this throwaway machine only.
sudo security add-trusted-cert -d -r trustRoot -p codeSign -k /Library/Keychains/System.keychain ca.pem
"$here/sign.sh" "$app" key.pem first.pem
codesign -dvv "$app" 2>&1 | grep '^Authority=Web Control trial' >/dev/null
say 'The app is signed with the trial certificate, and the signature checks out.'
issue 2 2 second.pem
"$here/sign.sh" "$app" key.pem second.pem
codesign -d --extract-certificates="$work/got" "$app" 2>>"$work/err"
[ "$(openssl x509 -inform DER -in got0 -noout -serial)" = 'serial=02' ]
say 'A new certificate for the same key takes over, with no new secret.'
"$here/due.sh" second.pem 30 && { echo 'A certificate with 2 days left was not reported'; exit 1; } || [ $? = 2 ]
say 'A certificate that ends soon is reported.'
openssl x509 -req -in request.csr -CA ca.pem -CAkey ca.key -set_serial 3 -not_before 20200101000000Z -not_after 20200102000000Z -extfile ext.cnf -extensions leaf -out ended.pem 2>>"$work/err"
if "$here/sign.sh" "$app" key.pem ended.pem; then echo 'An ended certificate was used'; exit 1; else [ $? = 3 ]; fi
say 'A certificate that has ended is refused.'
openssl genrsa -out other.pem 2048 2>>"$work/err"
if "$here/sign.sh" "$app" other.pem second.pem; then echo 'A foreign key was used'; exit 1; else [ $? = 4 ]; fi
say 'A certificate that belongs to another key is refused.'
printf x >> "$app/Info.plist"
if codesign --verify --strict "$app" 2>/dev/null; then echo 'A changed app still passed'; exit 1; fi
say 'An app that was changed after signing no longer passes.'
[ "$(security list-keychains -d user | grep -c sign.keychain)" = 0 ]
say 'The keychain with the key is gone afterwards.'
