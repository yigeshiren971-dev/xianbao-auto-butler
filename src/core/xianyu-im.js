(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('@msgpack/msgpack'));
  else root.XianBaoIm = factory(root.MessagePack);
})(typeof self !== 'undefined' ? self : this, function (MessagePack) {
  'use strict';
  const uid = v => String(v || '').replace(/@goofish$/i, '');
  const field = (v, name, n) => v?.[name] ?? v?.[n];
  const mid = () => `${Math.floor(Math.random() * 9000000 + 1000000)} 0`;
  const bytes = value => {
    if (value instanceof Uint8Array) return value;
    if (Array.isArray(value)) return Uint8Array.from(value);
    return typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(value, 'base64')) : Uint8Array.from(atob(value), c => c.charCodeAt(0));
  };
  function customData(value) {
    try {
      if (value && typeof value === 'object' && !(value instanceof Uint8Array)) return value;
      if (typeof value === 'string' && /^[\s]*[\[{]/.test(value)) return JSON.parse(value);
      return JSON.parse(new TextDecoder().decode(bytes(value)));
    } catch (_) { return null; }
  }
  function normalizeMessage(value) {
    const m = field(value, 'message', 1) || value;
    const sender = field(m, 'sender', 1);
    const content = field(m, 'content', 6) || {};
    const custom = field(content, 'custom', 3);
    const text = field(content, 'text', 2);
    return {
      msgStatus: field(value, 'msgStatus', 4),
      message: {
        sender: { uid: typeof sender === 'string' ? sender : field(sender, 'uid', 1) },
        cid: String(field(m, 'cid', 2) || ''), messageId: String(field(m, 'messageId', 3) || ''), displayStyle: field(m, 'displayStyle', 4),
        createAt: Number(field(m, 'createAt', 5) || 0), extension: field(m, 'extension', 10) || {},
        content: { contentType: field(content, 'contentType', 1),
          text: typeof text === 'string' ? { text } : { text: field(text, 'content', 1) ?? text?.text },
          custom: custom && { type: field(custom, 'type', 4), data: field(custom, 'data', 5) } }
      }
    };
  }
  function normalizeConversation(value) {
    const s = field(value, 'singleChatUserConversation', 2);
    if (!s) return null;
    const sc = field(s, 'singleChatConversation', 1) || s;
    const last = field(s, 'lastMessage', 8);
    return { type: 1, singleChatUserConversation: {
      singleChatConversation: { cid: String(field(sc, 'cid', 1) || ''), createAt: Number(field(sc, 'createAt', 4) || 0), extension: field(sc, 'extension', 6) || {} },
      joinTime: field(s, 'joinTime', 6), modifyTime: field(s, 'modifyTime', 7),
      user_extension: field(s, 'user_extension', 9) || {}, lastMessage: last && normalizeMessage(last)
    } };
  }
  function buyerText(conversation, owner) {
    const s = conversation?.singleChatUserConversation, sc = s?.singleChatConversation, last = s?.lastMessage, m = last?.message;
    const ext = sc?.extension || {}, buyer = uid(ext.extUserId), seller = uid(ext.itemSellerId);
    const sender = uid(m?.sender?.uid || m?.sender?.userId || m?.senderId || (typeof m?.sender === 'string' ? m.sender : ''));
    if (!owner || seller !== owner || !buyer || sender !== buyer || sender === owner || !ext.itemId || !m?.messageId ||
        [0, 2, 3].includes(Number(last?.msgStatus)) || Number(m.displayStyle) === 2) return null;
    let content = m.content || {};
    if (Number(content.contentType) === 101 && Number(content.custom?.type) === 1) content = customData(content.custom.data) || {};
    if (Number(content.contentType) !== 1) return null;
    const text = typeof content.text === 'string' ? content.text : content.text?.text;
    const stamp = Number(m.createAt);
    if (!stamp || typeof text !== 'string' || !text.trim()) return null;
    return { id: String(m.messageId), sessionId: uid(sc.cid), buyerUserId: buyer, sellerUserId: owner,
      xianyuItemId: String(ext.itemId), createdAt: stamp < 1e12 ? stamp * 1000 : stamp, text };
  }
  function createClient(options) {
    let socket, connecting, connected = false, owner = '', cookies = '', reason = '', authExpired = false;
    let reconnectAt = 0, failures = 0, historyAt = 0, historyRetryAt = 0, historyLimits = 0, historyBusy;
    let lastHeartbeat = 0, eventVersion = 0, regTimer, pulseTimer, disposed = false, notifyPending = false;
    let syncRecovery, syncRetryAt = 0, syncRecoveries = 0, syncError = '', pushReceived = 0, lastPushAt = 0, decodeErrors = 0;
    const pending = new Map(), conversations = new Map(), incoming = new Map(), changed = new Map(), contextBusy = new Map();
    const now = options.now || Date.now;
    const remember = (map, key, value, cap = 500) => { map.delete(key); map.set(key, value); while (map.size > cap) map.delete(map.keys().next().value); };
    function notify() {
      if (notifyPending || disposed) return;
      notifyPending = true;
      Promise.resolve().then(() => {
        notifyPending = false;
        if (!disposed) { try { options.onUpdate?.({ sellerId: options.sellerId, eventVersion }); } catch (_) {} }
      });
    }
    async function recoverSync() {
      if (syncRecovery || now() < syncRetryAt) return syncRecovery;
      syncRetryAt = now() + 30000;
      syncRecovery = (async () => {
        try {
          const state = await rpc('/r/SyncStatus/getState', [{ topic: 'sync' }]);
          if (Number(state.code) !== 200 || !state.body) throw new Error('同步状态暂不可用');
          const ack = await rpc('/r/SyncStatus/ackDiff', [state.body]);
          if (Number(ack.code) !== 200) throw new Error('同步状态确认失败');
          syncRecoveries++; syncError = '';
        } catch (error) { syncError = error.message; }
      })();
      try { return await syncRecovery; } finally { syncRecovery = null; }
    }
    function send(frame) { socket.send(JSON.stringify(frame)); }
    function rememberConversation(raw, dirty = false) {
      const c = normalizeConversation(raw); const sc = c?.singleChatUserConversation?.singleChatConversation;
      if (!sc?.cid || uid(sc.extension?.itemSellerId) !== owner) return null;
      const key = uid(sc.cid), previous = conversations.get(key);
      const signature = v => JSON.stringify([v?.singleChatUserConversation?.lastMessage?.message?.messageId,
        v?.singleChatUserConversation?.user_extension, v?.singleChatUserConversation?.singleChatConversation?.extension]);
      const updated = !previous || signature(previous) !== signature(c);
      remember(conversations, key, c);
      if (dirty && (dirty === 'push' || updated)) { eventVersion++; remember(changed, key, { version: eventVersion, source: dirty, conversation: c }); }
      const message = buyerText(c, owner);
      const fresh = message && !incoming.has(message.id);
      if (fresh) remember(incoming, message.id, { ...message, receivedAt: now(), transport: dirty === 'push' ? 'push' : 'history' }, 500);
      if (fresh || (dirty === 'push' && updated)) notify();
      return c;
    }
    function rpc(lwp, body, timeout = 7500) {
      if (!connected) return Promise.reject(Object.assign(new Error('消息连接未就绪'), { submitted: false }));
      return new Promise((resolve, reject) => {
        const id = mid(); const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error('平台响应超时'), { submitted: true })); }, timeout);
        timer.unref?.(); pending.set(id, { resolve, reject, timer });
        try { send({ lwp, headers: { mid: id }, body }); }
        catch (_) { clearTimeout(timer); pending.delete(id); reject(Object.assign(new Error('连接中断'), { submitted: false })); }
      });
    }
    async function resolveContext(cid) {
      const key = uid(cid);
      if (conversations.has(key)) return conversations.get(key);
      if (contextBusy.has(key)) return contextBusy.get(key);
      const task = (async () => {
        try {
          const res = await rpc('/r/Conversation/getByCids', [[String(cid).includes('@') ? cid : `${cid}@goofish`]]);
          const body = res.body;
          const list = Array.isArray(body) ? body : body?.userConvs || body?.conversations || body?.userConversations || [];
          if (Number(res.code) === 200) for (const c of list) rememberConversation(c);
        } catch (_) {}
        return conversations.get(key);
      })();
      contextBusy.set(key, task); try { return await task; } finally { contextBusy.delete(key); }
    }
    async function receiveMessage(raw) {
      const last = normalizeMessage(raw), m = last.message;
      if (!m.cid || !m.messageId) return;
      const existing = await resolveContext(m.cid);
      if (!existing) return;
      const sc = existing.singleChatUserConversation.singleChatConversation;
      // Message extensions cannot override the verified room owner or item association.
      const c = { type: 1, singleChatUserConversation: { ...existing.singleChatUserConversation,
        singleChatConversation: { ...sc, extension: { ...sc.extension } }, lastMessage: last } };
      rememberConversation(c, 'push');
    }
    function receive(frame) {
      if (frame.lwp?.startsWith('/s/') || frame.lwp?.startsWith('/push/')) {
        try { send({ code: 200, headers: { mid: frame.headers?.mid, ...(frame.headers?.sid ? { sid: frame.headers.sid } : {}) }, body: {} }); } catch (_) {}
        if (frame.lwp === '/push/kickout') { reason = '聊天连接被其他客户端替换，正在重连'; socket?.close(); return; }
        if (!['/s/sync', '/s/sync_failover', '/s/para'].includes(frame.lwp)) return;
        lastPushAt = now();
        if ([1, 2].includes(Number(frame.body?.syncExtraType?.type))) recoverSync().catch(() => {});
        const rows = frame.body?.syncPushPackage?.data || [];
        for (const row of rows.slice(0, 500)) {
          if (Number(row.objectType) !== 40000) continue;
          pushReceived++;
          try {
            const data = typeof row.data === 'object' && !(row.data instanceof Uint8Array) ? row.data : MessagePack.decode(bytes(row.data), { useBigInt64: true });
            receiveMessage(data).catch(() => {});
          } catch (_) { decodeErrors++; reason = '收到暂不支持的消息格式，连接保持在线'; }
        }
        return;
      }
      const p = pending.get(frame.headers?.mid);
      if (p) { pending.delete(frame.headers.mid); clearTimeout(p.timer); p.resolve(frame); }
    }
    function tick() {
      if (!connected || now() - lastHeartbeat < 15000) return;
      lastHeartbeat = now();
      rpc('/!', undefined, 10000).catch(() => { try { socket?.close(); } catch (_) {} });
    }
    async function ensureConnected() {
      if (disposed) return snapshot();
      tick();
      if (connected) return snapshot();
      if (connecting) return connecting;
      if (now() < reconnectAt) return snapshot();
      connecting = (async () => {
        try {
          const token = await options.getToken();
          if (disposed) return snapshot();
          cookies = token.cookies || cookies;
          if (!token.ok || !token.accessToken) {
            authExpired = Boolean(token.authExpired); reason = authExpired ? '登录已失效，请重新扫码授权' : '获取聊天凭证失败，正在重试';
            failures++; reconnectAt = now() + Math.min(60000, 5000 * 2 ** Math.min(failures, 4)); return snapshot();
          }
          authExpired = false;
          await new Promise(resolve => {
            let finished = false, ended = false;
            const finish = () => { if (finished) return; finished = true; clearTimeout(regTimer); resolve(); };
            const ws = socket = new options.WebSocket('wss://wss-goofish.dingtalk.com:443'), regMid = mid();
            regTimer = setTimeout(() => { reason = '聊天连接超时，正在重连'; ws.close(); finish(); }, 8000); regTimer.unref?.();
            ws.addEventListener('open', () => { try { send({ lwp: '/reg', headers: {
              'cache-header': 'app-key token ua wv', 'app-key': options.appKey, token: token.accessToken,
              ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              dt: 'j', wv: 'im:3,au:3,sy:6', sync: '0,0;0;0;', did: options.deviceId, mid: regMid
            } }); } catch (_) { ws.close(); finish(); } });
            ws.addEventListener('message', event => {
              if (socket !== ws) return;
              try {
                const frame = JSON.parse(String(event.data));
                if (frame.headers?.mid === regMid) {
                  owner = uid(frame.headers?.['reg-uid']);
                  connected = Number(frame.code) === 200 && owner === uid(options.sellerId);
                  reason = owner && owner !== uid(options.sellerId) ? '聊天账号与店铺不一致，请重新扫码' : connected ? '' : '聊天注册失败，正在重试';
                  if (connected) {
                    failures = 0; reconnectAt = 0; lastHeartbeat = now();
                    clearInterval(pulseTimer); pulseTimer = setInterval(tick, 5000); pulseTimer.unref?.();
                  } else ws.close();
                  finish();
                } else receive(frame);
              } catch (_) {}
            });
            const disconnected = () => {
              if (socket !== ws || ended) return;
              ended = true; connected = false; clearInterval(pulseTimer);
              for (const p of pending.values()) { clearTimeout(p.timer); p.reject(Object.assign(new Error('连接中断'), { submitted: true })); } pending.clear();
              failures++; reconnectAt = now() + Math.min(60000, 2000 * 2 ** Math.min(failures, 4));
              if (!reason) reason = '消息连接已断开，正在自动重连'; finish();
            };
            ws.addEventListener('close', disconnected); ws.addEventListener('error', () => { try { ws.close(); } catch (_) {} disconnected(); });
          });
        } catch (_) { connected = false; reason = '聊天连接失败，正在重试'; reconnectAt = now() + 10000; }
        return snapshot();
      })();
      try { return await connecting; } finally { connecting = null; }
    }
    function snapshot() {
      return { connected, ownerId: owner, cookies, authExpired, reason, incomingMessages: [...incoming.values()],
        conversations: [...conversations.values()], changed: [...changed.values()], eventVersion,
        historyLimited: historyLimits > 0, historyRetryAt, historyAt,
        diagnostics: { pushReceived, lastPushAt, decodeErrors, syncRecoveries, syncError } };
    }
    async function refreshHistory() {
      if (!connected || now() < historyRetryAt || now() - historyAt < 60000) return snapshot();
      if (historyBusy) return historyBusy;
      historyBusy = (async () => {
        try {
          const res = await rpc('/r/Conversation/listNewestPagination', [Number.MAX_SAFE_INTEGER, 50]);
          if (Number(res.code) === 200 && Array.isArray(res.body?.userConvs)) {
            for (const c of res.body.userConvs) rememberConversation(c, 'history');
            historyAt = now(); historyRetryAt = now() + 60000; historyLimits = 0;
          } else {
            const limited = String(res.body?.code) === '400600001' || /flow.?control|throttl/i.test(String(res.body?.reason));
            historyLimits = limited ? historyLimits + 1 : 0;
            historyRetryAt = now() + (limited ? Math.min(300000, 60000 * 2 ** Math.min(historyLimits - 1, 3)) : 30000);
          }
        } catch (_) { historyRetryAt = now() + 30000; }
        return snapshot();
      })();
      try { return await historyBusy; } finally { historyBusy = null; }
    }
    return { ensureConnected, snapshot, refreshHistory, rpc, tick,
      close() { disposed = true; connected = false; clearInterval(pulseTimer); clearTimeout(regTimer); try { socket?.close(); } catch (_) {} },
      seedConversations(list) { for (const c of list) rememberConversation(c); } };
  }
  return { createClient, normalizeMessage, normalizeConversation, buyerText };
});
