'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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

test('selected operations and scheduled polish update only after platform acknowledgement', async () => {
  const { state, shop, product } = fixture();
  const untouched = { ...product, id: 'p2', xianyuItemId: '322', autoPolish: false };
  state.sales.products.push(untouched);
  const seen = [];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => Date.UTC(2026, 10, 10, 1, 0),
    Platform: {
      polishRemoteProduct: async (s, p) => { seen.push(p.id); return { ok: s === shop }; },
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
