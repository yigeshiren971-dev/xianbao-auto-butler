#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build:macos
npm run build:windows
npm run build:android
if xcrun --sdk iphoneos --show-sdk-path >/dev/null 2>&1; then
  npm run build:ios
else
  echo "未检测到 iPhoneOS SDK；跳过 iOS 包。"
fi
node scripts/generate-manifest.js
