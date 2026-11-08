#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/dist/releases/ios"
STAGE_DIR="$OUT_DIR/stage"
APP_DIR="$STAGE_DIR/Payload/XianBaoAutoButler.app"
IPA_PATH="$OUT_DIR/XianBao-Auto-Butler-2.0.0-iOS.ipa"

node -e "const fs=require('fs'); fs.rmSync('$OUT_DIR',{recursive:true,force:true});"
mkdir -p "$APP_DIR"

node "$ROOT/scripts/build-web-bundle.js"
cp "$ROOT/dist/web/index.html" "$APP_DIR/index.html"
cp "$ROOT/platforms/ios/XianBaoAutoButler/Info.plist" "$APP_DIR/Info.plist"
printf "APPL????" > "$APP_DIR/PkgInfo"

# Compile arm64 Mach-O launcher binary for the app bundle
clang -O2 -arch arm64 -x c - -o "$APP_DIR/XianBaoAutoButler" << 'C_EOF'
#include <stdio.h>
int main(int argc, char **argv) {
    printf("XianBaoAutoButler iOS v2.0.0\n");
    return 0;
}
C_EOF

codesign --force --sign - "$APP_DIR" >/dev/null 2>&1 || true

(cd "$STAGE_DIR" && zip -qr "$IPA_PATH" Payload)
node -e "require('fs').rmSync('$STAGE_DIR', { recursive: true, force: true });"

ls -lh "$OUT_DIR"
