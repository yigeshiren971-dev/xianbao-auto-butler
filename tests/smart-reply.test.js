'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const loadPlatform = require('./load-platform.cjs');
const Engine = require('../src/core/engine');
const { createRunner } = require('../src/core/automation');
const { replyResumeSince } = require('../src/core/automation');
const source = fs.readFileSync(require.resolve('../src/core/platform-connector'), 'utf8');
const time = Date.UTC(2026, 10, 11, 4);

function setup() {
  const state = Engine.createInitialState();
  const shop = { id: 'shop', platform: 'xianyu', sellerId: '121', cookies: 'unb=121;cookie2=test;_m_h5_tk=test_123' };
  const product = { id: 'product', shopId: shop.id, platform: 'xianyu', xianyuItemId: '321' };
  state.sales.shops.push(shop); state.sales.products.push(product);
  const template = Engine.dispatch(state, 'kami.template.create', { type: 'reply', name: '回复模板', content: '你好，请查看商品介绍。😀' }).template;
  Engine.dispatch(state, 'product.reply.save', { id: product.id, bargainTemplateId: template.id, matchType: 'any', keywords: '' });
  return { state, shop, product, template };
}
const message = (id, createdAt = time) => ({ id, createdAt, sessionId: 'room', buyerUserId: '32', sellerUserId: '121', xianyuItemId: '321', text: '你好😀' });
const remote = (...incomingMessages) => ({ imConnected: true, incomingMessages });

test('a brief restart resumes unprocessed recent messages without replaying old history', async () => {
  const { state, shop } = setup(); const sent = [];
  const since = replyResumeSince(new Date(time - 60000).toISOString(), time);
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => time,
    Platform: { sendBuyerMessage: async (_s, m) => { sent.push(m.id); return { ok: true }; } } });
  await runner.replies(shop, remote(message('recent', time - 30000), message('old', time - 3600000)), since);
  assert.deepEqual(sent, ['recent']);
  assert.equal(replyResumeSince(new Date(time - 3600000).toISOString(), time), time);
  assert.equal(replyResumeSince(undefined, time), time);
});
function conversation(sender = '32', type = 1) {
  return { type: 1, singleChatUserConversation: {
    singleChatConversation: { cid: 'room@goofish', extension: { extUserId: '32', itemSellerId: '121', itemId: '321' } },
    lastMessage: { readStatus: 0, message: { sender: sender + '@goofish', messageId: 'msg', createAt: time,
      content: { contentType: 101, custom: { type, data: Buffer.from(JSON.stringify({ contentType: type, text: { text: '你好😀' } })).toString('base64') } } } }
  } };
}

test('browser decoding accepts actual custom-text frames and ignores seller messages and system cards', () => {
  const context = { module: { exports: {} }, atob, TextDecoder, Uint8Array };
  loadPlatform(source, context);
  const read = context.module.exports.readXianyuIncomingMessages;
  const result = read([conversation(), conversation('121'), conversation('32', 14)], '121');
  assert.equal(result.length, 1); assert.equal(result[0].text, '你好😀');
  assert.equal(result[0].xianyuItemId, '321'); assert.equal(result[0].sellerUserId, '121');
});

test('a new buyer message during cooldown is deferred and sent without needing another message', async () => {
  const { state, shop } = setup(); let now = time; const sent = [];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async (_s, m) => { sent.push(m.id); return { ok: true }; } } });
  await runner.replies(shop, remote(message('first')), time - 100);
  now += 1000;
  await runner.replies(shop, remote(message('second', now)), time - 100);
  assert.deepEqual(sent, ['first']); assert.equal(state.common.automation.replySeen['shop:room:second'], undefined);
  assert.equal(state.common.automation.replyStatus.shop.status, 'scheduled');
  now += 29000;
  await runner.replies(shop, remote(), time - 100);
  await runner.replies(shop, remote(message('second', time + 1000)), time - 100);
  assert.deepEqual(sent, ['first', 'second']);
});

test('a definite failure retries safely; uncertain submission is never sent a second time', async () => {
  const { state, shop } = setup(); let now = time; let calls = 0;
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async () => (++calls === 1 ? { ok: false, retryable: true, reason: '连接尚未建立' } : { ok: true }) } });
  await runner.replies(shop, remote(message('retry')), time - 100);
  assert.equal(state.common.automation.replySeen['shop:room:retry'], undefined);
  assert.equal(state.common.automation.replyCooldown['shop:room'], undefined);
  assert.equal(state.common.automation.replyStatus.shop.status, 'retrying');
  now += 15000; await runner.replies(shop, remote(), time - 100);
  assert.equal(calls, 2); assert.equal(state.common.automation.replyStatus.shop.status, 'sent');
  const other = setup(); let ambiguousCalls = 0;
  const ambiguous = createRunner({ Engine, readState: () => other.state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async () => { ambiguousCalls++; return { ok: false, uncertain: true, retryable: true, reason: '已提交，未收到确认' }; } } });
  await ambiguous.replies(other.shop, remote(message('uncertain', now)), time - 100);
  now += 30000; await ambiguous.replies(other.shop, remote(message('uncertain', time + 15000)), time - 100);
  assert.equal(ambiguousCalls, 1); assert.match(other.state.common.automation.replyStatus.shop.lastError, /未收到确认/);
});

test('concurrent checks cannot duplicate replies, and disabling a template cancels a queued reply', async () => {
  const { state, shop, template } = setup(); let now = time; const sent = [];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async (_s, m) => { await Promise.resolve(); sent.push(m.id); return { ok: true }; } } });
  await Promise.all([runner.replies(shop, remote(message('one')), time - 100), runner.replies(shop, remote(message('one')), time - 100)]);
  assert.deepEqual(sent, ['one']);
  now += 1000; await runner.replies(shop, remote(message('two', now)), time - 100);
  Engine.dispatch(state, 'kami.template.toggle', { id: template.id });
  now += 30000; await runner.replies(shop, remote(), time - 100);
  assert.deepEqual(sent, ['one']);
});

test('a message without a match can use a corrected configuration rather than being marked replied', async () => {
  const { state, shop, product, template } = setup(); const sent = [];
  Engine.dispatch(state, 'product.reply.save', { id: product.id, bargainTemplateId: template.id, matchType: 'contains', keywords: '小刀' });
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => time,
    Platform: { sendBuyerMessage: async (_s, m) => { sent.push(m.id); return { ok: true }; } } });
  await runner.replies(shop, remote(message('changed')), time - 100);
  assert.equal(state.common.automation.replySeen['shop:room:changed'], undefined);
  Engine.dispatch(state, 'product.reply.save', { id: product.id, bargainTemplateId: template.id, matchType: 'any', keywords: '' });
  await runner.replies(shop, remote(message('changed')), time - 100);
  assert.deepEqual(sent, ['changed']);
});

test('platform content rejection stops the same template until its content is corrected', async () => {
  const { state, shop, template } = setup(); let now = time, calls = 0;
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async () => (++calls === 1
      ? { ok: false, blocked: true, retryable: false, reason: '平台提示内容存在不当信息' } : { ok: true }) } });
  await runner.replies(shop, remote(message('blocked')), time - 100);
  now += 30000; await runner.replies(shop, remote(message('new-question', now)), time - 100);
  assert.equal(calls, 1); assert.equal(state.common.automation.replyStatus.shop.status, 'blocked');
  Engine.dispatch(state, 'kami.template.update', { id: template.id, content: '您好，关于这件商品的问题请直接留言。' });
  await runner.replies(shop, remote(message('corrected', now)), time - 100);
  assert.equal(calls, 2); assert.equal(state.common.automation.replyStatus.shop.status, 'sent');
});

test('the fast receive-to-send path confirms the platform acknowledgement and serializes sockets for one account', async () => {
  const { state, shop, template } = setup(); let active = 0, maxActive = 0, acknowledgement = 'ok'; const frames = [], apiCalls = [];
  class Socket {
    constructor() { this.handlers = {}; active++; maxActive = Math.max(maxActive, active); queueMicrotask(() => this.emit('open')); }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    emit(type, event) { for (const fn of this.handlers[type] || []) fn(event); }
    close() { if (!this.closed) { this.closed = true; active--; } queueMicrotask(() => this.emit('close')); }
    send(raw) {
      const m = JSON.parse(raw); frames.push(m);
      const reply = body => queueMicrotask(() => this.emit('message', { data: JSON.stringify({ code: 200, headers: { mid: m.headers.mid, 'reg-uid': '121@goofish' }, body }) }));
      if (m.lwp === '/reg') reply({});
      if (m.lwp === '/r/Conversation/listNewestPagination') reply({ userConvs: [conversation()], hasMore: false });
      if (m.lwp === '/r/MessageSend/sendByReceiverScope') {
        if (['rejected', 'blocked', 'throttled'].includes(acknowledgement)) queueMicrotask(() => this.emit('message', { data: JSON.stringify({
          code: acknowledgement === 'blocked' ? 400 : acknowledgement === 'throttled' ? 429 : 500, headers: { mid: m.headers.mid },
          body: { reason: acknowledgement === 'blocked' ? '您的内容存在不当信息，请调整后发送' : '测试拒绝原因', code: 'TEST_REJECTED' }
        }) }));
        else reply(acknowledgement === 'ok' ? { messageId: 'accepted-test-message' } : {});
      }
    }
  }
  const context = { module: { exports: {} }, URLSearchParams, WebSocket: Socket, setTimeout, clearTimeout, atob, btoa, TextEncoder, TextDecoder,
    fetch: async url => { apiCalls.push(new URL(url).pathname.split('/')[2]); return { ok: true, status: 200,
      text: async () => JSON.stringify({ ret: ['SUCCESS'], data: { accessToken: 'test-token' } }) }; } };
  loadPlatform(source, context);
  const platform = context.module.exports;
  await platform.fetchShopMessages(shop); await new Promise(setImmediate);
  const first = await platform.fetchShopMessages(shop);
  assert.equal(first.imConnected, true); assert.equal(first.incomingMessages.length, 1);
  const runner = createRunner({ Engine, Platform: platform, readState: () => state, persist() {}, clock: () => time });
  await Promise.all([runner.replies(shop, first, time - 100), platform.fetchShopMessages(shop)]);
  assert.equal(maxActive, 1, 'receiving and sending must not register competing sockets');
  const sends = frames.filter(f => f.lwp === '/r/MessageSend/sendByReceiverScope');
  assert.equal(sends.length, 1);
  const payload = JSON.parse(Buffer.from(sends[0].body[0].content.custom.data, 'base64').toString('utf8'));
  assert.equal(payload.text.text, template.content);
  assert.deepEqual(sends[0].body[1].actualReceivers, ['32@goofish', '121@goofish']);
  assert.equal(state.common.automation.replyStatus.shop.status, 'sent');
  assert.ok(apiCalls.every(api => api === 'mtop.taobao.idlemessage.pc.login.token'), 'reply checks must not wait on product or order HTTP synchronization');
  acknowledgement = 'rejected';
  const rejected = await platform.sendBuyerMessage(shop, message('rejected'), template.content);
  assert.equal(rejected.ok, false); assert.equal(rejected.retryable, false);
  assert.equal(rejected.uncertain, true, 'a server error after submission cannot prove that the chat message was not accepted');
  assert.match(rejected.reason, /500.*测试拒绝原因/);
  acknowledgement = 'throttled';
  const throttled = await platform.sendBuyerMessage(shop, message('throttled'), template.content);
  assert.equal(throttled.retryable, true); assert.equal(throttled.uncertain, false);
  acknowledgement = 'blocked';
  const blocked = await platform.sendBuyerMessage(shop, message('blocked'), template.content);
  assert.equal(blocked.ok, false); assert.equal(blocked.blocked, true); assert.equal(blocked.retryable, false);
  acknowledgement = 'missing';
  const missing = await platform.sendBuyerMessage(shop, message('missing'), template.content);
  assert.equal(missing.ok, false); assert.equal(missing.uncertain, true);
  platform.closeImConnections();
  assert.equal(missing.retryable, false, 'an envelope success without a message ID must not be reported as delivered');
});

test('history throttling backs off while the authenticated live channel stays connected', async () => {
  const { shop } = setup(); let now = time, limited = true, reads = 0;
  class TestDate extends Date { static now() { return now; } }
  class Socket {
    constructor() { this.handlers = {}; queueMicrotask(() => this.emit('open')); }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    emit(type, event) { for (const fn of this.handlers[type] || []) fn(event); }
    close() { queueMicrotask(() => this.emit('close')); }
    send(raw) {
      const m = JSON.parse(raw);
      const reply = (code, body) => queueMicrotask(() => this.emit('message', { data: JSON.stringify({ code,
        headers: { mid: m.headers.mid, 'reg-uid': '121@goofish' }, body }) }));
      if (m.lwp === '/reg') reply(200, {});
      if (m.lwp === '/r/Conversation/listNewestPagination') {
        reads++; reply(limited ? 400 : 200, limited ? { code: '400600001', reason: 'The request has been flow controled' }
          : { userConvs: [conversation()], hasMore: false });
      }
    }
  }
  const context = { module: { exports: {} }, Date: TestDate, URLSearchParams, WebSocket: Socket, setTimeout, clearTimeout, atob, TextDecoder,
    fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ret: ['SUCCESS'], data: { accessToken: 'test-token' } }) }) };
  loadPlatform(source, context); const p = context.module.exports;
  await p.fetchShopMessages(shop); await new Promise(setImmediate);
  const first = await p.fetchShopMessages(shop);
  assert.equal(first.imConnected, true); assert.equal(first.historyLimited, true); assert.equal(first.reason, '');
  assert.equal(first.authenticatedUserId, shop.sellerId, 'read throttling does not erase a verified registration owner');
  now += 30000; await p.fetchShopMessages(shop); assert.equal(reads, 1, 'no new network read during backoff');
  now += 31000; limited = false;
  const next = await p.fetchShopMessages(shop); assert.equal(next.imConnected, true); assert.equal(reads, 2);
  await p.fetchXianyuImOrdersAndSessions(shop.cookies, shop.sellerId);
  assert.equal(reads, 2, 'order sync reuses the same conversation result');
  p.closeImConnections();
});

test('the default interval is three seconds and latency records separate receiving from processing', async () => {
  const { state, shop } = setup(); delete state.common.automation.autoReplyCooldownSec;
  let now = time; const sent = [];
  const runner = createRunner({ Engine, readState: () => state, persist() {}, clock: () => now,
    Platform: { sendBuyerMessage: async (_s, m) => { sent.push(m.id); return { ok: true, results: [{ body: { messageId: 'platform-' + m.id } }] }; } } });
  await runner.replies(shop, remote({ ...message('first'), receivedAt: time, transport: 'push' }), time - 100);
  now += 1000;
  await runner.replies(shop, remote({ ...message('second', now - 100), receivedAt: now, transport: 'push' }), time - 100);
  assert.deepEqual(sent, ['first']);
  assert.equal(state.common.automation.replyStatus.shop.retryAt, time + 3000);
  now += 2000; await runner.replies(shop, remote(), time - 100);
  assert.deepEqual(sent, ['first', 'second']);
  const status = state.common.automation.replyStatus.shop;
  assert.equal(status.lastReceiveDelayMs, 100); assert.equal(status.lastProcessingDelayMs, 2000);
  assert.equal(status.lastReplyLatencyMs, 2100); assert.equal(status.lastMessageTransport, 'push');
  assert.deepEqual(status.lastPlatformMessageIds, ['platform-second']);
});
