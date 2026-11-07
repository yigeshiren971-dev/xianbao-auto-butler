#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/dist/releases/macos"
APP_BUNDLE="$OUT_DIR/闲宝自动管家.app"
DMG_PATH="$OUT_DIR/XianBao-Auto-Butler-1.0.0-macOS-arm64.dmg"

mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

node "$ROOT/scripts/build-web-bundle.js"
cp "$ROOT/dist/web/index.html" "$APP_BUNDLE/Contents/Resources/index.html"

cat << 'PLIST' > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>闲宝自动管家</string>
  <key>CFBundleExecutable</key>
  <string>XianBaoAutoButler</string>
  <key>CFBundleIdentifier</key>
  <string>pro.xianbao.butler</string>
  <key>CFBundleName</key>
  <string>闲宝自动管家</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>100</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

swiftc "$ROOT/platforms/macos/main.swift" \
  -O \
  -framework Cocoa \
  -framework WebKit \
  -o "$APP_BUNDLE/Contents/MacOS/XianBaoAutoButler"

codesign --force --deep --sign - "$APP_BUNDLE"

STAGE_DIR="$(mktemp -d)"
cp -R "$APP_BUNDLE" "$STAGE_DIR/"
ln -s /Applications "$STAGE_DIR/Applications"
hdiutil create -volname "闲宝自动管家" -srcfolder "$STAGE_DIR" -ov -format UDZO "$DMG_PATH" >/dev/null

ls -lh "$OUT_DIR"
