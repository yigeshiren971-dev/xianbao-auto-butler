'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const loadPlatform = require('./load-platform.cjs');
const Engine = require('../src/core/engine');
const source = fs.readFileSync(require.resolve('../src/core/platform-connector'), 'utf8');
const A = '111111111', B = '222222222';

function connector({ navUid = '', head = false, tokenBlocked = false } = {}) {
  const calls = [], frames = [];
  class Socket {
    constructor() { this.handlers = {}; queueMicrotask(() => this.emit('open')); }
    addEventListener(event, fn) { (this.handlers[event] ||= []).push(fn); }
    emit(event, data) { for (const fn of this.handlers[event] || []) fn(data); }
    send(raw) {
      const msg = JSON.parse(raw); frames.push(msg.lwp);
      const owner = msg.headers.token === 'session-a' ? A : B;
      if (msg.lwp === '/reg') queueMicrotask(() => this.emit('message', { data: JSON.stringify({
        code: 200, headers: { mid: msg.headers.mid, 'reg-uid': owner + '@goofish' }
      }) }));
      if (msg.lwp === '/r/Conversation/listNewestPagination') queueMicrotask(() => this.emit('message', { data: JSON.stringify({
        code: 200, headers: { mid: msg.headers.mid }, body: { userConvs: [], hasMore: false }
      }) }));
    }
    close() { queueMicrotask(() => this.emit('close')); }
  }
  const context = { module: { exports: {} }, URLSearchParams, WebSocket: Socket, setTimeout, clearTimeout,
    fetch: async (url, opts) => {
      const api = new URL(url).pathname.split('/')[2];
      const params = JSON.parse(new URLSearchParams(opts.body).get('data') || '{}');
      const owner = /cookie2=session-a(?:;|$)/.test(opts.headers.Cookie || '') ? A : B;
      calls.push({ api, params, owner });
      const nick = owner === A ? '甲店昵称' : '乙店昵称';
      let body = { ret: ['FAIL_SYS_USER_VALIDATE'], data: {} };
      if (api === 'mtop.idle.web.user.page.head' && head) {
        const uid = params.self ? owner : params.userId;
        body = { ret: ['SUCCESS'], data: { module: { base: { kcUserId: uid, displayName: uid === A ? '甲店昵称' : '乙店昵称' } } } };
      }
      if (api === 'mtop.idle.web.user.page.nav') body = { ret: ['SUCCESS'], data: {
        module: { base: { displayName: nick, ...(navUid ? { userId: navUid } : {}) } }
      } };
      if (api === 'mtop.taobao.idlemessage.pc.login.token' && !tokenBlocked) body = { ret: ['SUCCESS'], data: { accessToken: owner === A ? 'session-a' : 'session-b' } };
      if (api === 'mtop.idle.web.xyh.item.list') body = { ret: ['SUCCESS'], data: { cardList: [], nextPage: false } };
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    } };
  loadPlatform(source, context);
  return { platform: context.module.exports, calls, frames };
}

const shop = (uid, session) => ({ platform: 'xianyu', sellerId: uid, accountNick: 'xy' + uid,
  cookies: `unb=${uid}; cookie2=session-${session}; tracknick=xy${uid}; _m_h5_tk=test_123` });

test('legacy duplicate names are revalidated without changing accounts, credentials or manual aliases', () => {
  const first = { ...shop(A, 'a'), nick: '错误共用昵称', platformNickname: '错误共用昵称', platformShopName: '旧店名' };
  const second = { ...shop(B, 'b'), nick: '错误共用昵称', platformNickname: '错误共用昵称', displayNameOverride: '我的店铺备注' };
  const cookies = first.cookies;
  Engine.migrateShopIdentity(first); Engine.migrateShopIdentity(second);
  assert.equal(Engine.getShopIdentity(first).name, '');
  assert.equal(Engine.getShopIdentity(first).account, 'xy' + A);
  assert.equal(Engine.getShopDisplayName(second), '我的店铺备注');
  assert.equal(first.cookies, cookies); assert.equal(first.sellerId, A); assert.equal(second.sellerId, B);
  const state = Engine.createInitialState(); first.id = 'a'; second.id = 'b'; state.sales.shops.push(first, second);
  for (const [target, name] of [[first, '甲店昵称'], [second, '乙店昵称']]) {
    assert.equal(Engine.dispatch(state, 'shop.sync', { id: target.id, remoteProfile: {
      sellerId: target.sellerId, identityUid: target.sellerId, identityVerified: true, platformNickname: name
    } }).ok, true);
  }
  assert.equal(Engine.getShopIdentity(first).nickname, '甲店昵称');
  assert.equal(Engine.getShopIdentity(second).nickname, '乙店昵称');
  const before = JSON.stringify(first);
  assert.equal(Engine.dispatch(state, 'shop.sync', { id: first.id, remoteProfile: {
    sellerId: A, identityUid: B, identityVerified: true, platformNickname: '乙店昵称'
  } }).ok, false);
  assert.equal(JSON.stringify(first), before);
  Engine.dispatch(state, 'shop.sync', { id: first.id, remoteProfile: { sellerId: A, identityVerified: false, platformNickname: '未核验昵称' } });
  Engine.migrateShopIdentity(first);
  assert.equal(Engine.getShopIdentity(first).nickname, '甲店昵称', 'temporary failures preserve a previously verified name');
});

test('uidless navigation names follow the authenticated account, not the local unb cookie', async () => {
  const { platform, calls } = connector();
  const first = await platform.fetchShopRemoteData(shop(A, 'b'));
  assert.equal(first.authenticatedUserId, B);
  assert.equal(first.remoteProfile.platformNickname, '');
  assert.equal(first.remoteProfile.identityVerified, false);
  assert.equal(first.remoteProfile.authorizationMismatch, true);
  assert.equal(first.imConnected, false);
  assert.equal(first.remoteOrders.length, 0); assert.equal(first.incomingMessages.length, 0);
  assert.equal(calls.some(c => c.api === 'mtop.idle.trade.refund.list'), false);
  const second = await platform.fetchShopRemoteData(shop(B, 'b'));
  assert.equal(second.remoteProfile.platformNickname, '乙店昵称');
  assert.equal(second.remoteProfile.identityUid, B);
  assert.equal(second.remoteProfile.identityVerified, true);
  assert.equal(second.remoteProfile.authorizationMismatch, false);
  const corrected = await platform.fetchShopRemoteData(shop(A, 'a'));
  assert.equal(corrected.remoteProfile.platformNickname, '甲店昵称');
  assert.equal(corrected.remoteProfile.identityUid, A);
  const state = Engine.createInitialState(); const local = { ...shop(A, 'b'), id: 'a', nick: '乙店昵称', platformNickname: '乙店昵称' };
  state.sales.shops.push(local);
  Engine.dispatch(state, 'shop.sync', { id: 'a', ...first });
  assert.equal(Engine.getShopIdentity(local).name, '');
  assert.equal(local.authStatus, 'mismatch');
  assert.match(local.identitySyncError, /重新扫码/);
  Engine.dispatch(state, 'shop.sync', { id: 'a' });
  assert.equal(local.authStatus, 'mismatch', 'a local-only sync cannot reset a rejected authorization');
  assert.equal(Engine.dispatch(state, 'shop.authorizeQr', first).ok, false);
  Engine.dispatch(state, 'shop.sync', { id: 'a', ...corrected });
  assert.equal(local.authStatus, 'authorized');
  assert.equal(Engine.getShopIdentity(local).nickname, '甲店昵称');
});

test('an unavailable login check leaves a uidless nickname pending rather than copying it to a different shop', async () => {
  const { platform } = connector({ tokenBlocked: true });
  const result = await platform.fetchShopRemoteData(shop(A, 'b'));
  assert.equal(result.remoteProfile.identityVerified, false);
  assert.equal(result.remoteProfile.platformNickname, '');
  assert.equal(result.remoteProfile.authorizationVerified, undefined);
  const state = Engine.createInitialState(); const local = { ...shop(A, 'b'), id: 'a', nick: '乙店昵称', platformNickname: '乙店昵称' };
  state.sales.shops.push(local);
  Engine.dispatch(state, 'shop.sync', { id: 'a', ...result });
  assert.equal(Engine.getShopIdentity(local).name, '');
  assert.equal(local.authStatus, 'unverified'); assert.equal(local.online, false);
  assert.match(local.identitySyncError, /暂未返回/);
});

test('an explicit foreign profile ID cannot be accepted as the authenticated seller nickname', async () => {
  const { platform } = connector({ navUid: B });
  const result = await platform.fetchShopRemoteData(shop(A, 'a'));
  assert.equal(result.remoteProfile.identityVerified, false);
  assert.equal(result.remoteProfile.platformNickname, '');
});

test('a profile looked up by seller ID remains distinct even when the login session belongs to another account', async () => {
  const { platform } = connector({ head: true });
  const result = await platform.fetchShopRemoteData(shop(A, 'b'));
  assert.equal(result.remoteProfile.platformNickname, '甲店昵称');
  assert.equal(result.remoteProfile.identityUid, A);
  assert.equal(result.remoteProfile.authorizationMismatch, true);
});

test('mixed authorization cannot send buyer messages or mutate a different shop', async () => {
  const { platform, calls, frames } = connector();
  const mixed = { ...shop(A, 'b'), authStatus: 'mismatch' };
  const product = { xianyuItemId: '100' }, order = { orderNo: '200', buyerUserId: '333', sessionId: '300' };
  const results = await Promise.all([
    platform.sendBuyerMessage(mixed, order, '测试'), platform.deliverRemoteOrder(mixed, order, '测试'),
    platform.polishRemoteProduct(mixed, product), platform.updateRemoteProduct(mixed, product),
    platform.agreeRemoteRefund(mixed, { refundNo: '400' })
  ]);
  assert.ok(results.every(r => r.ok === false)); assert.equal(calls.length, 0);
  const unmarked = await platform.sendBuyerMessage(shop(A, 'b'), order, '测试');
  assert.equal(unmarked.ok, false);
  assert.equal(frames.includes('/r/MessageSend/sendByReceiverScope'), false, 'the transport checks the registered chat owner before sending');
});
