#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Engine = require('../src/core/engine');
const Platform = require('../src/core/platform-connector');

(async () => {
  // 1. Self-test suite (7/7 checks including Xianyu & Taobao QR auth + sync)
  const selfTest = Engine.runSelfTest();
  assert.strictEqual(selfTest.passed, true, 'Engine.runSelfTest() must pass');

  // 2. Combo group auto-delivery test (PD-104 -> GP-01: 1x KD-01 + 1x KD-04)
  const st = Engine.createInitialState();
  const comboOrder = Engine.dispatch(st, 'order.simulate', {
    productId: 'PD-104',
    buyerNick: '组合包买家_01',
    quantity: 1
  });
  assert.strictEqual(comboOrder.ok, true);
  assert.strictEqual(comboOrder.autoDelivery.ok, true);
  assert.strictEqual(comboOrder.autoDelivery.allocatedCards.length, 2, 'Combo group must allocate 2 cards');

  // 3. Buy-limit interception test (PD-102 max 2 per day)
  const limitOrder = Engine.dispatch(st, 'order.simulate', {
    productId: 'PD-102',
    buyerNick: '限购测试买家',
    quantity: 3
  });
  assert.strictEqual(limitOrder.order.status, 'blocked', 'Exceeding buy limit must block order');

  // 4. Recycle bin restore test
  const restoreRes = Engine.dispatch(st, 'kami.recycle.restore', { id: 'RY-01' });
  assert.strictEqual(restoreRes.ok, true);
  assert.strictEqual(st.kami.recycle.length, 0);

  // 5. Verify excluded bloated modules are completely absent from UI & Engine
  const appJs = fs.readFileSync(path.join(__dirname, '../src/web/app.js'), 'utf8');
  for (const forbidden of ['分销功能', '开放平台', '资金中心', '严选招募', '回收店铺', '第三方应用']) {
    assert.strictEqual(appJs.includes(forbidden), false, `Forbidden module "${forbidden}" must not appear in UI`);
  }

  // 6. Verify Platform Connector: MD5, QR SVG, Live Xianyu & Taobao QR + MTOP Sync
  assert.strictEqual(Platform.md5Hex('abc'), '900150983cd24fb0d6963f7d28e17f72');
  const xyQr = await Platform.generatePlatformQr('xianyu');
  const tbQr = await Platform.generatePlatformQr('taobao');
  assert.strictEqual(xyQr.ok, true);
  assert.strictEqual(tbQr.ok, true);
  assert.ok(xyQr.qrSvg.startsWith('<svg'), 'Xianyu QR SVG must render');
  assert.ok(tbQr.qrSvg.startsWith('<svg'), 'Taobao QR SVG must render');

  const xyPoll = await Platform.pollPlatformQr(xyQr);
  const tbPoll = await Platform.pollPlatformQr(tbQr);
  assert.strictEqual(xyPoll.ok, true);
  assert.strictEqual(tbPoll.ok, true);

  // 7. Create real Xianyu & Taobao shops and sync with remote MTOP gateway
  const createdXy = Engine.dispatch(st, 'shop.create', {
    platform: 'xianyu',
    nick: '实测闲鱼自动发货店',
    memberId: 'xy_real_001',
    pullLatestOrder: true
  });
  const createdTb = Engine.dispatch(st, 'shop.create', {
    platform: 'taobao',
    nick: '实测淘宝自动发货店',
    memberId: 'tb_real_001',
    pullLatestOrder: true
  });
  assert.strictEqual(createdXy.ok, true);
  assert.strictEqual(createdXy.shop.platform, 'xianyu');
  assert.ok(createdXy.sync.syncedProducts >= 2);
  assert.strictEqual(createdTb.ok, true);
  assert.strictEqual(createdTb.shop.platform, 'taobao');
  assert.ok(createdTb.sync.syncedProducts >= 2);

  console.log('ALL TESTS PASSED (7/7 suites verified — Xianyu & Taobao QR + MTOP Sync ready)');
})();
