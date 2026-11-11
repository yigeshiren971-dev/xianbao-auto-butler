#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const icon = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'assets/logo.svg')).toString('base64');
const css = fs.readFileSync(path.join(root, 'src/web/styles.css'), 'utf8');
const msgpackJs = fs.readFileSync(path.join(root, 'node_modules/@msgpack/msgpack/dist.umd/msgpack.min.js'), 'utf8');
const msgpackLicense = fs.readFileSync(path.join(root, 'node_modules/@msgpack/msgpack/LICENSE'), 'utf8');
const imJs = fs.readFileSync(path.join(root, 'src/core/xianyu-im.js'), 'utf8');
const platformJs = fs.readFileSync(path.join(root, 'src/core/platform-connector.js'), 'utf8');
const engineJs = fs.readFileSync(path.join(root, 'src/core/engine.js'), 'utf8');
const automationJs = fs.readFileSync(path.join(root, 'src/core/automation.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'src/web/app.js'), 'utf8');

// Compile-check all three scripts before bundling to guarantee zero syntax errors
new vm.Script(imJs, { filename: 'xianyu-im.js' });
new vm.Script(platformJs, { filename: 'platform-connector.js' });
new vm.Script(engineJs, { filename: 'engine.js' });
new vm.Script(automationJs, { filename: 'automation.js' });
new vm.Script(appJs, { filename: 'app.js' });

const html = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>闲宝自动管家</title>
  <meta name="theme-color" content="#f3f6f2" />
  <link rel="icon" href="${icon}" type="image/svg+xml" />
  <style>
${css}
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
/* @msgpack/msgpack — ${msgpackLicense} */
${msgpackJs}
  </script>
  <script>
${imJs}
  </script>
  <script>
${platformJs}
  </script>
  <script>
${engineJs}
  </script>
  <script>
${automationJs}
  </script>
  <script>
window.__XIANBAO_BRAND_ICON__ = ${JSON.stringify(icon)};
${appJs}
  </script>
</body>
</html>
`;

const outDir = path.join(root, 'dist/web');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log('Built dist/web/index.html (' + Buffer.byteLength(html) + ' bytes)');
