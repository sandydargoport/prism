#!/usr/bin/env bash
# Makes the self-signed certificate nginx needs for https:// on port 443, in
# config/certs. Without one nginx cannot start and restarts forever (#1631).
# install.sh runs this. Existing certificate files are never replaced.
#
# Usage: bash scripts/make-certificate.sh
set -euo pipefail
cd "$(dirname "$0")/.."

CRT=config/certs/prism.crt
KEY=config/certs/prism.key

if [ -e "$CRT" ] && [ -e "$KEY" ]; then
  echo "Keeping the certificate already in config/certs"
  exit 0
fi
if [ -e "$CRT" ] || [ -e "$KEY" ]; then
  echo "config/certs has only one of prism.crt and prism.key. Add the other, or remove it and run this again."
  exit 1
fi

# In a container, because it works without openssl on this machine and when
# Docker has already created config/certs as root. 825 days is the longest
# Apple devices accept.
mkdir -p config/certs
docker run --rm -v "$PWD/config/certs":/certs alpine sh -c "
  set -e
  apk add -q --no-cache openssl
  openssl req -x509 -nodes -days 825 -newkey rsa:2048 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost,IP:127.0.0.1 \
    -keyout /tmp/prism.key -out /tmp/prism.crt 2>/dev/null
  chmod 600 /tmp/prism.key
  chown $(id -u):$(id -g) /certs /tmp/prism.key /tmp/prism.crt
  mv /tmp/prism.key /tmp/prism.crt /certs/
"
echo "Made a self-signed certificate in config/certs"
