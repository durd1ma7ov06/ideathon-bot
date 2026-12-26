#!/bin/bash
# Yangi nusxani serverga joylash: bash ops/joylash.sh <kalit.pem> ubuntu@<manzil>
set -euo pipefail
cd "$(dirname "$0")/.."
npx vite build | tail -1
tar --mtime='1 hour ago' -czf data/ideaton.tgz server shared dist ops package.json package-lock.json tsconfig.json
scp -q -i "$1" -o IdentitiesOnly=yes data/ideaton.tgz "$2:/tmp/ideaton.tgz" && rm data/ideaton.tgz
ssh -i "$1" -o IdentitiesOnly=yes "$2" 'sudo bash -s' < ops/server.sh
