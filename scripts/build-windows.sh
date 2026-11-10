#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require(process.argv[1]).version" "$ROOT/package.json")"
OUT_DIR="$ROOT/dist/releases/windows"
STAGE_DIR="$OUT_DIR/publish"

node -e "require('fs').rmSync('$OUT_DIR', { recursive: true, force: true });"
mkdir -p "$OUT_DIR"

node "$ROOT/scripts/build-web-bundle.js"

dotnet publish "$ROOT/platforms/windows/XianBaoAutoButler.csproj" \
  -c Release \
  -r win-x64 \
  --self-contained false \
  -p:PublishSingleFile=true \
  -o "$STAGE_DIR"

cp "$STAGE_DIR/XianBaoAutoButler.exe" "$OUT_DIR/XianBao-Auto-Butler-${VERSION}-Windows-x64-Setup.exe"
cp "$ROOT/dist/web/index.html" "$STAGE_DIR/index.html"

(cd "$STAGE_DIR" && zip -qr "$OUT_DIR/XianBao-Auto-Butler-${VERSION}-Windows-x64-Portable.zip" .)
node -e "require('fs').rmSync('$STAGE_DIR', { recursive: true, force: true });"

ls -lh "$OUT_DIR"
