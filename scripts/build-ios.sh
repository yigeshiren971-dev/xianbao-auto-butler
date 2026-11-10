#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require(process.argv[1]).version" "$ROOT/package.json")"
if ! SDK="$(xcrun --sdk iphoneos --show-sdk-path 2>/dev/null)"; then
  echo "iOS 构建需要安装 Xcode 和 iPhoneOS SDK。" >&2
  exit 1
fi

OUT_DIR="$ROOT/dist/releases/ios"
STAGE_DIR="$(mktemp -d)"
trap 'node -e "require(\"fs\").rmSync(process.argv[1], {recursive:true, force:true})" "$STAGE_DIR"' EXIT
APP_DIR="$STAGE_DIR/Payload/XianBaoAutoButler.app"
IPA_PATH="$STAGE_DIR/XianBao-Auto-Butler-${VERSION}-iOS.ipa"
mkdir -p "$APP_DIR" "$OUT_DIR"

node "$ROOT/scripts/build-web-bundle.js"
cp "$ROOT/dist/web/index.html" "$APP_DIR/index.html"
cp "$ROOT/platforms/ios/XianBaoAutoButler/Info.plist" "$APP_DIR/Info.plist"
cp "$ROOT/assets/ios-icons/"*.png "$APP_DIR/"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" "$APP_DIR/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${VERSION//./}" "$APP_DIR/Info.plist"
printf "APPL????" > "$APP_DIR/PkgInfo"

xcrun --sdk iphoneos swiftc -sdk "$SDK" -target arm64-apple-ios15.0 -parse-as-library -O \
  "$ROOT/platforms/ios/XianBaoAutoButler/App.swift" -o "$APP_DIR/XianBaoAutoButler"
codesign --force --sign - "$APP_DIR"
(cd "$STAGE_DIR" && zip -qr "$IPA_PATH" Payload)
mv "$IPA_PATH" "$OUT_DIR/"
echo "iOS 开发包已生成；安装到真机前需要 Apple 签名与描述文件。"
