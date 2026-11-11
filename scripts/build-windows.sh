#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require(process.argv[1]).version" "$ROOT/package.json")"
OUT_DIR="$ROOT/dist/releases/windows"
MAKENSIS="${MAKENSIS:-makensis}"
command -v "$MAKENSIS" >/dev/null || { echo "需要 NSIS：macOS 执行 brew install makensis，Windows 安装 NSIS 并将 makensis 加入 PATH。" >&2; exit 1; }
STAGE_DIR="$(mktemp -d)"
trap 'node -e '\''require("fs").rmSync(process.argv[1], {recursive:true, force:true})'\'' "$STAGE_DIR"' EXIT
mkdir -p "$STAGE_DIR/publish"
node "$ROOT/scripts/build-web-bundle.js"

dotnet publish "$ROOT/platforms/windows/XianBaoAutoButler.csproj" \
  -c Release -r win-x64 --self-contained true \
  -p:Version="$VERSION" -p:PublishSingleFile=true \
  -p:IncludeNativeLibrariesForSelfExtract=true \
  -p:EnableCompressionInSingleFile=true \
  -o "$STAGE_DIR/publish"

node "$ROOT/scripts/verify-windows-bundle.js" "$STAGE_DIR/publish/XianBaoAutoButler.exe"
"$MAKENSIS" -V2 \
  "-DAPP_VERSION=$VERSION" \
  "-DAPP_EXE=$STAGE_DIR/publish/XianBaoAutoButler.exe" \
  "-DICON_FILE=$ROOT/assets/AppIcon.ico" \
  "-DOUT_FILE=$STAGE_DIR/XianBao-Auto-Butler-${VERSION}-Windows-x64-Setup.exe" \
  "$ROOT/platforms/windows/installer.nsi"
node "$ROOT/scripts/verify-windows-bundle.js" \
  "$STAGE_DIR/publish/XianBaoAutoButler.exe" \
  "$STAGE_DIR/XianBao-Auto-Butler-${VERSION}-Windows-x64-Setup.exe" >/dev/null
(cd "$STAGE_DIR/publish" && zip -q "$STAGE_DIR/XianBao-Auto-Butler-${VERSION}-Windows-x64-Portable.zip" XianBaoAutoButler.exe)

# Replace the previous release only after both new deliverables are complete.
node -e 'require("fs").rmSync(process.argv[1], {recursive:true, force:true})' "$OUT_DIR"
mkdir -p "$OUT_DIR"
cp "$STAGE_DIR/"*.exe "$STAGE_DIR/"*.zip "$OUT_DIR/"
ls -lh "$OUT_DIR"
