'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { encode } = require('@msgpack/msgpack');
const Im = require('../src/core/xianyu-im');
const Engine = require('../src/core/engine');
const loadPlatform = require('./load-platform.cjs');
const fs = require('node:fs');
const flush = () => new Promise(setImmediate);
function room(owner = '121', cid = '789') {
  return { type: 1, singleChatUserConversation: { singleChatConversation: { cid: cid + '@goofish', createAt: Date.now(),
    extension: { itemSellerId: owner, itemId: '321', extUserId: '32' } } } };
}
function push(id, { sender = '32', style = 1, type = 1, cid = '789' } = {}) {
  return { lwp: '/s/sync', headers: { mid: 'push-' + id, sid: 'sync' }, body: { syncPushPackage: { data: [
    { objectType: 40000, bizType: '1', data: Buffer.from(encode({ 1: { 1: { 1: sender + '@goofish' }, 2: cid + '@goofish', 3: id,
      4: style, 5: Date.now(), 6: { 1: 101, 3: { 4: type, 5: Buffer.from(JSON.stringify({ contentType: type, text: { text: '你好😀' } })) } },
      10: {} }, 4: 1 })).toString('base64') }
  ] } } };
}
function sockets({ owner = '121', foreignRoom = false, limited = true } = {}) {
  const instances = [], frames = [];
  class Socket {
    constructor() { this.handlers = {}; instances.push(this); queueMicrotask(() => this.emit('open')); }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    emit(type, event) { for (const fn of this.handlers[type] || []) fn(event); }
    frame(f) { this.emit('message', { data: JSON.stringify(f) }); }
    close() { this.closed = true; this.emit('close', {}); }
    send(raw) {
      const f = JSON.parse(raw); frames.push(f);
      if (!f.lwp) return;
      const response = body => queueMicrotask(() => this.frame({ code: 200, headers: { mid: f.headers.mid, 'reg-uid': owner + '@goofish' }, body }));
      if (f.lwp === '/reg' || f.lwp === '/!') response({});
      if (f.lwp === '/r/Conversation/getByCids') response([room(foreignRoom ? '999' : '121', f.body[0][0].split('@')[0])]);
      if (f.lwp === '/r/Conversation/listNewestPagination') limited
        ? queueMicrotask(() => this.frame({ code: 400, headers: { mid: f.headers.mid }, body: { code: '400600001', reason: 'flow controled' } }))
        : response({ userConvs: [room()], hasMore: false });
      if (f.lwp === '/r/MessageSend/sendByReceiverScope') response({ messageId: 'accepted' });
    }
  }
  return { Socket, instances, frames };
}
const client = (network, extras = {}) => Im.createClient({ WebSocket: network.Socket, sellerId: '121', appKey: 'test', deviceId: 'test-121',
  getToken: async () => ({ ok: true, accessToken: 'test' }), ...extras });

test('numeric MessagePack pushes are acknowledged, resolved once and retain every buyer text during history throttling', async () => {
  const n = sockets(); const c = client(n);
  await Promise.all([c.ensureConnected(), c.ensureConnected()]); await c.refreshHistory();
  assert.equal(c.snapshot().connected, true); assert.equal(c.snapshot().historyLimited, true);
  for (const [id, options] of [['one', {}], ['two', {}], ['one', {}], ['own', { sender: '121' }], ['system', { style: 2 }], ['card', { type: 14 }]]) n.instances[0].frame(push(id, options));
  await flush();
  assert.deepEqual(c.snapshot().incomingMessages.map(m => m.id), ['one', 'two']);
  assert.equal(c.snapshot().incomingMessages[0].text, '你好😀');
  assert.equal(n.frames.filter(f => f.lwp === '/r/Conversation/getByCids').length, 1);
  assert.equal(n.frames.filter(f => f.code === 200 && f.headers.sid === 'sync').length, 6);
  assert.equal(c.snapshot().changed.length, 1, 'order events stay available even when the event is a system card');
  assert.equal(n.instances.length, 1); c.close();
});

test('an authenticated live channel refuses foreign seller rooms and mismatched registration owners', async () => {
  const n = sockets({ foreignRoom: true }); const c = client(n); await c.ensureConnected(); n.instances[0].frame(push('foreign')); await flush();
  assert.equal(c.snapshot().incomingMessages.length, 0); assert.equal(c.snapshot().changed.length, 0); c.close();
  const wrong = sockets({ owner: '999' }); const other = client(wrong); await other.ensureConnected();
  assert.equal(other.snapshot().connected, false); assert.equal(other.snapshot().ownerId, '999'); other.close();
});

test('heartbeat and sends share the registered socket and reconnect only after a real disconnect', async () => {
  let now = Date.now(); const n = sockets(); const c = client(n, { now: () => now }); await c.ensureConnected();
  now += 15001; c.tick(); await flush(); await c.ensureConnected();
  assert.equal(n.frames.filter(f => f.lwp === '/!').length, 1); assert.equal(n.instances.length, 1);
  n.instances[0].close(); assert.equal(c.snapshot().connected, false); assert.equal(c.snapshot().ownerId, '121');
  await c.ensureConnected(); assert.equal(n.instances.length, 1, 'reconnect respects backoff');
  now += 60000; await c.ensureConnected(); assert.equal(n.instances.length, 2); assert.equal(c.snapshot().connected, true); c.close();
});

test('verified authorization survives transient checks, recovers stale pending state and still enforces actual expiry or mismatch', () => {
  const state = Engine.createInitialState(); const shop = { id: 's', sellerId: '121', platform: 'xianyu', authStatus: 'unverified',
    identityUid: '121', platformNickname: '本店', identitySyncError: '昵称核验未完成，请更新授权后同步' }; state.sales.shops.push(shop);
  const update = data => Engine.dispatch(state, 'shop.connection.update', { id: shop.id, ...data });
  update({ authorizationVerified: true, authenticatedUserId: '121', imConnected: true });
  assert.equal(shop.authStatus, 'authorized'); assert.equal(shop.identitySyncError, '');
  Engine.dispatch(state, 'shop.sync', { id: shop.id, remoteProfile: { identityVerified: false } });
  update({ imConnected: false }); assert.equal(shop.authStatus, 'authorized'); assert.equal(shop.platformNickname, '本店');
  update({ authExpired: true }); assert.equal(shop.authStatus, 'expired'); assert.equal(shop.online, false);
  update({ authorizationVerified: true, authenticatedUserId: '999' }); assert.equal(shop.authStatus, 'mismatch');
  update({ authorizationVerified: true, authenticatedUserId: '121' }); assert.equal(shop.authStatus, 'authorized');
});

test('a pushed order card refreshes the authoritative room order without catalog sync and merges it once', async () => {
  const n = sockets(); const calls = [];
  const context = { module: { exports: {} }, URLSearchParams, WebSocket: n.Socket, setTimeout, clearTimeout, atob, btoa, TextEncoder, TextDecoder,
    fetch: async (url, options) => {
      const api = new URL(url).pathname.split('/')[2]; calls.push(api);
      let data = {};
      if (api === 'mtop.taobao.idlemessage.pc.login.token') data = { accessToken: 'token' };
      if (api === 'mtop.idle.trade.pc.message.headinfo') data = { commonData: { utArgs: { orderId: 'order-new', orderStatus: '2', sellerUserId: '121', peerUserId: '32' }, itemPreInfo: { title: '成交商品' } }, middle: { data: { price: '12.50' } } };
      return { ok: true, status: 200, text: async () => JSON.stringify({ ret: ['SUCCESS'], data }) };
    } };
  loadPlatform(fs.readFileSync(require.resolve('../src/core/platform-connector'), 'utf8'), context);
  const p = context.module.exports, shop = { id: 's', platform: 'xianyu', sellerId: '121', cookies: 'unb=121;cookie2=test;_m_h5_tk=test_123' };
  await p.fetchShopMessages(shop); await flush(); n.instances[0].frame(push('order-notice', { style: 2, type: 14 })); await flush();
  const remote = await p.fetchShopOrders(shop);
  assert.equal(remote.remoteOrders.length, 1); assert.equal(remote.remoteOrders[0].status, 'pending_ship');
  assert.equal(remote.remoteOrders[0].itemTitle, '成交商品'); assert.equal(remote.remoteOrders[0].amount, 12.5);
  assert.ok(calls.every(api => /login.token|headinfo|user.query/.test(api)), 'a new order must not wait for shop or product APIs');
  const state = Engine.createInitialState(); state.sales.shops.push(shop);
  Engine.dispatch(state, 'shop.sync', { id: shop.id, ...remote }); Engine.dispatch(state, 'shop.sync', { id: shop.id, ...remote });
  assert.equal(state.sales.orders.length, 1); assert.equal((await p.fetchShopOrders(shop)).remoteOrders.length, 0); p.closeImConnections();
});


test('64-bit message and room IDs keep their exact digits through MessagePack decoding', async () => {
  const n = sockets(); const c = client(n); await c.ensureConnected();
  const id = 9223372036854775806n;
  const data = { 1: { 1: { 1: '32@goofish' }, 2: '789@goofish', 3: id, 4: 1, 5: BigInt(Date.now()),
    6: { 1: 1, 2: { 1: '你好' } } }, 4: 1 };
  n.instances[0].frame({ lwp: '/s/sync', headers: { mid: 'long-id' }, body: { syncPushPackage: { data: [
    { objectType: 40000, data: Buffer.from(encode(data, { useBigInt64: true })).toString('base64') }
  ] } } });
  await flush(); assert.equal(c.snapshot().incomingMessages[0].id, String(id)); c.close();
});

test('a too-long sync notification confirms the exact server cursor and wakes consumers for new live messages', async () => {
  const n = sockets(); const events = []; const serverState = { topic: 'sync', highPts: 321, timestamp: 100 };
  class SyncSocket extends n.Socket {
    send(raw) {
      super.send(raw); const f = JSON.parse(raw);
      if (f.lwp === '/r/SyncStatus/getState' || f.lwp === '/r/SyncStatus/ackDiff') queueMicrotask(() => this.frame({
        code: 200, headers: { mid: f.headers.mid }, body: f.lwp.endsWith('getState') ? serverState : {}
      }));
    }
  }
  const c = client({ ...n, Socket: SyncSocket }, { onUpdate: event => events.push(event) });
  await c.ensureConnected();
  n.instances[0].frame({ lwp: '/s/sync', headers: { mid: 'too-long' }, body: { syncExtraType: { type: 2 } } });
  await flush();
  assert.deepEqual(n.frames.find(f => f.lwp === '/r/SyncStatus/getState').body, [{ topic: 'sync' }]);
  assert.deepEqual(n.frames.find(f => f.lwp === '/r/SyncStatus/ackDiff').body, [serverState]);
  assert.equal(c.snapshot().diagnostics.syncRecoveries, 1);
  n.instances[0].frame(push('instant')); await flush();
  assert.ok(events.length > 0, 'new messages must wake the reply processor without another polling call');
  assert.equal(c.snapshot().incomingMessages[0].transport, 'push');
  assert.equal(c.snapshot().diagnostics.pushReceived, 1);
  const count = events.length; n.instances[0].frame(push('instant')); await flush();
  assert.equal(events.length, count, 'duplicate pushes do not cause reply-processing loops'); c.close();
});
