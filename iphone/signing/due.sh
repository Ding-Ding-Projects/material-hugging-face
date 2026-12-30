#!/bin/bash
# Says how long a certificate still lasts. Ends with 2 when fewer than DAYS are left, 3 when it has ended.
#   due.sh CERT.pem [DAYS]
set -euo pipefail
cert=$1 days=${2:-30}; end=$(openssl x509 -in "$cert" -noout -enddate | sed 's/.*=//')
openssl x509 -in "$cert" -noout -checkend 0 >/dev/null || { echo "::error::The signing certificate ended on $end. New builds cannot be signed until it is replaced."; exit 3; }
openssl x509 -in "$cert" -noout -checkend $((days * 86400)) >/dev/null || { echo "::warning::The signing certificate ends on $end, in fewer than $days days."; exit 2; }
echo "The signing certificate lasts until $end."
