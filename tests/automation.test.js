'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const Engine = require('../src/core/engine');
const Connector = require('../src/core/platform-connector');
const { createRunner } = require('../src/core/automation');
const { createConfirmationServer } = require('../src/server/confirmation');

const fixture = () => {
  const state = Engine.createInitialState();
  const shop = { id: 'shop', platform: 'xianyu', sellerId: '121', cookies: 'test', autoDeliver: true, autoPolish: true };
  state.sales.shops.push(shop);
  const product = { id: 'p1', platform: 'xianyu', xianyuItemId: '321', shopId: shop.id, title: '测试商品', online: true, stock: 4, autoPolish: true };
  state.sales.products.push(product);
  return { state, shop, product };
};

function connectorWith(fetch) {
  const sandbox = { module: { exports: {} }, fetch, URL, URLSearchParams };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/core/platform-connector.js'), 'utf8'), sandbox);
  return sandbox.module.exports;
}

test('collects real product metadata and refuses a login page or an unrelated URL', async () => {
  const payload = '<script type="application/ld+json">{"@type":"Product","name":"原标题 &amp; 商品","description":"原描述","offers":{"price":"19.80"},"image":["https://images.example.test/a.png"]}</script>';
  let calls = 0;
  const connector = connectorWith(async (url, opts) => {
    calls++;
    assert.equal(url, 'https://item.taobao.com/item.htm?id=123456789012');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'manual');
    return { ok: true, status: 200, text: async () => calls === 1 ? payload : '<title>登录 - 淘宝</title>' };
  });
  assert.equal((await connector.collectTransferSource('taobao', 'https://item.taobao.com.evil.test/item.htm?id=123456789012')).ok, false);
  assert.equal(calls, 0);
  const source = await connector.collectTransferSource('taobao', '商品分享 https://item.taobao.com/item.htm?id=123456789012&token=drop');
  assert.equal(source.ok, true);
  assert.equal(source.source.title, '原标题 & 商品');
  assert.equal(source.source.price, 19.8);
  const blocked = await connector.collectTransferSource('taobao', source.source.url);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.source.itemId, '123456789012');
});

test('uses seller quantities, preserves zero, and never fills missing inventory with one', async () => {
  const connector = connectorWith(async (url, opts) => {
    const api = new URL(url).pathname.split('/')[2];
    const data = opts.body ? JSON.parse(new URLSearchParams(opts.body).get('data')) : {};
    let response = { ret: ['FAIL_SYS_API_NOT_FOUNDED'] };
    if (api === 'mtop.idle.web.xyh.item.list') {
      response = { ret: ['SUCCESS'], data: { nextPage: data.pageNumber === 1, cardList: data.pageNumber === 1 ?
        [{ cardData: { itemId: '32101', title: 'A', quantity: 0 } }, { itemId: '32102', title: 'B', detailParams: { stock: '15' } }] :
        [{ itemId: '32103', title: 'C' }, { itemId: '32104', title: 'D', skuList: [{ stock: 0 }, { stock: 7 }] }, { itemId: '32105', title: 'E' }] } };
    } else if (api === 'mtop.idle.pc.idleitem.editDetail' && data.itemId === '32103') {
      response = { ret: ['SUCCESS'], data: { itemId: data.itemId, itemPriceDTO: { quantity: '23' } } };
    } else if (api === 'mtop.idle.pc.idleitem.editDetail') {
      response = { ret: ['FAIL_SYS_SESSION_EXPIRED'] };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(response) };
  });
  const remote = await connector.fetchShopRemoteData({ sellerId: '121', platform: 'xianyu', cookies: 'unb=121;cookie2=test;_m_h5_tk=token_100' });
  assert.equal(remote.remoteItemsComplete, true);
  assert.deepEqual(Array.from(remote.remoteItems, p => p.stock), [0, 15, 23, 7, null]);
  assert.match(remote.remoteItems[4].stockSyncError, /授权/);

  const { state, shop } = fixture();
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteItems: remote.remoteItems });
  const known = state.sales.products.find(p => p.xianyuItemId === '32103');
  const unknown = state.sales.products.find(p => p.xianyuItemId === '32105');
  assert.equal(known.stock, 23);
  assert.equal(unknown.stock, null);
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteItems: [{ itemId: '32103', stock: '' }] });
  assert.equal(known.stock, 23);
  assert.match(known.stockSyncError, /库存/);
  assert.equal(unknown.online, true, 'partial sync must not mark missing items offline');
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteItemsComplete: true, remoteItems: [] });
  assert.equal(unknown.online, false, 'explicitly complete catalog may mark listings offline');
});

test('resolves Pinduoduo product links and returns a known ID even when the title is blocked', async () => {
  const calls = [];
  const direct = 'https://mobile.yangkeduo.com/goods.html?goods_id=123456789012';
  const short = 'https://mobile.yangkeduo.com/goods2.html?ps=TestShare1';
  const refused = 'https://p.pinduoduo.com/TestShare2';
  const connector = connectorWith(async (url, opts) => {
    calls.push(url);
    assert.equal(opts.credentials, 'omit');
    const redirect = url === short ? '/mall_quality_assurance.html?goods_id=123456789012&_oak_share_url=ignored'
      : url === refused ? 'https://untrusted.example/goods.html?goods_id=123456789012' : null;
    return { ok: !redirect, status: redirect ? 307 : 200, headers: { get: name => name === 'location' ? redirect : null },
      text: async () => '<title>拼多多</title>' };
  });
  for (const input of ['123456789012', '活动 https://mobile.yangkeduo.com/goods1.html?goods_id=123456789012',
    'https://mobile.yangkeduo.com/goods2.html?goods_id=123456789012&extra=123',
    'https://mobile.yangkeduo.com/duo_coupon_landing.html?goods_id=123456789012']) {
    assert.equal(connector.transferSource('pdd', input)?.url, direct);
  }
  assert.equal(connector.isPublicListingURL(short), true);
  assert.equal(connector.isPublicListingURL(short + '&other=1'), false);
  const result = await connector.collectTransferSource('pdd', '分享商品 ' + short + '，复制查看');
  assert.equal(result.ok, false);
  assert.equal(result.source.url, direct);
  assert.match(result.error, /已识别商品编号/);
  const unsafe = await connector.collectTransferSource('pdd', refused);
  assert.equal(unsafe.ok, false);
  assert.equal(unsafe.source, undefined);
  assert.deepEqual(calls, [short, direct, refused]);
});

test('platform switch validates, selects matching tabs, and preserves shared card stock', () => {
  const state = Engine.createInitialState();
  Engine.dispatch(state, 'nav.set', { section: 'sales', view: 'shops', subView: 'xianyu' });
  assert.equal(Engine.dispatch(state, 'meta.setPlatformScope', { platformScope: 'taobao' }).ok, true);
  assert.equal(state.meta.activeSubView, 'taobao');
  assert.equal(state.meta.platformScope, 'taobao');
  assert.equal(Engine.dispatch(state, 'meta.setPlatformScope', { platformScope: 'pdd' }).ok, false);
  assert.equal(state.meta.platformScope, 'taobao');
  state.sales.orders.push({ platform: 'taobao', status: 'shipped', amount: 5 }, { platform: 'xianyu', status: 'shipped', amount: 8 });
  state.kami.stock.push({ status: 'unsold' });
  assert.equal(Engine.getOverviewMetrics(state, 'taobao').totalRevenue, 5);
  assert.equal(Engine.getOverviewMetrics(state, 'taobao').unsoldCards, 1);
  assert.equal(Engine.dispatch(state, 'meta.setPlatformScope', { platformScope: 'ALL' }).meta.activeSubView, 'all');
});

test('transfer drafts cannot ship, and only a bound paid target listing may use the selected card or text', async () => {
  const { state, shop } = fixture();
  const kind = Engine.dispatch(state, 'kami.kind.create', { name: '真实卡种测试', type: 'fixed' }).kind;
  Engine.dispatch(state, 'kami.stock.import', { kindId: kind.id, rawText: 'TESTCARD TESTPASS' });
  const add = (number, settings = {}) => Engine.dispatch(state, 'service.transfer.create', {
    source: { platform: 'taobao', itemId: '1000' + number, title: '源商品 ' + number }, price: 20, shopId: shop.id, ...settings
  });
  assert.equal(add(1, { fulfillment: 'kind' }).ok, false);
  assert.equal(add(1, { fulfillment: 'text' }).ok, false);
  const card = add(2, { fulfillment: 'kind', kindId: kind.id });
  const text = add(3, { fulfillment: 'text', fixedText: '交付口令', requireBuyerConfirmation: true });
  const manual = add(4);
  assert.equal(card.product.kindId, '');
  assert.equal(card.product.online, false);
  assert.equal(state.kami.consignRules.length, 0);
  assert.equal(Engine.dispatch(state, 'order.create', { productId: card.product.id, buyerNick: '测试买家' }).autoDelivery.ok, false);
  const fallback = Engine.dispatch(state, 'kami.consign.create', { platform: 'xianyu', productId: '', contentMode: 'text', fixedText: '不能提前发货' });
  assert.equal(fallback.ok, true);
  const items = [2, 3, 4].map(n => ({ itemId: '2100' + n, title: '闲鱼实际商品 ' + n, stock: 10 }));
  const order = n => ({ orderNo: 'TEST-SALE-' + n, xianyuItemId: '2100' + n, sellerUserId: shop.sellerId, status: 'pending_ship', quantity: 1 });
  assert.equal(Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteItems: items, remoteOrders: [order(2)] }).autoDeliveredOrders, 0);
  const bind = (record, num) => {
    const product = state.sales.products.find(p => p.xianyuItemId === '2100' + num);
    const out = Engine.dispatch(state, 'service.transfer.bindPublished', { id: record.transfer.id, productId: product.id });
    assert.equal(out.ok, true);
    return out.product;
  };
  assert.equal(Engine.dispatch(state, 'service.transfer.bindPublished', { id: card.transfer.id, productId: card.product.id }).ok, false);
  const boundCard = bind(card, 2);
  const boundText = bind(text, 3);
  bind(manual, 4);
  const res = Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: [order(2), order(3), order(4)] });
  assert.equal(res.autoDeliveredOrders, 1);
  assert.match(res.autoDeliveredList[0].message, /TESTCARD/);
  assert.equal(boundCard.stock, 10, 'platform inventory is not decremented locally by delivery');
  const textOrder = state.sales.orders.find(o => o.productId === boundText.id);
  assert.equal(textOrder.status, 'pending_ship');
  assert.ok(textOrder.buyerConfirmation);
  assert.equal(state.sales.orders.find(o => o.orderNo === 'TEST-SALE-4').status, 'pending_ship');
});

test('buyer confirmation page does not release goods on GET, but explicit POST releases exactly once', async t => {
  const { state, shop, product } = fixture();
  const secret = 'test-secret-only-'.repeat(3);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'xianbao-confirm-test-'));
  const server = createConfirmationServer({ secret, file: path.join(temp, 'requests.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); fs.rmSync(temp, { recursive: true, force: true }); });
  const actual = 'http://127.0.0.1:' + server.address().port;
  const publicBase = 'https://confirm.example.test';
  const opaque = 'a'.repeat(64);
  const messages = [];
  const shipments = [];
  const Platform = {
    requestRemote: async ({ url, method, headers }) => {
      const res = await fetch(actual + new URL(url).pathname, { method, headers });
      return { ok: res.ok, json: await res.json() };
    },
    sendBuyerMessage: async (_s, _o, msg) => { messages.push(msg); return { ok: true }; },
    deliverRemoteOrder: async (_s, o) => { shipments.push(o.messages); return { ok: true }; }
  };
  const runner = createRunner({ Engine, Platform, readState: () => state, persist() {}, makeToken: () => opaque });
  Engine.dispatch(state, 'kami.consign.saveForProduct', {
    productId: product.id, contentMode: 'text', fixedText: 'PRIVATE-$&-CONTENT', statementEnabled: true, requireBuyerConfirmation: true
  });
  const incoming = [{ orderNo: 'ORDER-1', xianyuItemId: product.xianyuItemId, status: 'pending_pay', sellerUserId: shop.sellerId, buyerUserId: '133', sessionId: '14' }];
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: [{ ...incoming[0], sellerUserId: '999', status: 'pending_ship' }] });
  assert.equal(state.sales.orders.length, 0, 'an order belonging to another seller is ignored');
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  incoming[0].status = 'pending_ship';
  const out = Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  assert.equal(out.autoDeliveredList.length, 0);
  const order = state.sales.orders[0];
  assert.equal(order.status, 'pending_ship');
  assert.equal(Engine.dispatch(state, 'order.batchShip', { ids: [order.id] }).waitingCount, 1);
  assert.equal(Engine.dispatch(state, 'order.virtualShip', { id: order.id }).ok, false);
  await runner.confirmations(shop, incoming);
  assert.equal(messages.length, 0, 'without a confirmation service the order stays pending');
  state.common.confirmationRelay = { url: publicBase, secret };
  await runner.confirmations(shop, incoming);
  assert.equal(messages.length, 1);
  assert.ok(messages[0].includes(publicBase + '/confirm/' + opaque));
  assert.ok(!messages[0].includes('PRIVATE-'));
  assert.ok(!messages[0].includes('\\n'));
  assert.equal(state.kami.records.length, 0);
  assert.equal((await fetch(actual + '/api/requests/' + opaque)).status, 401);
  assert.equal((await fetch(actual + '/confirm/' + opaque)).status, 200);
  await runner.confirmations(shop, incoming);
  assert.equal(shipments.length, 0);
  assert.equal((await fetch(actual + '/confirm/' + opaque, { method: 'POST' })).status, 200);
  await runner.confirmations(shop, [{ ...incoming[0], status: 'refunding' }]);
  assert.equal(shipments.length, 0, 'an after-sales order must not ship even if the link was confirmed');
  await runner.confirmations(shop, incoming);
  await runner.confirmations(shop, incoming);
  assert.equal(shipments.length, 1);
  assert.ok(shipments[0].some(text => text.includes('PRIVATE-$&-CONTENT')));
  assert.equal(order.status, 'shipped');
});

test('a missing confirmation service explains the block and configuration recovery sends only the declaration', async () => {
  const { state, shop, product } = fixture();
  const messages = [], shipments = [];
  const incoming = [{ orderNo: 'SETUP-ORDER', xianyuItemId: product.xianyuItemId, status: 'pending_ship', sellerUserId: shop.sellerId, buyerUserId: '133', sessionId: '14' }];
  Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE-DELIVERY', statementEnabled: true, requireBuyerConfirmation: true });
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  const runner = createRunner({ Engine, readState: () => state, persist() {}, makeToken: () => 'b'.repeat(64), Platform: {
    requestRemote: async () => ({ ok: true, json: { ok: true, confirmed: false } }),
    sendBuyerMessage: async (_s, _o, text) => { messages.push(text); return { ok: true }; },
    deliverRemoteOrder: async () => { shipments.push(true); return { ok: true }; }
  } });
  const order = state.sales.orders[0];
  await runner.confirmations(shop, incoming);
  assert.match(order.buyerConfirmation.setupError, /确认服务/);
  const count = state.common.automation.activity.length;
  await runner.confirmations(shop, incoming);
  assert.equal(state.common.automation.activity.length, count, 'unchanged setup failures must not flood activity');
  assert.equal(messages.length, 0); assert.equal(shipments.length, 0);
  state.common.confirmationRelay = { url: 'https://confirm.example.test', secret: 's'.repeat(32) };
  await runner.confirmations(shop, incoming);
  assert.equal(messages.length, 1); assert.ok(!messages[0].includes('PRIVATE-DELIVERY'));
  assert.equal(order.buyerConfirmation.setupError, undefined);
  assert.ok(order.buyerConfirmation.sentAt); assert.equal(order.status, 'pending_ship'); assert.equal(shipments.length, 0);
});

test('confirmation setup rejects incomplete HTTPS configuration before contacting any service', async () => {
  const { state } = fixture();
  for (const value of [{}, { url: 'http://confirm.example.test', secret: 's'.repeat(32) },
    { url: 'https://confirm.example.test/path', secret: 's'.repeat(32) },
    { url: 'https://confirm.example.test', secret: 'short' }]) {
    state.common.confirmationRelay = value;
    assert.equal(Engine.getConfirmationServiceStatus(state).ok, false);
  }
  state.common.confirmationRelay = { url: 'https://confirm.example.test/', secret: 's'.repeat(32) };
  assert.deepEqual(Engine.getConfirmationServiceStatus(state), { ok: true, base: 'https://confirm.example.test', reason: '' });
});

test('definitely unsent declarations retry after backoff and platform uncertainty never duplicates a declaration', async () => {
  for (const uncertain of [false, true]) {
    const { state, shop, product } = fixture(); let now = Date.now(), calls = 0;
    state.common.confirmationRelay = { url: 'https://confirm.example.test', secret: 's'.repeat(32) };
    Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE-DELIVERY', statementEnabled: true, requireBuyerConfirmation: true });
    const incoming = [{ orderNo: 'RETRY-ORDER', xianyuItemId: product.xianyuItemId, status: 'pending_ship', sellerUserId: shop.sellerId }];
    Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
    const order = state.sales.orders[0];
    const runner = createRunner({ Engine, clock: () => now, readState: () => state, persist() {}, makeToken: () => 'c'.repeat(64), Platform: {
      requestRemote: async () => ({ ok: true, json: { ok: true, confirmed: false } }),
      sendBuyerMessage: async () => { calls++; return calls === 1 ? { ok: false, retryable: !uncertain, uncertain, reason: uncertain ? '等待平台确认' : '聊天尚未连接' } : { ok: true }; }
    } });
    await runner.confirmations(shop, incoming); await runner.confirmations(shop, incoming);
    assert.equal(calls, 1);
    now += 15000; await runner.confirmations(shop, incoming); await runner.confirmations(shop, incoming);
    assert.equal(calls, uncertain ? 1 : 2);
    assert.equal(Boolean(order.buyerConfirmation.sentAt), !uncertain);
    assert.equal(order.status, 'pending_ship'); assert.equal(order.deliveredMessage, '');
  }
});

test('confirmation service errors are visible and recover without replaying acknowledged declarations', async () => {
  const { state, shop, product } = fixture(); let healthy = false, messages = 0;
  state.common.confirmationRelay = { url: 'https://confirm.example.test', secret: 's'.repeat(32) };
  Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE', requireBuyerConfirmation: true });
  const incoming = [{ orderNo: 'RELAY-ORDER', xianyuItemId: product.xianyuItemId, status: 'pending_ship', sellerUserId: shop.sellerId }];
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  const order = state.sales.orders[0];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, makeToken: () => 'd'.repeat(64), Platform: {
    requestRemote: async () => healthy ? { ok: true, json: { ok: true, confirmed: false } } : { ok: false, status: 401 },
    sendBuyerMessage: async () => { messages++; return { ok: true }; }
  } });
  await runner.confirmations(shop, incoming);
  assert.match(order.buyerConfirmation.serviceError, /401/); assert.equal(messages, 0);
  healthy = true; await runner.confirmations(shop, incoming);
  assert.equal(messages, 1); assert.equal(order.buyerConfirmation.serviceError, undefined);
  await runner.confirmations(shop, incoming); assert.equal(messages, 1);
});

test('expired authorization prevents allocation and reports why a paid order is waiting', () => {
  const { state, shop, product } = fixture();
  shop.authStatus = 'expired';
  Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE' });
  const incoming = [{ orderNo: 'EXPIRED-ORDER', xianyuItemId: product.xianyuItemId, status: 'pending_ship', sellerUserId: shop.sellerId }];
  const out = Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  const order = state.sales.orders[0];
  assert.equal(out.autoDeliveredList.length, 0); assert.equal(order.status, 'pending_ship');
  assert.match(order.autoDeliveryError, /授权|登录/); assert.equal(state.kami.records.length, 0);
  shop.authStatus = 'authorized';
  const next = Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: incoming });
  assert.equal(next.autoDeliveredList.length, 1); assert.equal(order.autoDeliveryError, undefined);
});

test('auto-reply processes new buyer text once and does not answer the seller', async () => {
  const { state, shop } = fixture();
  const stamp = Date.UTC(2026, 10, 10, 1, 0);
  const conv = sender => ({
    singleChatUserConversation: {
      singleChatConversation: { cid: 'ROOM@goofish', extension: { extUserId: '32', itemSellerId: '121' } },
      lastMessage: { message: { senderId: sender, messageId: 'msg', createAt: stamp, content: { contentType: 1, text: { text: '任意咨询' } } } }
    }
  });
  assert.deepEqual(Connector.readXianyuIncomingMessages([conv('121')], '121'), []);
  const incoming = Connector.readXianyuIncomingMessages([conv('32')], '121');
  assert.equal(incoming.length, 1);
  const rule = Engine.dispatch(state, 'common.autoreply.create', { scene: 'ALL', matchType: 'any', reply: '您好' }).rule;
  const sent = [];
  const runner = createRunner({ Engine, Platform: { sendBuyerMessage: async (_s, m, reply) => { sent.push([m.buyerUserId, reply]); return { ok: true }; } },
    readState: () => state, persist() {}, clock: () => stamp });
  await runner.replies(shop, { imConnected: true, incomingMessages: incoming }, stamp - 10);
  assert.equal(sent.length, 0);
  state.common.automation.replyLiveConfigured = true;
  await runner.replies(shop, { imConnected: true, incomingMessages: [{ ...incoming[0], createdAt: stamp - 1000 }] }, stamp - 10);
  await runner.replies(shop, { imConnected: true, incomingMessages: incoming }, stamp - 10);
  await runner.replies(shop, { imConnected: true, incomingMessages: incoming }, stamp - 10);
  assert.deepEqual(sent, [['32', '您好']]);
  assert.equal(rule.hitCount, 1);
});

test('product replies use selected templates on the right item and at the right time', async () => {
  const { state, shop, product } = fixture();
  const other = { ...product, id: 'p2', xianyuItemId: '322' };
  state.sales.products.push(other);
  const create = (name, content) => Engine.dispatch(state, 'kami.template.create', { type: 'reply', name, content }).template;
  const bargain = create('议价', '该商品是固定价格');
  const oldRule = Engine.dispatch(state, 'common.autoreply.create', { matchType: 'any', reply: '店主稍后答复' }).rule;
  const config = {
    id: product.id, bargainTemplateId: bargain.id, offlineTemplateId: 'rule:' + oldRule.id,
    keywords: '还价，少点|优惠吗', onlineStart: '22:00', onlineEnd: '07:00'
  };
  assert.equal(Engine.dispatch(state, 'product.reply.save', { ...config, offlineTemplateId: 'TP-01' }).ok, false);
  assert.equal(Engine.dispatch(state, 'product.reply.save', { ...config, onlineStart: '07:00' }).ok, false);
  assert.equal(Engine.dispatch(state, 'product.reply.save', config).ok, true);
  state.common.automation.autoReplyCooldownSec = 0;
  const sent = [];
  let now = 0;
  const runner = createRunner({
    Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async (_shop, msg, reply) => { sent.push([msg.id, reply]); return { ok: true }; } }
  });
  let n = 0;
  let day = 10;
  async function incoming({ text, item = '321', hour, imConnected = true, remoteId }) {
    now = Date.UTC(2026, 10, day++, hour);
    const incomingMessages = Connector.readXianyuIncomingMessages([{
      singleChatUserConversation: {
        singleChatConversation: { cid: 'ROOM@goofish', extension: { extUserId: '32', itemSellerId: '121' } },
        lastMessage: { message: { senderId: '32', extension: { itemId: item }, messageId: remoteId || String(++n),
          createAt: now, content: { contentType: 1, text: { text } } } }
      }
    }], '121');
    return runner.replies(shop, { imConnected, incomingMessages }, now - 100);
  }
  await incoming({ text: '请问能少点吗', hour: 1, remoteId: 'bargain' }); // 09:00, away; bargain wins.
  await incoming({ text: '请问能少点吗', hour: 1, remoteId: 'bargain' });
  await incoming({ text: '在吗', hour: 14 }); // 22:00, just opened.
  await incoming({ text: '在吗', hour: 19 }); // 03:00, overnight online.
  await incoming({ text: '在吗', hour: 23 }); // 07:00, just closed.
  await incoming({ text: '还价', item: '322', hour: 1 });
  await incoming({ text: '在吗', item: '', hour: 1 });
  await incoming({ text: '在吗', hour: 1, imConnected: false });
  assert.deepEqual(sent, [['bargain', '该商品是固定价格'], ['3', '店主稍后答复']]);
  assert.equal(oldRule.hitCount, 0, 'using the text must not activate the source shop rule');

  Engine.dispatch(state, 'common.autoreply.update', { id: oldRule.id, reply: '请留言' });
  Engine.dispatch(state, 'product.reply.save', { ...config, offlineMode: 'always' });
  await incoming({ text: '在吗', hour: 15 });
  assert.equal(sent.at(-1)[1], '请留言', 'updates to reusable text apply without saving the product again');
  Engine.dispatch(state, 'common.autoreply.toggle', { id: oldRule.id });
  await incoming({ text: '在吗', hour: 15 });
  state.common.automation.autoReplyEnabled = false;
  await incoming({ text: '还价', hour: 15 });
  assert.equal(sent.length, 3, 'disabled template and master switch both prevent a send');

  Engine.dispatch(state, 'product.reply.save', { ...config, offlineTemplateId: '', enableLive: true });
  state.sales.orders.push({ shopId: shop.id, sessionId: 'ROOM', buyerUserId: '32', productId: product.id, status: 'refunding' });
  await incoming({ text: '还价', item: '', hour: 1 });
  assert.equal(sent.length, 3, 'the reply does not replace after-sales handling');
});

test('template categories are isolated and product choices survive synchronization', () => {
  const { state, shop, product } = fixture();
  const add = (type, content) => Engine.dispatch(state, 'kami.template.create', { type, name: 'Test ' + type, content, joinRandom: true }).template;
  const response = add('reply', '不能进入发货随机池');
  const desc = add('description', '工作台详情草稿');
  const review = add('autorate', '该商品专用回评');
  const freight = Engine.dispatch(state, 'order.freight.save', { name: '计费模板', fee: 2.5 }).template;
  assert.equal(response.joinRandom, false);
  assert.equal(Engine.dispatch(state, 'product.templates.save', { id: product.id, descriptionId: response.id }).ok, false);
  assert.equal(Engine.dispatch(state, 'product.templates.save', { id: product.id, descriptionId: desc.id, freightId: freight.id, reviewId: review.id }).ok, true);
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteItems: [{ itemId: product.xianyuItemId, title: '更新后的平台标题', desc: '平台详情' }] });
  assert.deepEqual(product.templates, { descriptionId: desc.id, freightId: freight.id, reviewId: review.id });
  assert.equal(product.desc, '平台详情');
  const order = { id: 'record-review', shopId: shop.id, productId: product.id, orderNo: 'review-order', status: 'completed' };
  state.sales.orders.push(order);
  Engine.dispatch(state, 'order.confirmRate', { id: order.id });
  assert.equal(order.sellerRateReply, review.content);
  const before = state.kami.statements.xianyu.content;
  const statement = Engine.dispatch(state, 'kami.statement.create', { platform: 'all', title: '通用声明', content: '声明 {$订单编号}', syncGlobal: false }).statement;
  assert.equal(state.kami.statements.xianyu.content, before);
  assert.equal(Engine.resolveStatementText(state, { statementId: statement.id }, 'xianyu', { order_no: '123' }), '声明 123');
  assert.equal(Engine.resolveStatementText(state, { statementId: statement.id }, 'taobao', { order_no: '123' }), '声明 123');

  // Even bad legacy flags and assignments cannot pull non-delivery templates into the dispatch.
  state.kami.templates = [response, desc];
  response.joinRandom = true;
  for (const [templateId, id] of [['RANDOM', 'random-order'], [response.id, 'wrong-category-order']]) {
    Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, templateId, contentMode: 'text', fixedText: '交付正文', statementEnabled: false });
    state.sales.orders.push({ id, shopId: shop.id, productId: product.id, orderNo: id, status: 'pending_ship', platform: 'xianyu', quantity: 1 });
    const out = Engine.dispatch(state, 'order.deliverManual', { id });
    assert.equal(out.ok, true);
    assert.equal(out.deliveryMessages[0].trim(), '交付正文');
  }
});

test('product any-message mode replies with its template across scenes without keywords', async () => {
  const { state, shop, product } = fixture();
  const template = Engine.dispatch(state, 'kami.template.create', {
    type: 'reply', name: '商品统一答复', content: '请查看商品介绍，有问题请留言。'
  }).template;
  const config = { id: product.id, bargainTemplateId: template.id, keywords: '便宜点', offlineTemplateId: '' };
  assert.equal(Engine.dispatch(state, 'product.reply.save', config).ok, true);
  assert.equal(product.smartReply.matchType, 'contains', 'legacy products retain keyword matching');
  assert.equal(Engine.matchProductReply(state, product, '你好', Date.now()).matched, false);
  assert.equal(Engine.dispatch(state, 'product.reply.save', { ...config, matchType: 'any', keywords: '' }).ok, true);
  assert.equal(product.smartReply.keywords, '');
  assert.equal(Engine.dispatch(state, 'product.reply.save', { ...config, matchType: 'invalid' }).ok, false);
  state.common.automation.autoReplyCooldownSec = 0;
  state.sales.orders.push({ shopId: shop.id, sessionId: 'ROOM', buyerUserId: '32', productId: product.id,
    xianyuItemId: product.xianyuItemId, status: 'pending_pay' });
  const received = [];
  let time = Date.UTC(2026, 10, 11, 1, 0);
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => time,
    Platform: { sendBuyerMessage: async (_shop, msg, text) => { received.push([msg.id, text]); return { ok: true }; } } });
  const messages = ['你好', '怎么使用？', 'please help', '😀', '我需要售后'];
  for (const [index, text] of messages.entries()) {
    state.sales.orders[0].status = index === 4 ? 'refunding' : 'pending_pay';
    const msg = { id: 'any-' + index, sessionId: 'ROOM', buyerUserId: '32', sellerUserId: shop.sellerId,
      xianyuItemId: product.xianyuItemId, createdAt: time++, text };
    await runner.replies(shop, { imConnected: true, incomingMessages: [msg] }, time - 100);
    await runner.replies(shop, { imConnected: true, incomingMessages: [msg] }, time - 100);
  }
  assert.deepEqual(received, messages.map((_, index) => ['any-' + index, template.content]));
  const sent = received.length;
  const base = { sessionId: 'ROOM', buyerUserId: '32', sellerUserId: shop.sellerId,
    xianyuItemId: product.xianyuItemId, createdAt: time, text: '任意问法' };
  await runner.replies(shop, { imConnected: true, incomingMessages: [
    { ...base, id: 'unknown-item', xianyuItemId: '999' }, { ...base, id: 'empty', text: '   ' }
  ] }, time - 100);
  assert.equal(received.length, sent);
  state.common.automation.autoReplyEnabled = false;
  await runner.replies(shop, { imConnected: true, incomingMessages: [{ ...base, id: 'disabled' }] }, time - 100);
  assert.equal(received.length, sent);
  state.common.automation.autoReplyEnabled = true;
  Engine.dispatch(state, 'kami.template.toggle', { id: template.id });
  await runner.replies(shop, { imConnected: true, incomingMessages: [{ ...base, id: 'template-off' }] }, time - 100);
  assert.equal(received.length, sent);
});

test('selected operations and scheduled polish update only after platform acknowledgement', async () => {
  const { state, shop, product } = fixture();
  const untouched = { ...product, id: 'p2', xianyuItemId: '322', autoPolish: false };
  state.sales.products.push(untouched);
  const seen = [];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => Date.UTC(2026, 10, 10, 1, 0),
    Platform: {
      polishRemoteProduct: async (s, p) => { seen.push(p.id); return { ok: s === shop, confirmed: true, status: 'polished',
        confirmation: { platform: 'xianyu', itemId: p.xianyuItemId, sellerId: s.sellerId, code: 'SUCCESS', outcome: 'polished', checkedAt: new Date().toISOString() } }; },
      updateRemoteProduct: async () => ({ ok: false, reason: 'FAIL_SYS_USER_VALIDATE' })
    }
  });
  const result = await runner.products('offline', [product.id]);
  assert.equal(result.failed, 1);
  assert.equal(product.online, true);
  assert.equal(untouched.online, true);
  Object.assign(state.common.automation, { autoPolishEnabled: true, autoPolishConfigured: true, autoPolishCron: '09:00' });
  await runner.maintenance();
  await runner.maintenance();
  assert.deepEqual(seen, ['p1']);
  assert.ok(product.lastPolishedAt);
  assert.equal(untouched.lastPolishedAt, undefined);
});

test('the workbench exposes expired authorization and missing confirmation setup before a new order arrives', () => {
  const { state, shop, product } = fixture(); shop.nick = 'Test shop'; shop.authStatus = 'expired';
  Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE', requireBuyerConfirmation: true });
  const root = { innerHTML: '' };
  const sandbox = {
    window: { XianBaoEngine: Engine, __XIANBAO_TEST_MODE__: true, addEventListener() {}, location: { protocol: 'file:' } },
    document: { documentElement: { setAttribute() {} }, getElementById: id => id === 'app' ? root : null, querySelectorAll: () => [] },
    localStorage: { getItem: () => JSON.stringify(state), setItem() {}, removeItem() {} },
    navigator: {}, URL
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/web/app.js'), 'utf8'), sandbox);
  assert.match(root.innerHTML, /role="alert"/);
  assert.match(root.innerHTML, /登录已过期/);
  assert.match(root.innerHTML, /未配置买家确认服务/);
  assert.match(root.innerHTML, /data-action="reauth-shop"/);
  assert.match(root.innerHTML, /data-nav="common:settings:general"/);
});

test('logistics cannot bypass required buyer confirmation when expired authorization prevented automatic preparation', () => {
  const { state, shop, product } = fixture(); shop.authStatus = 'expired';
  Engine.dispatch(state, 'kami.consign.saveForProduct', { productId: product.id, contentMode: 'text', fixedText: 'PRIVATE', requireBuyerConfirmation: true });
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteOrders: [{ orderNo: 'GATED-EXPIRED', xianyuItemId: product.xianyuItemId, status: 'pending_ship', sellerUserId: shop.sellerId }] });
  const order = state.sales.orders[0];
  const result = Engine.dispatch(state, 'order.virtualShip', { id: order.id });
  assert.equal(result.ok, false); assert.equal(order.status, 'pending_ship'); assert.equal(order.shippedAt, '');
});

test('importing a confirmation-service connection validates only its URL and key and preserves shop/order data', async () => {
  const { state, shop } = fixture(); const root={innerHTML:''},input={};
  const sandbox={window:{XianBaoEngine:Engine,__XIANBAO_TEST_MODE__:true,addEventListener(){},location:{protocol:'file:'}},
    document:{documentElement:{setAttribute(){}},getElementById:id=>id==='app'?root:id==='confirm-relay-file'?input:null,querySelectorAll:()=>[]},
    localStorage:{getItem:()=>JSON.stringify(state),setItem(){},removeItem(){}},navigator:{},URL};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/web/app.js'),'utf8'),sandbox);
  sandbox.window.__XIANBAO_AGENT__.navigate('common','settings','general');
  assert.equal(typeof input.onchange,'function');
  input.files=[{text:async()=>JSON.stringify({url:'http://invalid.example',secret:'test-secret'.repeat(4)})}];
  await input.onchange();assert.equal(sandbox.window.__XIANBAO_AGENT__.getState().common.confirmationRelay,undefined);
  input.files=[{text:async()=>JSON.stringify({url:'https://confirm.example.test/',secret:'test-secret'.repeat(4),sales:{shops:[]}})}];
  await input.onchange();const current=sandbox.window.__XIANBAO_AGENT__.getState();
  assert.equal(current.common.confirmationRelay.url,'https://confirm.example.test');
  assert.equal(current.sales.shops[0].id,shop.id);assert.equal(current.sales.shops[0].cookies,'test');
});
