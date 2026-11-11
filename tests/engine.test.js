#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Engine = require('../src/core/engine');
const Platform = require('../src/core/platform-connector');

(async () => {
  // 1. Self-test suite (8/8 checks including clean zero-mock initial state + Xianyu & Taobao QR auth + sync)
  const selfTest = Engine.runSelfTest();
  assert.strictEqual(selfTest.passed, true, 'Engine.runSelfTest() must pass');

  // 2. Verify initial state is 100% clean (no mock/simulated shops, products, orders, cards, rules)
  const st = Engine.createInitialState();
  assert.strictEqual(st.sales.shops.length, 0, 'Initial shops must be empty');
  assert.strictEqual(st.sales.products.length, 0, 'Initial products must be empty');
  assert.strictEqual(st.sales.orders.length, 0, 'Initial orders must be empty');
  assert.strictEqual(st.sales.refunds.length, 0, 'Initial refunds must be empty');
  assert.strictEqual(st.kami.kinds.length, 0, 'Initial kinds must be empty');
  assert.strictEqual(st.kami.stock.length, 0, 'Initial stock must be empty');
  assert.strictEqual(st.kami.consignRules.length, 0, 'Initial consignRules must be empty');
  assert.strictEqual(st.kami.groups.length, 0, 'Initial groups must be empty');
  assert.strictEqual(st.kami.records.length, 0, 'Initial records must be empty');
  assert.strictEqual(st.kami.recycle.length, 0, 'Initial recycle must be empty');
  assert.strictEqual(st.common.autoReplies.length, 0, 'Initial autoReplies must be empty');
  assert.strictEqual(st.common.buyLimits.length, 0, 'Initial buyLimits must be empty');
  assert.strictEqual(st.common.blacklist.length, 0, 'Initial blacklist must be empty');

  // 3. Create real Xianyu & Taobao shops, kinds, stock, combo group, and test auto-delivery
  const createdXy = Engine.dispatch(st, 'shop.create', {
    platform: 'xianyu',
    nick: '实测闲鱼店',
    sellerId: '121',
    memberId: 'xy_real_001',
    remoteItems: [
      { itemId: 'XY_ITEM_1', title: '实测商品A', price: 19.9 },
      { itemId: 'XY_ITEM_2', title: '实测组合包商品B', price: 29.9 }
    ]
  });
  const createdTb = Engine.dispatch(st, 'shop.create', {
    platform: 'taobao',
    nick: '实测淘宝店',
    memberId: 'tb_real_001',
    remoteItems: [
      { itemId: 'TB_ITEM_1', title: '淘宝实测商品C', price: 39.9 }
    ]
  });
  assert.strictEqual(createdXy.ok, true);
  assert.strictEqual(createdXy.shop.platform, 'xianyu');
  assert.strictEqual(createdXy.sync.syncedProducts, 2);
  assert.strictEqual(createdTb.ok, true);
  assert.strictEqual(createdTb.shop.platform, 'taobao');
  assert.strictEqual(createdTb.sync.syncedProducts, 1);

  const k1 = Engine.dispatch(st, 'kami.kind.create', { name: '主卡种', type: 'fixed', category: '订阅', cost: 5 }).kind;
  const k2 = Engine.dispatch(st, 'kami.kind.create', { name: '赠品卡种', type: 'cycle', category: '赠品', cost: 1 }).kind;
  Engine.dispatch(st, 'kami.stock.import', {
    kindId: k1.id,
    rawText: 'MAIN-001 PWD-001\nMAIN-002 PWD-002\nMAIN-003 PWD-003'
  });
  Engine.dispatch(st, 'kami.stock.import', {
    kindId: k2.id,
    rawText: 'GIFT-001 GPWD-001'
  });

  const grp = Engine.dispatch(st, 'kami.group.create', {
    name: '主卡+赠品组合',
    items: [
      { kindId: k1.id, count: 1 },
      { kindId: k2.id, count: 1 }
    ]
  }).group;

  const prodA = st.sales.products.find(p => p.platform === 'xianyu');
  const prodB = st.sales.products.find(p => p.platform === 'xianyu' && p.id !== prodA.id);
  Engine.dispatch(st, 'kami.consign.create', {
    name: '组合发货规则',
    productId: prodB.id,
    targetType: 'group',
    targetId: grp.id
  });

  const comboOrder = Engine.dispatch(st, 'order.create', {
    productId: prodB.id,
    buyerNick: '真实买家_01',
    quantity: 1
  });
  assert.strictEqual(comboOrder.ok, true);
  assert.strictEqual(comboOrder.autoDelivery.ok, true);
  assert.strictEqual(comboOrder.autoDelivery.allocatedCards.length, 2, 'Combo group must allocate 2 cards');

  // 4. Buy-limit interception test
  Engine.dispatch(st, 'common.buylimit.create', {
    productId: prodA.id,
    periodDays: 1,
    maxQuantity: 2
  });
  const limitOrder = Engine.dispatch(st, 'order.create', {
    productId: prodA.id,
    buyerNick: '限购买家_02',
    quantity: 3
  });
  assert.strictEqual(limitOrder.order.status, 'blocked', 'Exceeding buy limit must block order');

  // 5. Recycle bin move & restore test
  const unsoldCard = st.kami.stock.find(s => s.status === 'unsold');
  Engine.dispatch(st, 'kami.stock.recycle', { id: unsoldCard.id });
  assert.strictEqual(st.kami.recycle.length, 1);
  const restoreRes = Engine.dispatch(st, 'kami.recycle.restore', { id: st.kami.recycle[0].id });
  assert.strictEqual(restoreRes.ok, true);
  assert.strictEqual(st.kami.recycle.length, 0);

  // 6. Verify excluded bloated modules & mock strings are completely absent from UI & Engine
  const appJs = fs.readFileSync(path.join(__dirname, '../src/web/app.js'), 'utf8');
  const engineJs = fs.readFileSync(path.join(__dirname, '../src/core/engine.js'), 'utf8');
  const platformJs = fs.readFileSync(path.join(__dirname, '../src/core/platform-connector.js'), 'utf8');

  // Compile-check all scripts and execute app.js in a simulated DOM to ensure #app renders non-empty HTML across all views
  new vm.Script(platformJs, { filename: 'platform-connector.js' });
  new vm.Script(engineJs, { filename: 'engine.js' });
  new vm.Script(appJs, { filename: 'app.js' });
  const appRoot = { innerHTML: '' };
  const sandbox = {
    window: {
      XianBaoEngine: Engine,
      XianBaoPlatform: Platform,
      addEventListener: () => {},
      location: { protocol: 'file:' }
    },
    document: {
      documentElement: { setAttribute: () => {} },
      getElementById: id => (id === 'app' ? appRoot : null),
      querySelectorAll: () => []
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    navigator: { clipboard: { writeText: async () => {} } },
    fetch: async () => ({ ok: false }),
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    URL: { createObjectURL: () => '' },
    Blob: function () {}
  };
  sandbox.self = sandbox.window;
  vm.runInNewContext(appJs, sandbox, { filename: 'app.js' });
  assert.ok(appRoot.innerHTML.includes('闲宝自动管家'), 'Initial render must populate #app');
  assert.ok(appRoot.innerHTML.includes('brand-logo-svg'), 'Shared brand logo must render in header');
  assert.ok(appRoot.innerHTML.includes('platform-switcher'), 'Global platform switcher must render in topbar');
  assert.ok(appRoot.innerHTML.includes('今日成交额'), 'Overview KPI grid must render');
  for (const [sec, vw] of [
    ['sales', 'shops'], ['sales', 'products'], ['sales', 'orders'], ['sales', 'refunds'], ['sales', 'transfer'],
    ['kami', 'kinds'], ['kami', 'stock'], ['kami', 'consign'], ['kami', 'groups'], ['kami', 'templates'], ['kami', 'records'], ['kami', 'recycle'],
    ['common', 'autoreply'], ['common', 'buylimit'], ['common', 'worryfree'], ['common', 'blacklist'], ['common', 'forms'], ['common', 'automation'], ['common', 'settings'], ['common', 'accounts'], ['common', 'logs'], ['common', 'portability']
  ]) {
    sandbox.window.__XIANBAO_AGENT__.navigate(sec, vw);
    assert.ok(appRoot.innerHTML.includes('app-shell'), `View ${sec}/${vw} must render app-shell`);
    assert.ok(appRoot.innerHTML.includes('top-header'), `View ${sec}/${vw} must render top header`);
    assert.ok(appRoot.innerHTML.includes('workspace-navigation'), `View ${sec}/${vw} must render workspace navigation`);
  }
  for (const [sec, vw, sub] of [
    ['sales', 'overview', 'dashboard'],
    ['sales', 'overview', 'shop-rank'],
    ['sales', 'overview', 'realtime-flow'],
    ['sales', 'shops', 'xianyu'],
    ['sales', 'shops', 'taobao'],
    ['sales', 'shops', 'detail'],
    ['sales', 'products', 'on-sale'],
    ['sales', 'products', 'drafts'],
    ['sales', 'products', 'specs'],
    ['sales', 'products', 'republish'],
    ['sales', 'products', 'automatic'],
    ['sales', 'orders', 'wait-send'],
    ['sales', 'orders', 'address-change'],
    ['sales', 'orders', 'freight'],
    ['sales', 'orders', 'addresses'],
    ['sales', 'orders', 'batch-ship'],
    ['sales', 'refunds', 'auto-config'],
    ['sales', 'transfer', 'taobao'],
    ['sales', 'transfer', 'pdd'],
    ['kami', 'kinds', 'list'],
    ['kami', 'kinds', 'create'],
    ['kami', 'kinds', 'categories'],
    ['kami', 'stock', 'all'],
    ['kami', 'stock', 'import'],
    ['kami', 'stock', 'take'],
    ['kami', 'consign', 'xianyu-list'],
    ['kami', 'consign', 'xianyu-edit'],
    ['kami', 'consign', 'taobao-list'],
    ['kami', 'consign', 'taobao-edit'],
    ['kami', 'consign', 'xianyu-stmt'],
    ['kami', 'consign', 'taobao-stmt'],
    ['kami', 'groups', 'list'],
    ['kami', 'groups', 'create'],
    ...['message', 'statement', 'reply', 'description', 'shipping', 'autorate'].map(sub => ['library', 'templates', sub]),
    ['kami', 'records', 'all'],
    ['kami', 'recycle', 'all'],
    ['common', 'buylimit', 'list'],
    ['common', 'buylimit', 'create'],
    ['common', 'worryfree', 'config'],
    ['common', 'worryfree', 'products'],
    ['common', 'blacklist', 'list'],
    ['common', 'blacklist', 'intercepted'],
    ['common', 'settings', 'general'],
    ['common', 'settings', 'sound'],
    ['common', 'settings', 'security']
  ]) {
    sandbox.window.__XIANBAO_AGENT__.navigate(sec, vw, sub);
    assert.ok(appRoot.innerHTML.includes('page-nav'), `SubView ${sec}/${vw}/${sub} must render page navigation`);
  }

  // Verify consign editor has template select, inline add template, statement select, and inline add statement controls
  sandbox.window.__XIANBAO_AGENT__.navigate('kami', 'consign', 'xianyu-edit');
  assert.ok(appRoot.innerHTML.includes('id="m-cs-templateId"'), 'Consign editor must have Stage 1 template selector');
  assert.ok(appRoot.innerHTML.includes('id="m-cs-receiveGiftTemplateId"'), 'Consign editor must have Stage 2 template selector');
  assert.ok(appRoot.innerHTML.includes('id="m-cs-rateGiftTemplateId"'), 'Consign editor must have Stage 3 template selector');
  assert.ok(appRoot.innerHTML.includes('id="btn-inline-toggle-add-tpl"'), 'Consign editor must have inline add template button');
  assert.ok(appRoot.innerHTML.includes('id="m-cs-statementEnabled"'), 'Consign editor must have statement enable checkbox');
  assert.ok(appRoot.innerHTML.includes('id="m-cs-statementId"'), 'Consign editor must have statement template selector');
  assert.ok(appRoot.innerHTML.includes('id="btn-inline-toggle-add-stmt"'), 'Consign editor must have inline add statement button');

  // Global settings and reusable template creation are separate entry points.
  sandbox.window.__XIANBAO_AGENT__.navigate('kami', 'consign', 'xianyu-stmt');
  assert.ok(appRoot.innerHTML.includes('id="btn-save-global-stmt"'), 'Statement subview must have global statement save button');
  sandbox.window.__XIANBAO_AGENT__.navigate('library', 'templates', 'statement');
  assert.ok(appRoot.innerHTML.includes('id="btn-add-stmt-item"'), 'Template creation has the statement library');

  for (const forbidden of ['分销功能', '开放平台', '资金中心', '严选招募', '回收店铺', '第三方应用']) {
    assert.strictEqual(appJs.includes(forbidden), false, `Forbidden module "${forbidden}" must not appear in UI`);
  }
  for (const mockStr of ['模拟', 'order.simulate', '闲鱼优选数码店', '极客数码淘宝专营店', '闲宝严选数码旗舰', 'xy_pro_778', 'PLUS-2026-9001']) {
    assert.strictEqual(appJs.includes(mockStr), false, `Mock string "${mockStr}" must not appear in UI`);
    assert.strictEqual(engineJs.includes(mockStr), false, `Mock string "${mockStr}" must not appear in Engine`);
  }
  const stylesCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'styles.css'), 'utf8');
  for (const bannedCopy of ['闲管家', '复刻', '1:1']) {
    assert.strictEqual(appJs.includes(bannedCopy), false, `Banned copy "${bannedCopy}" must not appear in app.js`);
    assert.strictEqual(engineJs.includes(bannedCopy), false, `Banned copy "${bannedCopy}" must not appear in engine.js`);
    assert.strictEqual(stylesCss.includes(bannedCopy), false, `Banned copy "${bannedCopy}" must not appear in styles.css`);
  }
  const expectedDefaultStmt = '订单编号：{$订单编号}\' . "\\n\\n你好，该订单包含的商品为虚拟商品，发货后将不支持退换，如无异议可点击下方链接确认发货。如有异议请勿点击链接，直接申请退款。\\n" . \'{$发货确认链接}';
  assert.strictEqual(st.kami.statements.xianyu.content, expectedDefaultStmt, 'Default xianyu shipping statement must match user requirement');
  assert.strictEqual(st.kami.statements.taobao.content, expectedDefaultStmt, 'Default taobao shipping statement must match user requirement');
  assert.strictEqual(st.kami.statementList[0].content, expectedDefaultStmt, 'Default statementList[0] must match user requirement');

  // Account-only authorizations must not show login handles as public shop names.
  const nameState = Engine.createInitialState();
  const authorized = Engine.dispatch(nameState, 'shop.authorizeQr', {
    platform: 'xianyu', nick: 'xy000000123', remoteProfile: { accountNick: 'xy000000123', sellerId: '123456789' }
  }).shop;
  assert.deepStrictEqual(Engine.getShopIdentity(authorized), { name: '', nickname: '', account: 'xy000000123' });
  assert.strictEqual(Engine.getShopDisplayName(authorized), '闲鱼店铺（名称待同步）');
  Engine.dispatch(nameState, 'shop.sync', { id: authorized.id, remoteProfile: { platformShopName: ' 平台店铺 ', platformNickname: '平台昵称' } });
  Engine.dispatch(nameState, 'shop.sync', { id: authorized.id, remoteProfile: { platformShopName: '', platformNickname: 'xy000000123' } });
  assert.deepStrictEqual(Engine.getShopIdentity(authorized), { name: '平台店铺', nickname: '平台昵称', account: 'xy000000123' });
  Engine.dispatch(nameState, 'shop.update', { id: authorized.id, displayNameOverride: ' 我的店铺 ' });
  Engine.dispatch(nameState, 'shop.sync', { id: authorized.id, remoteProfile: { platformNickname: '新平台昵称' } });
  assert.deepStrictEqual(Engine.getShopIdentity(authorized), { name: '我的店铺', nickname: '新平台昵称', account: 'xy000000123' });
  Engine.dispatch(nameState, 'shop.update', { id: authorized.id, displayNameOverride: '' });
  assert.strictEqual(Engine.getShopDisplayName(authorized), '平台店铺');
  assert.strictEqual(Engine.dispatch(nameState, 'shop.sync', {
    id: authorized.id, remoteProfile: { sellerId: '222222222', platformShopName: '别的店铺' }
  }).ok, false);
  assert.strictEqual(Engine.dispatch(nameState, 'shop.authorizeQr', {
    platform: 'xianyu', shopId: authorized.id, remoteProfile: { sellerId: '222222222', platformNickname: '新平台昵称' }
  }).ok, false);
  const other = Engine.dispatch(nameState, 'shop.authorizeQr', {
    platform: 'xianyu', remoteProfile: { sellerId: '222222222', platformNickname: '新平台昵称' }
  }).shop;
  assert.notStrictEqual(other.id, authorized.id, 'Accounts may share the same public nickname');
  assert.strictEqual(Engine.getShopDisplayName(other), '新平台昵称');

  // Exercise the profile connector with representative gateway responses, without contacting a real account.
  const connectorSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'platform-connector.js'), 'utf8');
  let responseMode = 'own';
  let lookedUpSeller = '';
  const connector = { module: { exports: {} }, URLSearchParams, fetch: async (url, opts) => {
    const api = new URL(url).pathname.split('/')[2];
    let body = { ret: ['FAIL_SYS_USER_VALIDATE'] };
    if (api === 'mtop.idle.web.user.page.head') {
      const params = JSON.parse(new URLSearchParams(opts.body).get('data'));
      if (!params.self) lookedUpSeller = params.userId;
      const uid = responseMode === 'own' || (responseMode === 'public' && !params.self) ? '123456789' : '222222222';
      if (responseMode !== 'blocked') {
        body = { ret: ['SUCCESS'], data: { module: {
          base: { kcUserId: uid, displayName: uid === '123456789' ? '已授权昵称' : '其他用户昵称' },
          shop: { shopName: uid === '123456789' ? '已授权店名' : '其他用户店铺' }
        } } };
      }
    } else if (api === 'mtop.user.getusersimple') {
      body = { ret: ['SUCCESS'], data: { userId: '123456789', userNick: 'taobao-login', displayName: '淘宝公开昵称', shopName: '淘宝店名' } };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  } };
  vm.runInNewContext(connectorSource, connector);
  const connectShop = connector.module.exports.fetchShopRemoteData;
  const accountFixture = { platform: 'xianyu', sellerId: '123456789', cookies: 'unb=123456789; tracknick=xy000000123; _m_h5_tk=test_123' };
  for (const mode of ['own', 'public', 'wrong', 'blocked']) {
    responseMode = mode;
    const { remoteProfile } = await connectShop(accountFixture);
    const expected = mode === 'own' || mode === 'public';
    assert.strictEqual(remoteProfile.platformShopName, expected ? '已授权店名' : '');
    assert.strictEqual(remoteProfile.platformNickname, expected ? '已授权昵称' : '');
    assert.strictEqual(remoteProfile.accountNick, 'xy000000123');
  }
  assert.strictEqual(lookedUpSeller, accountFixture.sellerId);
  const { remoteProfile: tbProfile } = await connectShop({ ...accountFixture, platform: 'taobao' });
  assert.deepStrictEqual([tbProfile.platformShopName, tbProfile.platformNickname, tbProfile.accountNick], ['淘宝店名', '淘宝公开昵称', 'taobao-login']);

  // 6.5 Verify product operations on synced products (bindKind, update, polishOne) & shop.update
  const bindRes = Engine.dispatch(st, 'product.bindKind', { id: prodA.id, kindId: k1.id });
  assert.strictEqual(bindRes.ok, true);
  assert.strictEqual(bindRes.product.kindId, k1.id);
  const updProdRes = Engine.dispatch(st, 'product.update', { id: prodA.id, price: 25.5, stock: 88, title: '实测商品A-改价' });
  assert.strictEqual(updProdRes.ok, true);
  assert.strictEqual(updProdRes.product.price, 25.5);
  assert.strictEqual(updProdRes.product.stock, 88);
  const proofFor = p => ({ platform: 'xianyu', itemId: String(p.xianyuItemId), sellerId: String(st.sales.shops.find(s => s.id === p.shopId)?.sellerId), code: 'SUCCESS', outcome: 'polished', checkedAt: new Date().toISOString() });
  assert.strictEqual(Engine.dispatch(st, 'product.polishOne', { id: prodA.id }).ok, false);
  const polRes = Engine.dispatch(st, 'product.polishOne', { id: prodA.id, confirmation: proofFor(prodA) });
  assert.strictEqual(polRes.ok, true, JSON.stringify({ item: prodA.xianyuItemId, platform: prodA.platform, proof: proofFor(prodA), shop: st.sales.shops.find(s => s.id === prodA.shopId)?.platform, error: polRes.error }));
  const updShopRes = Engine.dispatch(st, 'shop.update', { id: createdXy.shop.id, nick: '实测闲鱼店-已更新' });
  assert.strictEqual(updShopRes.ok, true);
  assert.strictEqual(updShopRes.shop.nick, '实测闲鱼店-已更新');

  // 6.6 Verify upgraded v2.1.0 features (batch product action, manual card take, consign statement, preset auto-replies, multi-type templates)
  const batchRes = Engine.dispatch(st, 'product.batchAction', { batchType: 'polish', ids: [prodA.id], confirmations: { [prodA.id]: proofFor(prodA) } });
  assert.strictEqual(batchRes.ok, true);
  assert.ok(batchRes.affected >= 1);

  const takeRes = Engine.dispatch(st, 'kami.stock.take', { kindId: k1.id, count: 1, buyerNick: '客服提取', remark: '测试提卡' });
  assert.strictEqual(takeRes.ok, true);
  assert.strictEqual(takeRes.cards.length, 1);
  assert.strictEqual(st.kami.records[0].trigger, '手动提卡');

  const presetArRes = Engine.dispatch(st, 'common.autoreply.importPresets');
  assert.strictEqual(presetArRes.ok, true);
  assert.ok(presetArRes.addedCount >= 4);
  const sceneMatch = Engine.dispatch(st, 'common.autoreply.match', { message: '老板在吗，拍下秒发吗', scene: 'consult' });
  assert.strictEqual(sceneMatch.matched, true);

  const tplCreate = Engine.dispatch(st, 'kami.template.create', {
    type: 'description',
    name: '自定义详情模板',
    content: '24小时全自动发货',
    isDefault: true
  });
  assert.strictEqual(tplCreate.ok, true);
  assert.strictEqual(tplCreate.template.type, 'description');

  // 6.7 Verify Full Feature Parity:
  //     (a) Card Categories + Kind Update (FIFO/LIFO/Random, Dedup, WarnThreshold, Sort) + Copy Stock + Clear Sold
  const catRes = Engine.dispatch(st, 'kami.category.create', { name: 'VIP年卡专区' });
  assert.strictEqual(catRes.ok, true);
  assert.ok(st.kami.categories.includes('VIP年卡专区'));

  const k3 = Engine.dispatch(st, 'kami.kind.create', {
    name: '三段式测试主卡',
    type: 'fixed',
    category: 'VIP年卡专区',
    dispatchOrder: 'lifo',
    dedup: true,
    warnThreshold: 10,
    cost: 8.5,
    sort: 5,
    remark: '测试倒序发卡'
  }).kind;
  const kGiftReceive = Engine.dispatch(st, 'kami.kind.create', {
    name: '收货赠送卡种',
    type: 'fixed',
    category: 'VIP年卡专区'
  }).kind;
  const kGiftRate = Engine.dispatch(st, 'kami.kind.create', {
    name: '好评赠送卡种',
    type: 'fixed',
    category: 'VIP年卡专区'
  }).kind;

  Engine.dispatch(st, 'kami.stock.import', {
    kindId: k3.id,
    rawText: 'STAGE1-A----PWDA\nSTAGE1-B----PWDB\nSTAGE1-C----PWDC',
    dedup: true
  });
  Engine.dispatch(st, 'kami.stock.import', {
    kindId: kGiftReceive.id,
    rawText: 'RECV-GIFT-01----RPWD01\nRECV-GIFT-02----RPWD02'
  });
  Engine.dispatch(st, 'kami.stock.import', {
    kindId: kGiftRate.id,
    rawText: 'RATE-GIFT-01----GPWD01\nRATE-GIFT-02----GPWD02'
  });

  // Copy stock from kGiftReceive to kGiftRate
  const copyStockRes = Engine.dispatch(st, 'kami.stock.copyToKind', {
    sourceKindId: kGiftReceive.id,
    targetKindId: kGiftRate.id
  });
  assert.strictEqual(copyStockRes.ok, true);
  assert.strictEqual(copyStockRes.importedCount, 2);

  // Template copy & English/Chinese variable placeholders
  const customShippingTpl = Engine.dispatch(st, 'kami.template.create', {
    type: 'shipping',
    name: '双语变量发货模板',
    content: '订单:{order_no} 商品:{item_title} 卡号:{card_no} 卡密:{card_pwd} 买家:{买家昵称}'
  }).template;
  const copyTplRes = Engine.dispatch(st, 'kami.template.copy', { id: customShippingTpl.id });
  assert.strictEqual(copyTplRes.ok, true);

  // Global Xianyu & Taobao statements
  const stmtXyRes = Engine.dispatch(st, 'kami.statement.save', {
    platform: 'xianyu',
    content: '【闲鱼全局声明】虚拟商品拍下秒发',
    enabled: true
  });
  const stmtTbRes = Engine.dispatch(st, 'kami.statement.save', {
    platform: 'taobao',
    content: '【淘宝全局声明】虚拟卡密自动发货',
    enabled: true
  });
  assert.strictEqual(stmtXyRes.ok, true);
  assert.strictEqual(stmtTbRes.ok, true);
  assert.strictEqual(st.kami.statements.xianyu.enabled, true);
  assert.strictEqual(st.kami.statements.taobao.enabled, true);

  //     (b) 3-Stage Consign Rule (付款后发货 + 收货后赠送 + 好评后赠送) + Content Mode + Delivery Mode + Postscript Sync
  const tbProd = st.sales.products.find(p => p.platform === 'taobao');
  const rule3Stage = Engine.dispatch(st, 'kami.consign.saveForProduct', {
    name: '淘宝三段式全能发货规则',
    platform: 'taobao',
    productId: tbProd.id,
    contentMode: 'kind',
    targetType: 'kind',
    targetId: k3.id,
    deliveryMode: 'virtual_and_im',
    quantityMode: 'match_buy',
    paidEnabled: true,
    templateId: customShippingTpl.id,
    postscript: '请妥善保管您的卡密',
    statement: '本商品支持收货赠送与好评赠送',
    statementEnabled: true,
    receiveGiftEnabled: true,
    receiveGiftType: 'kind',
    receiveGiftTargetId: kGiftReceive.id,
    receiveGiftPostscript: '感谢确认收货，这是您的收货赠礼！',
    receiveGiftCount: 1,
    rateGiftEnabled: true,
    rateGiftType: 'kind',
    receiveGiftTemplateId: customShippingTpl.id,
    rateGiftTargetId: kGiftRate.id,
    rateGiftPostscript: '感谢五星好评，这是您的好评加赠礼！',
    rateGiftCount: 1
  });
  assert.strictEqual(rule3Stage.ok, true);

  // Copy consign rule & batch sync postscript
  const copiedRule = Engine.dispatch(st, 'kami.consign.copy', { id: rule3Stage.rule.id });
  assert.strictEqual(copiedRule.ok, true);
  const syncPs = Engine.dispatch(st, 'kami.consign.syncPostscript', {
    platform: 'taobao',
    postscript: '【统一附言】7x24小时售后保障'
  });
  assert.strictEqual(syncPs.ok, true);
  assert.ok(syncPs.updatedCount >= 1);

  //     (c) Execute 3-Stage Order Lifecycle on Taobao Order:
  //         Stage 1 (Paid -> Auto Deliver LIFO) -> Swap Card -> Stage 2 (Confirm Receive -> Gift) -> Stage 3 (Confirm Rate -> Gift)
  const tbOrderRes = Engine.dispatch(st, 'order.create', {
    productId: tbProd.id,
    buyerNick: '淘宝VIP买家_88',
    quantity: 1
  });
  assert.strictEqual(tbOrderRes.ok, true);
  assert.strictEqual(tbOrderRes.order.status, 'shipped');
  // LIFO dispatch should pick STAGE1-C first
  assert.strictEqual(tbOrderRes.autoDelivery.allocatedCards[0].cardNo, 'STAGE1-C');
  assert.ok(tbOrderRes.order.deliveredMessage.includes('STAGE1-C'));
  assert.ok(tbOrderRes.order.deliveredMessage.includes('【统一附言】7x24小时售后保障'));

  // Swap Card on delivered order
  const swapRes = Engine.dispatch(st, 'order.swapCard', { id: tbOrderRes.order.id });
  assert.strictEqual(swapRes.ok, true);
  assert.strictEqual(swapRes.allocatedCards[0].cardNo, 'STAGE1-B');

  // Stage 2: Confirm Receive -> triggers receiveGift automatically
  const recvRes = Engine.dispatch(st, 'order.confirmReceive', { id: tbOrderRes.order.id });
  assert.strictEqual(recvRes.ok, true);
  assert.strictEqual(recvRes.order.status, 'completed');
  assert.strictEqual(recvRes.receiveGift.ok, true);
  assert.ok(recvRes.order.receiveGiftCard.includes('RECV-GIFT-01'));

  // Stage 3: Confirm Rate -> triggers rateGift automatically
  const rateRes = Engine.dispatch(st, 'order.confirmRate', { id: tbOrderRes.order.id });
  assert.strictEqual(rateRes.ok, true);
  assert.strictEqual(rateRes.order.status, 'rated');
  assert.strictEqual(rateRes.rateGift.ok, true);
  assert.ok(rateRes.order.rateGiftCard.length > 0);

  // Order remark, flag color, virtual ship, blacklist buyer
  const remarkRes = Engine.dispatch(st, 'order.updateRemark', {
    id: tbOrderRes.order.id,
    sellerRemark: '高价值老客户',
    flagColor: 'gold',
    amount: 36.8
  });
  assert.strictEqual(remarkRes.ok, true);
  assert.strictEqual(remarkRes.order.flagColor, 'gold');
  assert.strictEqual(remarkRes.order.amount, 36.8);

  //     (d) Verify v2.3.0 XianGuanjia Sub-page actions (republish, automatic, freight, addresses, transfer, auto-refund, forms, accounts)
  const rpSave = Engine.dispatch(st, 'product.republish.save', { productId: prodA.id, intervalHours: 12, timeWindow: '09:00 - 22:00' });
  assert.strictEqual(rpSave.ok, true);
  const atSave = Engine.dispatch(st, 'product.automatic.save', { name: '高峰期上下架', upTime: '08:00', downTime: '01:00' });
  assert.strictEqual(atSave.ok, true);
  const ftSave = Engine.dispatch(st, 'order.freight.save', { name: '免运费模板', fee: 0 });
  assert.strictEqual(ftSave.ok, true);
  const addrSave = Engine.dispatch(st, 'order.address.save', { contact: '王掌柜', phone: '13900001111', detail: '杭州市西湖区' });
  assert.strictEqual(addrSave.ok, true);
  const afSave = Engine.dispatch(st, 'refund.autoConfig.save', { name: '未发货秒退', maxAmount: 88 });
  assert.strictEqual(afSave.ok, true);
  const tfCreate = Engine.dispatch(st, 'service.transfer.create', {
    source: { platform: 'pdd', itemId: '10987654321', url: 'https://mobile.yangkeduo.com/goods.html?goods_id=10987654321', title: '来源商品原标题' },
    price: 9.9,
    shopId: createdXy.shop.id
  });
  assert.strictEqual(tfCreate.ok, true);
  assert.strictEqual(st.sales.transfers.length, 1);
  assert.strictEqual(tfCreate.product.online, false);
  assert.strictEqual(tfCreate.product.kindId, '');
  const fmRec = Engine.dispatch(st, 'common.forms.record', { direction: 'export', module: '订单导出', count: 5 });
  assert.strictEqual(fmRec.ok, true);
  const accSave = Engine.dispatch(st, 'settings.account.save', { username: 'kefu_main', role: '值班客服' });
  assert.strictEqual(accSave.ok, true);

  //     (e) Verify v2.4.0 Template & Statement Creation + Consign Selection + Full Submenu Actions
  const newStmtRes = Engine.dispatch(st, 'kami.statement.create', {
    title: '专属防骗发货声明v240',
    platform: 'xianyu',
    position: 'bottom',
    content: '【专属声明】订单 {$订单编号}，感谢购买。',
    isDefault: true
  });
  assert.strictEqual(newStmtRes.ok, true);
  assert.ok(st.kami.statementList.some(s => s.id === newStmtRes.statement.id));

  const newTplRes = Engine.dispatch(st, 'kami.template.create', {
    name: 'v240全变量标准模板',
    type: 'message',
    content: '单号:{$订单编号}|商品:{$商品标题}|卡密:{$卡密信息}|附言:{$发货附言}',
    joinRandom: true
  });
  assert.strictEqual(newTplRes.ok, true);

  // Bind new template and new statement to prodA consign rule and test order delivery
  Engine.dispatch(st, 'kami.stock.import', {
    kindId: k1.id,
    rawText: 'V240-CARD-01 V240-PWD-01\nV240-CARD-02 V240-PWD-02'
  });
  const consignV240 = Engine.dispatch(st, 'kami.consign.saveForProduct', {
    productId: prodA.id,
    platform: 'xianyu',
    name: 'v240模板与声明联调规则',
    contentMode: 'kind',
    targetId: k1.id,
    templateId: newTplRes.template.id,
    postscript: '五星好评有礼',
    statementEnabled: true,
    statementId: newStmtRes.statement.id,
    againSend: true
  });
  assert.strictEqual(consignV240.ok, true);
  assert.strictEqual(consignV240.rule.templateId, newTplRes.template.id);
  assert.strictEqual(consignV240.rule.statementId, newStmtRes.statement.id);

  const ordV240 = Engine.dispatch(st, 'order.create', {
    productId: prodA.id,
    buyerNick: '测试模板声明买家',
    quantity: 1
  });
  assert.strictEqual(ordV240.ok, true);
  assert.ok(ordV240.order.deliveredMessage.includes('五星好评有礼'), 'Delivered message must render postscript via selected template');
  assert.ok(ordV240.order.statementMessage.includes('【专属声明】订单'), 'Statement message must render selected statement');
  assert.ok(ordV240.order.statementMessage.includes(ordV240.order.orderNo), 'Statement message must replace {$订单编号}');

  // Test remote order sync via IM session matching + fixed text consign rule + PHP artifact sanitization
  const prodNetdisk = Engine.dispatch(st, 'product.create', {
    shopId: createdXy.shop.id,
    platform: 'xianyu',
    xianyuItemId: '1083181326809',
    title: '网易云SVIP音乐黑胶SVIP会员',
    price: 9.9,
    stock: 100
  }).product;
  Engine.dispatch(st, 'kami.consign.saveForProduct', {
    productId: prodNetdisk.id,
    platform: 'xianyu',
    name: '自动发货：网易云SVIP音乐',
    contentMode: 'text',
    fixedText: '通过网盘分享的文件：wyy.zip\n链接: https://pan.baidu.com/s/1A9sC02_6y406q2W_e2T6yA?pwd=xnbn 提取码: xnbn',
    deliveryMode: 'virtual_and_im',
    statementEnabled: true,
    statement: '订单号：{$订单编号}\' . "\\n\\n请确认收货"',
    postscript: '祝您生活愉快'
  });
  const syncOrderOut = Engine.dispatch(st, 'shop.sync', {
    id: createdXy.shop.id,
    remoteOrders: [
      {
        platform: 'xianyu',
        orderNo: '3317193228006000171',
        buyerNick: '悟空不空',
        buyerUserId: '2222578637885',
        sellerUserId: createdXy.shop.sellerId,
        sessionId: '69088594272',
        cid: '69088594272@goofish',
        amount: 9.9,
        quantity: 1,
        xianyuItemId: '1083181326809',
        status: 'pending_ship'
      }
    ]
  });
  assert.strictEqual(syncOrderOut.ok, true);
  assert.strictEqual(syncOrderOut.autoDeliveredList.length, 1);
  assert.strictEqual(syncOrderOut.autoDeliveredList[0].orderNo, '3317193228006000171');
  assert.strictEqual(syncOrderOut.autoDeliveredList[0].sessionId, '69088594272');
  assert.ok(!syncOrderOut.autoDeliveredList[0].message.includes('免密直享'), 'Fixed text delivery must not append 免密直享');
  assert.strictEqual(typeof Platform.fetchXianyuImOrdersAndSessions, 'function');
  assert.strictEqual(typeof Platform.sendXianyuImMessages, 'function');

  const wfEnroll = Engine.dispatch(st, 'common.worryfree.enrollProduct', { id: prodA.id });
  assert.strictEqual(wfEnroll.ok, false);
  assert.strictEqual(prodA.worryFreeStatus, undefined);
  const dispSave = Engine.dispatch(st, 'settings.dispose.save', {
    soundConfig: { imSound: true, orderSound: true }
  });
  assert.strictEqual(dispSave.ok, true);

  // Test product deduplication by xianyuItemId & rich after-sales refund progressNodes sync
  const syncRefundAndDedupeOut = Engine.dispatch(st, 'shop.sync', {
    id: createdXy.shop.id,
    remoteItems: [
      { platform: 'xianyu', xianyuItemId: '1083181326809', title: '网易云SVIP音乐黑胶SVIP会员', price: 9.9, stock: 1, online: true },
      { platform: 'xianyu', xianyuItemId: '1093679491826', title: 'polymkt跨平台自动机器人', price: 79.9, stock: 1, online: true }
    ],
    remoteRefunds: [
      {
        platform: 'xianyu',
        refundNo: '293507005667417058',
        disputeId: '3035135312764885',
        orderNo: '3316997569187005874',
        xianyuItemId: '1093679491826',
        itemTitle: 'polymkt跨平台自动机器人',
        buyerNick: '美美体育',
        amount: 79.9,
        reason: '卖家违反双方约定',
        applyTime: '2026-11-09 08:45',
        statusTitle: '买家已申请小法庭维权，等待双方补充证据',
        latestNotice: '[我已补充凭证，请及时查看]',
        myClaim: '未有相关约定，拒绝退款',
        progressNodes: [
          { text: '卖家补充了凭证', timeStr: '今天 16:50', tips: ['已提前声明虚拟物品不支持退款'], proofImages: [] },
          { text: '买家发起维权', timeStr: '今天 15:04', tips: ['买家申请小法庭介入'], proofImages: [] }
        ]
      }
    ]
  });
  assert.strictEqual(syncRefundAndDedupeOut.ok, true);
  const syncedRf = st.sales.refunds.find(r => r.refundNo === '293507005667417058');
  assert.ok(syncedRf, 'Refund 293507005667417058 must be synced');
  assert.strictEqual(syncedRf.disputeId, '3035135312764885');
  assert.strictEqual(syncedRf.progressNodes.length, 2);
  assert.strictEqual(syncedRf.cardStatus, 'sold', 'Dispute refund must be marked cardStatus=sold');

  // Test historical order product title preservation & today's GMV filtering
  Engine.dispatch(st, 'shop.sync', {
    id: createdXy.shop.id,
    remoteOrders: [
      {
        platform: 'xianyu',
        orderNo: '3316402059024028075',
        buyerNick: 'tb571167199',
        amount: 39,
        quantity: 1,
        itemTitle: '察言观市进阶版月卡｜30天会员激活码',
        xianyuItemId: '1043515678916',
        status: 'completed',
        createdAt: '2026-03-19 15:24:22'
      }
    ]
  });
  const histOrd = st.sales.orders.find(o => o.orderNo === '3316402059024028075');
  assert.ok(histOrd, 'Historical order must be synced');
  assert.strictEqual(histOrd.productId, '', 'Historical order for unlisted item must not be forced onto products[0]');
  assert.strictEqual(histOrd.itemTitle, '察言观市进阶版月卡｜30天会员激活码');
  assert.strictEqual(histOrd.createdAt, '2026-03-19 15:24:22');

  // 7. Verify Platform Connector: MD5, QR SVG, Live Xianyu & Taobao QR + MTOP Sync
  assert.strictEqual(Platform.md5Hex('abc'), '900150983cd24fb0d6963f7d28e17f72');
  const mergedMulti = Platform.mergeCookies('', [
    'XSRF-TOKEN=abc; Path=/; HttpOnly, cookie2=def123; Domain=.goofish.com; Path=/; HttpOnly, t=xyz; Expires=Sat, 06-Feb-2027 08:59:26 GMT; Path=/, unb=2200112233; Path=/, tracknick=real_seller; Path=/'
  ]);
  const parsedProfile = Platform.extractProfileFromCookies(mergedMulti, 'xianyu');
  assert.strictEqual(parsedProfile.userId, '2200112233');
  assert.strictEqual(parsedProfile.nick, 'real_seller');
  assert.strictEqual(parsedProfile.hasSession, true);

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

  console.log('ALL TESTS PASSED: engine, workspace navigation, shop names, and platform connector');
})();
