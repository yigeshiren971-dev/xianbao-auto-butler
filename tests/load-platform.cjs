'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const imSource = fs.readFileSync(require.resolve('../src/core/xianyu-im'), 'utf8');
module.exports = function loadPlatform(source, context) {
  Object.assign(context, { setInterval, clearInterval });
  const imContext = { ...context, module: { exports: {} }, require, Uint8Array, TextDecoder };
  vm.runInNewContext(imSource, imContext);
  context.XianBaoIm = imContext.module.exports;
  vm.runInNewContext(source, context);
};
