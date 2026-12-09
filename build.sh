#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# Model plaza is a copied New API React page, built into web/plaza-dist and
# embedded with go:embed. End users still receive a single binary.
if [ -f web/plaza/package.json ]; then
  echo "Building model plaza..."
  (
    cd web/plaza
    if [ ! -d node_modules ]; then
      npm install --no-audit --no-fund
    fi
    npm run build
  )
fi

mkdir -p dist
echo "Building RelayHub (web/server mode)..."
CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o dist/relayhub ./cmd/relayhub

echo
echo "Done:"
ls -lh dist/relayhub
echo
echo "Run: ./dist/relayhub --web --addr 127.0.0.1:8787 --open"
