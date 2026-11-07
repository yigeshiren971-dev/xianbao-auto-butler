#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

MSG="${1:-chore: sync and update multi-platform packages}"

npm test
npm run build:all

git add -A
if ! git diff --cached --quiet; then
  git commit -m "$MSG"
fi
git push origin main
