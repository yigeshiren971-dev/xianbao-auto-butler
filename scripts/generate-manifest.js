#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pkg = require('../package.json');

const root = path.resolve(__dirname, '..');

function sha256File(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) return { exists: false };
  const buf = fs.readFileSync(full);
  return {
    path: relPath,
    sizeBytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex')
  };
}

const manifest = {
  appName: '闲宝自动管家',
  bundleId: 'pro.xianbao.butler',
  version: pkg.version,
  publishedAt: new Date().toISOString(),
  repository: 'https://github.com/yigeshiren971-dev/xianbao-auto-butler',
  packages: {
    macos: sha256File(`dist/releases/macos/XianBao-Auto-Butler-${pkg.version}-macOS-arm64.dmg`),
    windowsSetup: sha256File(`dist/releases/windows/XianBao-Auto-Butler-${pkg.version}-Windows-x64-Setup.exe`),
    windowsPortable: sha256File(`dist/releases/windows/XianBao-Auto-Butler-${pkg.version}-Windows-x64-Portable.zip`),
    androidApk: sha256File(`dist/releases/android/XianBao-Auto-Butler-${pkg.version}-Android.apk`),
    iosIpa: sha256File(`dist/releases/ios/XianBao-Auto-Butler-${pkg.version}-iOS.ipa`)
  }
};

fs.writeFileSync(path.join(root, 'latest-update.json'), JSON.stringify(manifest, null, 2));
console.log('Generated latest-update.json for v' + pkg.version);
