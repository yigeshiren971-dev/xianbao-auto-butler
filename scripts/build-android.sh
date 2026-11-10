#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require(process.argv[1]).version" "$ROOT/package.json")"
OUT_DIR="$ROOT/dist/releases/android"
APK_OUT="$OUT_DIR/XianBao-Auto-Butler-${VERSION}-Android.apk"
UNSIGNED_APK="$OUT_DIR/unsigned.apk"
KEYSTORE="$OUT_DIR/xianbao-release.jks"

node -e "require('fs').rmSync('$OUT_DIR', { recursive: true, force: true });"
mkdir -p "$OUT_DIR"

node "$ROOT/scripts/build-web-bundle.js"
cp "$ROOT/dist/web/index.html" "$ROOT/platforms/android/apktool-src/assets/index.html"
cp "$ROOT/dist/web/index.html" "$ROOT/platforms/android/app/src/main/assets/index.html"

apktool b "$ROOT/platforms/android/apktool-src" -o "$UNSIGNED_APK"

keytool -genkeypair \
  -v \
  -keystore "$KEYSTORE" \
  -alias xianbao \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass xianbao123 \
  -keypass xianbao123 \
  -dname "CN=XianBao Auto Butler, OU=Engineering, O=XianBao, L=Hangzhou, S=Zhejiang, C=CN" >/dev/null 2>&1

cp "$UNSIGNED_APK" "$APK_OUT"
jarsigner \
  -keystore "$KEYSTORE" \
  -storepass xianbao123 \
  -keypass xianbao123 \
  "$APK_OUT" \
  xianbao >/dev/null

jarsigner -verify "$APK_OUT"
node -e "const fs=require('fs'); for(const f of ['$UNSIGNED_APK','$KEYSTORE']) fs.rmSync(f,{force:true});"
ls -lh "$OUT_DIR"
