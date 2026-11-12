'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Engine = require('../src/core/engine');
const { createRunner } = require('../src/core/automation');
const source = fs.readFileSync(require.resolve('../src/core/platform-connector'), 'utf8');
function fixture() {
  const state = Engine.createInitialState();
  const shop = { id: 's', sellerId: '121', platform: 'xianyu', authStatus: 'authorized', cookies: 'unb=121;cookie2=test;_m_h5_tk=test_123' };
  const product = { id: 'p', shopId: shop.id, platform: 'xianyu', xianyuItemId: '321', online: true };
  state.sales.shops.push(shop); state.sales.products.push(product); return { state, shop, product };
}
function proof(product, shop, outcome = 'polished', at = Date.now()) {
  return { platform: 'xianyu', itemId: product.xianyuItemId, sellerId: shop.sellerId, outcome,
    code: outcome === 'polished' ? 'SUCCESS' : 'FAIL_BIZ_IDLEITEM_POLISH_AGAIN', checkedAt: new Date(at).toISOString() };
}
function connector(body) {
  const calls = [];
  const context = { module: { exports: {} }, URLSearchParams, fetch: async (url, options) => {
    calls.push({ url, options }); return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  } };
  vm.runInNewContext(source, context); return { p: context.module.exports, calls };
}

test('the platform already-polished business code is a verified idempotent result', async () => {
  const { shop, product } = fixture();
  const { p, calls } = connector({ ret: ['FAIL_BIZ_IDLEITEM_POLISH_AGAIN::宝贝已经擦亮过了，请刷新一下~'], data: {} });
  const result = await p.polishRemoteProduct(shop, product);
  assert.equal(result.ok, true); assert.equal(result.confirmed, true); assert.equal(result.status, 'already_polished');
  assert.equal(result.confirmation.itemId, '321'); assert.equal(result.confirmation.sellerId, '121');
  assert.ok(calls[0].url.includes('/mtop.taobao.idle.item.polish/'));
  assert.deepEqual(JSON.parse(new URLSearchParams(calls[0].options.body).get('data')), { itemId: '321' });
});

test('only a genuine MTOP success or exact already-polished code confirms completion', async () => {
  const { shop, product } = fixture();
  for (const [body, expected] of [
    [{ ret: ['SUCCESS::调用成功'], data: {} }, true],
    [{ ret: ['SUCCESS::调用成功'], data: { success: false } }, false],
    [{ ret: ['SUCCESS::调用成功'], data: { result: false } }, false],
    [{ ret: [], data: { success: true } }, false],
    [{ ret: ['FAIL_SYS_SESSION_EXPIRED::登录失效'], data: {} }, false],
    [{ ret: ['FAIL_BIZ_OTHER::已经擦亮过了'], data: {} }, false]
  ]) {
    const { p } = connector(body); const result = await p.polishRemoteProduct(shop, product);
    assert.equal(result.ok, expected); assert.equal(Boolean(result.confirmation), expected);
  }
});

test('cross-shop, expired, offline, and draft listings cannot issue a remote polish request', async () => {
  const { shop, product } = fixture(); const { p, calls } = connector({ ret: ['SUCCESS'], data: {} });
  for (const [s, item] of [[{ ...shop, cookies: 'unb=999;_m_h5_tk=test_123' }, product],
    [{ ...shop, authStatus: 'expired' }, product], [shop, { ...product, shopId: 'foreign' }],
    [shop, { ...product, online: false }], [shop, { ...product, transferDraft: 'draft' }]]) {
    assert.equal((await p.polishRemoteProduct(s, item)).ok, false);
  }
  assert.equal(calls.length, 0);
});

test('already-polished does not invent a new polish time, and verified same-day repeats do not send again', async () => {
  const { state, shop, product } = fixture(); let now = Date.now(), calls = 0;
  product.lastPolishedAt = '2026-11-09 08:00:00';
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now, Platform: {
    polishRemoteProduct: async () => { calls++; return { ok: true, confirmed: true, status: 'already_polished', confirmation: proof(product, shop, 'already_polished', now) }; }
  } });
  const first = await runner.products('polish', [product.id]);
  assert.equal(first.ok, true); assert.equal(first.succeeded, 0); assert.equal(first.already, 1); assert.equal(first.failed, 0);
  assert.equal(product.lastPolishedAt, '2026-11-09 08:00:00');
  assert.equal(Engine.getProductPolishState(product, shop, now).confirmedToday, true);
  const second = await runner.products('polish', [product.id]);
  assert.equal(second.already, 1); assert.equal(calls, 1);
  now += 86400000; await runner.products('polish', [product.id]); assert.equal(calls, 2, 'a new Beijing day may contact the platform again');
});

test('unconfirmed or mismatched evidence never advances timestamps in direct or batch operations', async () => {
  const { state, shop, product } = fixture();
  assert.equal(Engine.dispatch(state, 'product.polishOne', { id: product.id }).ok, false);
  assert.equal(Engine.dispatch(state, 'product.polishOne', { id: product.id, confirmation: { ...proof(product, shop), sellerId: '999' } }).ok, false);
  assert.equal(Engine.dispatch(state, 'product.batchAction', { batchType: 'polish', ids: [product.id] }).ok, false);
  const runner = createRunner({ Engine, readState: () => state, persist() {}, Platform: { polishRemoteProduct: async () => ({ ok: true }) } });
  assert.equal((await runner.products('polish', [product.id])).failed, 1);
  assert.equal(product.lastPolishedAt, undefined); assert.equal(product.polishConfirmation, undefined);
});

test('batch summaries distinguish new completion, already completed, and real failure', async () => {
  const { state, shop, product } = fixture();
  const products = [product, { ...product, id: 'p2', xianyuItemId: '322' }, { ...product, id: 'p3', xianyuItemId: '323' }];
  state.sales.products = products;
  const runner = createRunner({ Engine, readState: () => state, persist() {}, Platform: {
    polishRemoteProduct: async (_s, p) => p.id === 'p3' ? { ok: false, reason: 'FAIL_SYS_SESSION_EXPIRED::登录已失效，请更新授权' }
      : { ok: true, confirmed: true, status: p.id === 'p2' ? 'already_polished' : 'polished', confirmation: proof(p, shop, p.id === 'p2' ? 'already_polished' : 'polished') }
  } });
  const result = await runner.products('polish', products.map(p => p.id));
  assert.deepEqual([result.succeeded, result.already, result.failed], [1, 1, 1]);
  assert.ok(product.lastPolishedAt); assert.equal(products[1].lastPolishedAt, undefined); assert.equal(products[2].lastPolishedAt, undefined);
  assert.match(state.common.automation.activity[0].detail, /本次擦亮 1 · 已擦亮 1 · 失败 1/);
  assert.match(result.results[2].reason, /登录已失效/);
});

test('the verification day uses Beijing time rather than UTC or the host timezone', () => {
  assert.equal(Engine.polishDay('2026-11-11T15:59:59Z'), '2026-11-11');
  assert.equal(Engine.polishDay('2026-11-11T16:00:00Z'), '2026-11-12');
});

function shopProof(shop, headerType = 3, hasPolish = true, hasTaskPolish = true, at = Date.now()) {
  return { scope: 'shop', platform: 'xianyu', sellerId: shop.sellerId,
    source: 'mtop.taobao.idle.user.publish.items', version: '9.3', headerType,
    hasPolish, hasTaskPolish, checkedAt: new Date(at).toISOString() };
}

function officialConnector({ headerType = 3, before = false, after = true, owner = '121', selfFlag = true, taskAfter = true, mutationRet = 'SUCCESS::调用成功', unknown = false } = {}) {
  const calls = []; let submitted = false;
  const context = { module: { exports: {} }, URLSearchParams, fetch: async (url, options) => {
    const api = url.split('/h5/')[1].split('/')[0];
    const version = url.split('/h5/')[1].split('/')[1];
    const data = JSON.parse(new URLSearchParams(options.body).get('data'));
    calls.push({ api, version, data });
    let body;
    if (api === 'mtop.idle.web.user.page.head') body = { ret: ['SUCCESS'], data: { baseInfo: { kcUserId: owner, self: selfFlag }, module: { base: { displayName: 'Test seller' } } } };
    else if (api === 'mtop.taobao.idle.user.publish.items') {
      const flag = submitted ? after : before;
      body = { ret: ['SUCCESS'], data: unknown ? {} : { headerType,
        exposureShop: { hasPolish: flag }, exposureCoin: { hasPolish: flag, hasTaskPolish: submitted ? taskAfter : before },
        exposureBall: { exposure: flag } } };
    } else if (api === 'mtop.taobao.idle.item.polish') { submitted = true; body = { ret: [mutationRet], data: {} }; }
    else throw new Error('Unexpected API ' + api);
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  } };
  vm.runInNewContext(source, context); return { p: context.module.exports, calls };
}

test('official one-click uses v2 and the correct task mode for each official header, then reads completion', async () => {
  const { shop } = fixture();
  for (const [headerType, data] of [[3, { doTask: false }], [2, { doTask: true }], [1, {}]]) {
    const { p, calls } = officialConnector({ headerType });
    const out = await p.polishRemoteShop(shop);
    assert.equal(out.ok, true); assert.equal(out.confirmed, true); assert.equal(out.status, 'completed');
    const mutation = calls.filter(c => c.api === 'mtop.taobao.idle.item.polish');
    assert.equal(mutation.length, 1); assert.equal(mutation[0].version, '2.0'); assert.deepEqual(mutation[0].data, data);
    const reads = calls.filter(c => c.api === 'mtop.taobao.idle.user.publish.items');
    assert.equal(reads.length, 2); assert.equal(reads[0].version, '9.3');
    assert.deepEqual(reads[0].data, { pageNumber: 1, rowsPerPage: 20, auctionTypes: ['b', 'd', 'a'], onlineSubTab: 1 });
    assert.equal(Engine.getShopPolishState({ ...shop, officialPolishState: out.state }).completedToday, true);
  }
});

test('a fresh official completed state avoids another mutation, regardless of local product receipts', async () => {
  const { shop, product } = fixture(); product.polishConfirmation = proof(product, shop, 'already_polished');
  for (const before of [false, true]) {
    const { p, calls } = officialConnector({ before });
    const out = await p.polishRemoteShop(shop);
    assert.equal(out.status, before ? 'already_completed' : 'completed');
    assert.equal(calls.filter(c => c.api === 'mtop.taobao.idle.item.polish').length, before ? 0 : 1);
    assert.equal(calls[0].api, 'mtop.idle.web.user.page.head');
  }
});

test('a success envelope or item-already-polished result cannot override incomplete official task flags', async () => {
  const { shop } = fixture();
  for (const config of [{ after: false }, { headerType: 2, taskAfter: false },
    { after: false, mutationRet: 'FAIL_BIZ_IDLEITEM_POLISH_AGAIN::已擦亮' }, { unknown: true }]) {
    const { p, calls } = officialConnector(config); const out = await p.polishRemoteShop(shop);
    assert.equal(out.ok, false); assert.equal(Boolean(out.confirmed), false);
    assert.equal(Engine.getShopPolishState({ ...shop, officialPolishState: out.state }).completedToday, false);
    if (config.unknown) assert.equal(calls.filter(c => c.api === 'mtop.taobao.idle.item.polish').length, 0);
  }
});

test('the authenticated self identity, not a matching local cookie field, authorizes official shop actions', async () => {
  const { shop } = fixture(); const { p, calls } = officialConnector({ owner: '999' });
  assert.equal((await p.polishRemoteShop(shop)).ok, false);
  assert.deepEqual(calls.map(c => c.api), ['mtop.idle.web.user.page.head']);
  const blocked = officialConnector();
  for (const s of [{ ...shop, authStatus: 'expired' }, { ...shop, authStatus: 'mismatch' }, { ...shop, platform: 'taobao' }]) {
    assert.equal((await blocked.p.polishRemoteShop(s)).ok, false);
  }
  assert.equal(blocked.calls.length, 0);
  const foreignPage = officialConnector({ selfFlag: false });
  assert.equal((await foreignPage.p.polishRemoteShop(shop)).ok, false);
  assert.equal(foreignPage.calls.length, 1);
});

test('shop-wide proof is owner-bound, day-bound and distinct from per-item polish proof', () => {
  const { state, shop, product } = fixture();
  product.polishConfirmation = proof(product, shop);
  assert.equal(Engine.getShopPolishState(shop).completedToday, false);
  for (const patch of [{ sellerId: '999' }, { scope: 'item' }, { source: 'mtop.taobao.idle.item.polish' }, { checkedAt: 'bad' }]) {
    assert.equal(Engine.dispatch(state, 'shop.polish.update', { id: shop.id, state: { ...shopProof(shop), ...patch } }).ok, false);
  }
  const incomplete = { ...shopProof(shop, 2, true, false), completed: true };
  assert.equal(Engine.dispatch(state, 'shop.polish.update', { id: shop.id, state: incomplete }).ok, true);
  assert.equal(Engine.getShopPolishState(shop).completedToday, false, 'derived from both flags, not a claimed completed field');
  Engine.dispatch(state, 'shop.polish.update', { id: shop.id, state: shopProof(shop) });
  assert.equal(Engine.getShopPolishState(shop).completedToday, true);
  assert.equal(Engine.getShopPolishState(shop, Date.now() + 86400000).completedToday, false);
});

test('the runner records one shop operation without fabricating individual polish timestamps', async () => {
  const { state, shop, product } = fixture(); const calls = [];
  state.sales.products.push({ ...product, id: 'p2', xianyuItemId: '322' });
  const runner = createRunner({ Engine, readState: () => state, persist() {}, Platform: {
    polishRemoteShop: async s => { calls.push(s.id); return { ok: true, status: 'completed', state: shopProof(s), submittedAt: new Date().toISOString() }; }
  } });
  const out = await runner.polishShops([shop.id, shop.id]);
  assert.deepEqual(calls, [shop.id]); assert.equal(out.succeeded, 1); assert.equal(out.failed, 0);
  assert.ok(shop.lastOfficialPolishedAt); assert.equal(Engine.getShopPolishState(shop).completedToday, true);
  assert.ok(state.sales.products.every(p => !p.lastPolishedAt && !p.polishConfirmation));
});

test('selected item operations remain per-item and scheduled whole-shop operations respect product exclusions', async () => {
  for (const fullShop of [false, true]) {
    const { state, shop, product } = fixture(); const calls = [];
    const now = new Date('2026-11-12T02:00:00Z').getTime();
    shop.autoPolish = true; product.autoPolish = true;
    state.sales.products.push({ ...product, id: 'p2', xianyuItemId: '322', autoPolish: fullShop });
    Object.assign(state.common.automation, { autoPolishEnabled: true, autoPolishConfigured: true, autoPolishCron: '10:00' });
    const runner = createRunner({ Engine, clock: () => now, readState: () => state, persist() {}, Platform: {
      polishRemoteShop: async s => { calls.push('shop:' + s.id); return { ok: true, status: 'completed', state: shopProof(s, 3, true, true, now) }; },
      polishRemoteProduct: async (s, p) => { calls.push('item:' + p.id); return { ok: true, confirmed: true, status: 'polished', confirmation: proof(p, s, 'polished', now) }; }
    } });
    await runner.maintenance();
    assert.deepEqual(calls, [fullShop ? 'shop:s' : 'item:p']);
    assert.equal(Engine.getShopPolishState(shop, now).completedToday, fullShop);
    assert.equal(state.sales.products[1].lastPolishedAt, undefined);
    calls.length = 0;
    await runner.products('polish', ['p2'], { recheck: true });
    assert.deepEqual(calls, ['item:p2']);
  }
});
