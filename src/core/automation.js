(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XianBaoAutomation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function replyResumeSince(checkedAt, now = Date.now()) {
    const checked = Date.parse(checkedAt || '');
    return Number.isFinite(checked) && now >= checked && now - checked <= 10 * 60000
      ? Math.max(now - 10 * 60000, checked - 60000) : now;
  }

  function createRunner({ Engine, Platform, readState, persist, clock = Date.now, makeToken }) {
    const inflight = new Set();
    const token = makeToken || (() => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join(''));
    const save = () => persist();
    const stamp = () => new Date(clock()).toISOString();
    const authError = value => String(value || '平台未确认成功').slice(0, 180);

    function record(task, ok, detail) {
      const a = readState().common.automation;
      a.activity = [{ task, ok, detail, at: stamp() }, ...(a.activity || [])].slice(0, 40);
      save();
    }

    async function products(action, ids, options = {}) {
      const state = readState();
      const targets = state.sales.products.filter(p => ids.includes(p.id));
      const result = { ok: false, succeeded: 0, already: 0, failed: 0, results: [] };
      for (const p of targets) {
        const shop = state.sales.shops.find(s => s.id === p.shopId);
        const key = 'product:' + p.id;
        if (p.transferDraft) {
          result.failed++; result.results.push({ id: p.id, ok: false, reason: '请先在闲鱼发布，再绑定同步后的商品' });
          continue;
        }
        if (inflight.has(key) || (action === 'polish' && inflight.has('polish-shop:' + p.shopId))) {
          result.failed++; result.results.push({ id: p.id, ok: false, reason: '商品操作进行中' });
          continue;
        }
        inflight.add(key);
        try {
          const cookieOwner = Platform.parseCookieString?.(shop?.cookies || '')?.unb;
          if (p.xianyuItemId && shop?.sellerId && cookieOwner && String(shop.sellerId) !== String(cookieOwner)) throw new Error('店铺授权账号不匹配');
          let patch = {};
          let out;
          if (action === 'polish') {
            if (!shop || shop.platform === 'taobao' || !shop.cookies || !p.online || !p.xianyuItemId || ['mismatch', 'expired'].includes(shop.authStatus)) throw new Error('请使用授权有效的闲鱼在售商品');
            if (Engine.getProductPolishState(p, shop, clock()).confirmedToday && !options.recheck) {
              result.already++; result.results.push({ id: p.id, ok: true, already: true, cached: true, reason: '今日已获得平台确认，无需重复擦亮' });
              continue;
            }
            out = await Platform.polishRemoteProduct(shop, p);
          } else {
            if (action === 'online' || action === 'offline') patch = { online: action === 'online' };
            else if (action === 'restock') patch = { stock: options.value };
            else {
              const key = options.mode === 'stock' ? 'stock' : 'price';
              if (key === 'stock' && p.xianyuItemId && options.operator !== 'set' && (!p.stockSyncedAt || p.stockSyncError)) {
                throw new Error('没有可用的平台库存，请同步库存或选择直接设定');
              }
              const current = Number(p[key] || 0);
              const n = Number(options.value);
              if (!Number.isFinite(n)) throw new Error('请输入有效数值');
              const val = options.operator === 'add' ? current + n : options.operator === 'percent' ? current * (1 + n / 100) : n;
              patch[key] = key === 'stock' ? Math.max(0, Math.trunc(val)) : Math.max(0.01, Number(val.toFixed(2)));
            }
            out = p.xianyuItemId ? await Platform.updateRemoteProduct(shop, p, patch) : { ok: true, local: true };
          }
          if (!out?.ok) throw new Error(authError(out?.reason || out?.ret?.[0]));
          if (action === 'polish') {
            if (!out.confirmed) throw new Error('擦亮结果尚未获得平台确认');
            const applied = Engine.dispatch(state, 'product.polishOne', { id: p.id, confirmation: out.confirmation });
            if (!applied.ok) throw new Error(applied.error || '擦亮结果尚未获得平台确认');
          }
          else {
            Object.assign(p, patch);
            if (p.xianyuItemId && 'stock' in patch) {
              p.stockSyncedAt = stamp();
              delete p.stockSyncError;
            }
            if ('online' in patch) p.listType = patch.online ? 'on-sale' : 'manual-down';
          }
          if (out.cookies && shop) shop.cookies = out.cookies;
          const already = action === 'polish' && out.status === 'already_polished';
          if (already) result.already++; else result.succeeded++;
          result.results.push({ id: p.id, ok: true, already, confirmed: action === 'polish' ? true : undefined, local: Boolean(out.local), reason: out.reason || '' });
        } catch (err) {
          const reason = String(err.message || err);
          if (action === 'polish') p.lastPolishError = { at: stamp(), reason };
          result.failed++; result.results.push({ id: p.id, ok: false, reason });
        } finally {
          inflight.delete(key);
        }
      }
      result.ok = targets.length > 0 && result.failed === 0;
      if (targets.length) record(action === 'polish' ? '单品擦亮' : '商品更新', result.ok,
        `${action === 'polish' ? '本次擦亮' : '成功'} ${result.succeeded}${action === 'polish' ? ' · 已擦亮 ' + result.already : ''} · 失败 ${result.failed}${result.failed ? ' · ' + result.results.find(x => !x.ok).reason : ''}`);
      return result;
    }

    async function polishShops(ids, options = {}) {
      const state = readState(), targets = state.sales.shops.filter(s => ids.includes(s.id));
      const result = { ok: false, succeeded: 0, already: 0, pending: 0, failed: 0, results: [] };
      for (const shop of targets) {
        const key = 'polish-shop:' + shop.id;
        if (inflight.has(key) || state.sales.products.some(p => p.shopId === shop.id && inflight.has('product:' + p.id))) {
          result.failed++; result.results.push({ id: shop.id, ok: false, reason: '该店铺有商品操作正在执行' }); continue;
        }
        inflight.add(key);
        try {
          const out = options.checkOnly ? await Platform.fetchShopPolishStatus(shop) : await Platform.polishRemoteShop(shop);
          if (out.state) {
            const applied = Engine.dispatch(state, 'shop.polish.update', { id: shop.id, state: out.state, submittedAt: out.submittedAt });
            if (!applied.ok) throw new Error(applied.error);
            if (out.cookies) shop.cookies = out.cookies;
          }
          const current = Engine.getShopPolishState(shop, clock());
          if (!out.ok || !current.current || (!options.checkOnly && !current.completed)) throw new Error(out.reason || '官方一键擦亮尚未完成');
          if (!current.completed) result.pending++;
          else if (out.status === 'completed') result.succeeded++;
          else result.already++;
          result.results.push({ id: shop.id, ok: true, completed: current.completed, already: out.status === 'already_completed' });
        } catch (error) {
          result.failed++; result.results.push({ id: shop.id, ok: false, reason: authError(error.message) });
        } finally { inflight.delete(key); }
      }
      result.ok = targets.length > 0 && result.failed === 0;
      if (targets.length) record(options.checkOnly ? '官方一键状态核验' : '店铺一键擦亮', result.ok,
        `本次完成 ${result.succeeded} 店 · 已完成 ${result.already} 店 · 未完成 ${result.pending} 店 · 失败 ${result.failed} 店${result.failed ? ' · ' + result.results.find(r => !r.ok).reason : ''}`);
      return result;
    }

    async function sendDelivery(shop, order, messages) {
      const key = 'ship:' + order.id;
      if (inflight.has(key) || order.remoteDelivery) return false;
      inflight.add(key);
      const deliveryRecord = readState().kami.records.find(r => r.orderNo === order.orderNo && r.stage === 'paid');
      order.remoteDelivery = { status: 'sending', at: stamp() };
      if (order.status === 'shipped') order.status = 'pending_ship';
      if (deliveryRecord) deliveryRecord.status = 'sending';
      save();
      try {
        const out = await Platform.deliverRemoteOrder(shop, { ...order, messages }, order.deliveredMessage);
        if (!out?.ok) throw new Error(authError(out?.results?.find(r => !r.ok)?.ret?.[0] || out?.results?.find(r => !r.ok)?.reason));
        order.remoteDelivery.status = 'sent';
        if (order.status === 'pending_ship' && ['virtual_and_im', 'status_only'].includes(order.deliveryMode || 'virtual_and_im')) order.status = 'shipped';
        if (deliveryRecord) deliveryRecord.status = 'delivered';
        return true;
      } catch (err) {
        order.remoteDelivery.status = 'failed';
        order.remoteDelivery.reason = authError(err.message);
        if (order.status === 'shipped') order.status = 'pending_ship';
        if (deliveryRecord) deliveryRecord.status = 'failed';
        return false;
      } finally {
        inflight.delete(key);
        save();
      }
    }

    async function confirmations(shop, remoteOrders) {
      const state = readState();
      const paid = new Set((remoteOrders || []).filter(o => o.status === 'pending_ship' &&
        (!o.sellerUserId || String(o.sellerUserId) === String(shop.sellerId))).map(o => String(o.orderNo)));
      const settings = state.common.confirmationRelay || {};
      const service = Engine.getConfirmationServiceStatus(state);
      const note = (gate, field, reason) => {
        if (gate[field] !== reason) { gate[field] = reason; record('发货声明', false, reason); }
      };
      for (const order of state.sales.orders) {
        const gate = order.buyerConfirmation;
        const key = 'confirm:' + order.id;
        if (!shop.autoDeliver || order.shopId !== shop.id || order.status !== 'pending_ship' || !gate || order.remoteDelivery || !paid.has(order.orderNo) || inflight.has(key)) continue;
        if (['expired', 'mismatch'].includes(shop.authStatus)) { note(gate, 'setupError', '店铺授权已失效或账号不匹配，请更新授权'); continue; }
        if (!service.ok) { note(gate, 'setupError', service.reason); continue; }
        const base = service.base;
        if (gate.base && gate.base !== base) { note(gate, 'setupError', '确认服务地址已变更，请先核对此前发送的确认链接'); continue; }
        delete gate.setupError;
        if (!gate.token) { gate.token = token(); gate.base = base; save(); }
        inflight.add(key);
        const headers = { Authorization: 'Bearer ' + settings.secret };
        try {
          const url = base + '/api/requests/' + gate.token;
          if (!gate.sentAt) {
            // Old attempts and interrupted submissions may have reached chat. Never replay them blindly.
            if (gate.sendAttemptedAt && (!gate.sendStatus || gate.sendStatus === 'sending')) {
              gate.sendStatus = 'unknown'; note(gate, 'sendError', '声明发送结果不确定，请先核对闲鱼聊天，系统不会重复发送');
            }
            if (['unknown', 'failed'].includes(gate.sendStatus) || gate.nextAttemptAt > clock()) continue;
            const request = await Platform.requestRemote({ url, method: 'POST', headers, publicService: true });
            if (!request.ok || request.json?.ok !== true) {
              note(gate, 'serviceError', `无法创建买家确认链接${request.status ? '（HTTP ' + request.status + '）' : ''}，请检查确认服务地址、密钥及连接`); continue;
            }
            delete gate.serviceError;
            const link = base + '/confirm/' + gate.token;
            const rule = state.kami.consignRules.find(r => r.enabled && r.productId && r.productId === order.productId) ||
              state.kami.consignRules.find(r => r.enabled && !r.productId && (r.platform || 'xianyu') === (shop.platform || 'xianyu'));
            const text = Engine.resolveStatementText(state, rule, shop.platform, {
              order_no: order.orderNo, item_title: order.itemTitle, quantity: order.quantity, price: order.amount, confirm_url: link
            }) || Engine.renderTemplate(Engine.createInitialState().kami.statements.xianyu.content, { order_no: order.orderNo, confirm_url: link });
            gate.sendAttemptedAt = stamp(); gate.sendStatus = 'sending'; gate.sendAttempts = (gate.sendAttempts || 0) + 1;
            save();
            const sent = await Platform.sendBuyerMessage(shop, order, text.includes(link) ? text : text + '\n' + link);
            if (!sent?.ok) {
              const retry = sent?.retryable === true && !sent.uncertain && gate.sendAttempts < 3;
              gate.sendStatus = sent?.uncertain ? 'unknown' : retry ? 'retrying' : 'failed';
              if (retry) gate.nextAttemptAt = clock() + 15000; else delete gate.nextAttemptAt;
              note(gate, 'sendError', authError(sent?.reason || sent?.ret?.[0])); continue;
            }
            gate.sentAt = stamp(); gate.sendStatus = 'sent';
            delete gate.nextAttemptAt; delete gate.sendError;
            record('发货声明', true, '平台已确认接收声明，等待买家确认');
          }
          if (!gate.confirmedAt) {
            const confirmed = await Platform.requestRemote({ url, method: 'GET', headers, publicService: true });
            if (!confirmed.ok || confirmed.json?.ok !== true) {
              note(gate, 'serviceError', `无法核验买家确认状态${confirmed.status ? '（HTTP ' + confirmed.status + '）' : ''}，订单继续等待确认`); continue;
            }
            delete gate.serviceError;
            if (confirmed.json.confirmed !== true) continue;
            gate.confirmedAt = stamp(); save();
          }
          const result = Engine.dispatch(state, 'order.deliverManual', { id: order.id });
          if (result.ok) { delete gate.deliveryError; delete order.autoDeliveryError; await sendDelivery(shop, order, result.deliveryMessages); }
          else gate.deliveryError = result.reason || result.error || '发货设置有误';
        } catch (_) {
          if (gate.sendStatus === 'sending') {
            gate.sendStatus = 'unknown'; note(gate, 'sendError', '声明发送结果不确定，请先核对闲鱼聊天，系统不会重复发送');
          } else note(gate, 'serviceError', '买家确认服务连接失败，订单继续等待确认');
        } finally {
          inflight.delete(key);
          save();
        }
      }
    }

    const pendingReplies = new Map();
    function replyStatus(shop, patch) {
      const a = readState().common.automation;
      const statuses = a.replyStatus ||= {};
      statuses[shop.id] = { ...statuses[shop.id], checkedAt: stamp(), ...patch };
      save();
    }

    function selectReply(state, shop, msg) {
      const itemId = String(msg.xianyuItemId || '');
      const orders = state.sales.orders.filter(o => o.shopId === shop.id && String(o.sessionId) === String(msg.sessionId) &&
        String(o.buyerUserId) === String(msg.buyerUserId) && (!itemId || String(o.xianyuItemId) === itemId));
      const productIds = new Set(orders.map(o => o.productId).filter(Boolean));
      const order = itemId || productIds.size <= 1 ? orders[0] : null;
      const product = state.sales.products.find(p => p.shopId === shop.id && (itemId
        ? String(p.xianyuItemId || '') === itemId : productIds.size === 1 && productIds.has(p.id)));
      const scene = ({ pending_pay: 'unpaid', wait_pay: 'unpaid', completed: 'received', rated: 'received', refunding: 'aftersale', refunded: 'aftersale' })[order?.status] || 'consult';
      const smart = scene === 'consult' || product?.smartReply?.matchType === 'any'
        ? Engine.matchProductReply(state, product, msg.text, msg.createdAt) : { matched: false };
      return { product, match: smart.matched ? smart : state.common.automation.replyLiveConfigured
        ? Engine.matchAutoReply(state, msg.text, shop.id, scene, product?.id, false) : { matched: false } };
    }

    async function replies(shop, remote, since) {
      const state = readState();
      const a = state.common.automation;
      if (remote.diagnostics) replyStatus(shop, { diagnostics: remote.diagnostics });
      if (!remote.imConnected || shop.platform === 'taobao' || !shop.cookies) {
        replyStatus(shop, { connected: false, status: remote.rateLimited ? 'rate_limited' : 'disconnected',
          retryAt: remote.retryAt || 0, detail: remote.reason || '闲鱼聊天未连接，等待重连' });
        return;
      }
      if (a.autoReplyEnabled === false || (!a.replyLiveConfigured && !state.sales.products.some(p => p.shopId === shop.id &&
        (p.smartReply?.bargainTemplateId || p.smartReply?.offlineTemplateId)))) {
        for (const [id, entry] of pendingReplies) if (entry.shopId === shop.id) pendingReplies.delete(id);
        replyStatus(shop, { connected: true, status: 'paused', detail: a.autoReplyEnabled === false ? '自动回复总开关已关闭' : '该店铺未配置商品回复或店铺回复规则' });
        return;
      }
      const seen = a.replySeen ||= {};
      const cooldown = a.replyCooldown ||= {};
      const attempts = a.replyAttempts ||= {};
      const blockedTemplates = a.replyBlockedTemplates ||= {};
      const now = clock();
      for (const id of Object.keys(seen)) if (seen[id] < now - 86400000) delete seen[id];
      for (const id of Object.keys(cooldown)) if (cooldown[id] < now - 86400000) delete cooldown[id];
      for (const id of Object.keys(attempts)) if (attempts[id].at < now - 86400000) delete attempts[id];
      replyStatus(shop, { connected: true, status: 'waiting', detail: '聊天已连接，等待买家新文字消息', received: (remote.incomingMessages || []).length });
      const delay = Math.max(0, Number(a.autoReplyCooldownSec ?? 3)) * 1000;
      for (const msg of [...(remote.incomingMessages || [])].sort((x, y) => x.createdAt - y.createdAt)) {
        if (!msg.id || !msg.sessionId || !msg.buyerUserId || !String(msg.text || '').trim() ||
            String(shop.sellerId) !== String(msg.sellerUserId) || !Number.isFinite(msg.createdAt) ||
            msg.createdAt < since || msg.createdAt > now + 30000) continue;
        const id = shop.id + ':' + msg.sessionId + ':' + msg.id;
        const room = shop.id + ':' + msg.sessionId;
        if (seen[id]) continue;
        if (attempts[id]?.status === 'sending' && !inflight.has('reply:' + room)) {
          attempts[id].status = 'unknown'; attempts[id].reason = '应用中断时回复正在提交，请核对闲鱼聊天';
        }
        if (['sending', 'unknown'].includes(attempts[id]?.status)) {
          if (attempts[id].status === 'unknown') replyStatus(shop, { status: 'unknown', detail: attempts[id].reason, lastError: attempts[id].reason });
          continue;
        }
        const { product, match } = selectReply(state, shop, msg);
        if (!match.matched) {
          replyStatus(shop, { status: 'unmatched', detail: !product && !a.replyLiveConfigured
            ? '这条消息未关联到已配置智能回复的商品' : '消息未命中关键词、在线时段或已启用的模板' });
          continue;
        }
        const blocked = blockedTemplates[shop.id + ':' + Engine.fnv1aHex(match.reply)];
        if (blocked) {
          seen[id] = now;
          replyStatus(shop, { status: 'blocked', detail: '平台已拒绝此模板内容，请修改回复模板后再试', lastError: blocked.reason });
          continue;
        }
        if (delay > 0) for (const [olderId, entry] of pendingReplies) {
          if (entry.room === room && olderId !== id && entry.msg.createdAt <= msg.createdAt && !inflight.has('reply:' + room)) {
            pendingReplies.delete(olderId); seen[olderId] = now;
          }
        }
        pendingReplies.set(id, { shopId: shop.id, room, msg });
      }
      for (const [id, entry] of [...pendingReplies]) {
        if (entry.shopId !== shop.id || inflight.has('reply:' + entry.room)) continue;
        if (clock() - entry.msg.createdAt > 15 * 60000) { pendingReplies.delete(id); continue; }
        const { product, match } = selectReply(state, shop, entry.msg);
        if (!match.matched) { pendingReplies.delete(id); continue; }
        const blockedKey = shop.id + ':' + Engine.fnv1aHex(match.reply);
        if (blockedTemplates[blockedKey]) { pendingReplies.delete(id); continue; }
        if (cooldown[entry.room] != null && clock() - cooldown[entry.room] < delay) {
          replyStatus(shop, { status: 'scheduled', detail: '已匹配模板，等待会话回复间隔后发送', retryAt: cooldown[entry.room] + delay, productId: product?.id });
          continue;
        }
        if (attempts[id]?.nextAt > clock()) {
          replyStatus(shop, { status: 'retrying', detail: '上次未发送成功，正在等待重试', retryAt: attempts[id].nextAt, lastError: attempts[id].reason });
          continue;
        }
        const key = 'reply:' + entry.room;
        inflight.add(key);
        const count = (attempts[id]?.count || 0) + 1;
        attempts[id] = { status: 'sending', count, at: clock() };
        save();
        try {
          const out = await Platform.sendBuyerMessage(shop, entry.msg, match.reply);
          if (!out?.ok) {
            const reason = authError(out?.reason || out?.ret?.[0]);
            if (out?.blocked) blockedTemplates[blockedKey] = { at: clock(), reason };
            const retry = out?.retryable === true && !out.uncertain && count < 3;
            const status = out?.blocked ? 'blocked' : retry ? 'retrying' : out?.uncertain ? 'unknown' : 'failed';
            attempts[id] = { status, count, at: clock(), reason,
              ...(retry ? { nextAt: clock() + 15000 } : {}) };
            if (!retry) { seen[id] = clock(); pendingReplies.delete(id); }
            replyStatus(shop, { status, detail: reason, lastError: reason });
            record(match.scenario || '自动回复', false, reason);
            continue;
          }
          seen[id] = clock(); cooldown[entry.room] = clock();
          pendingReplies.delete(id); delete attempts[id];
          const rule = state.common.autoReplies.find(r => r.id === match.ruleId);
          if (rule) { rule.hitCount = (rule.hitCount || 0) + 1; rule.lastHitAt = stamp(); }
          replyStatus(shop, { status: 'sent', detail: '平台已确认接收回复', lastSentAt: stamp(), lastError: '', retryAt: 0, productId: product?.id,
            lastReplyLatencyMs: Math.max(0, clock() - entry.msg.createdAt),
            lastReceiveDelayMs: Number.isFinite(entry.msg.receivedAt) ? Math.max(0, entry.msg.receivedAt - entry.msg.createdAt) : undefined,
            lastProcessingDelayMs: Number.isFinite(entry.msg.receivedAt) ? Math.max(0, clock() - entry.msg.receivedAt) : undefined,
            lastMessageTransport: entry.msg.transport || '',
            lastPlatformMessageIds: (out.results || []).map(r => r.body?.messageId).filter(Boolean).map(String) });
          record(match.scenario || '自动回复', true, '平台已接收回复');
        } catch (err) {
          const reason = authError(err.message);
          attempts[id] = { status: 'unknown', count, at: clock(), reason };
          seen[id] = clock(); pendingReplies.delete(id);
          replyStatus(shop, { status: 'unknown', detail: '发送结果待确认，请查看闲鱼聊天', lastError: reason });
          record(match.scenario || '自动回复', false, reason);
        } finally { inflight.delete(key); save(); }
      }
      save();
    }

    async function restock(shop) {
      const state = readState();
      if (!state.common.automation.platformRestockEnabled || !shop.cookies) return;
      const attempts = state.common.automation.restockAttempts ||= {};
      const targets = state.sales.products.filter(p => p.shopId === shop.id && p.xianyuItemId && p.online && p.autoRestock &&
        p.stock === 0 && p.stockSyncedAt && !p.stockSyncError);
      for (const p of targets) {
        const kind = state.kami.kinds.find(k => k.id === p.kindId && k.type === 'fixed');
        if (!kind || (attempts[p.id] && clock() - attempts[p.id] < 10 * 60000)) continue;
        const free = Engine.computeKindStats(state, kind.id).unsold;
        // Keep scheduled replenishment conservative when a card kind is shared.
        if (!free || state.sales.products.some(other => other.id !== p.id && other.online && other.kindId === kind.id)) continue;
        attempts[p.id] = clock(); save();
        await products('restock', [p.id], { value: free });
      }
    }

    async function maintenance() {
      const state = readState();
      const a = state.common.automation;
      if (inflight.has('maintenance')) return;
      inflight.add('maintenance');
      try {
        const parts = new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(new Date(clock()));
        const at = Object.fromEntries(parts.map(p => [p.type, p.value]));
        const day = `${at.year}-${at.month}-${at.day}`;
        const hhmm = at.hour + ':' + at.minute;
        if (a.autoPolishEnabled && a.autoPolishConfigured && a.autoPolishCron === hhmm && a.lastPolishRunDate !== day) {
          a.lastPolishRunDate = day; save();
          const ids = state.sales.products.filter(p => p.online && p.xianyuItemId && !p.transferDraft && p.autoPolish && p.platform !== 'taobao' &&
            state.sales.shops.some(s => s.id === p.shopId && s.autoPolish)).map(p => p.id);
          if (ids.length) {
            const shops = state.sales.shops.filter(s => ids.some(id => state.sales.products.some(p => p.id === id && p.shopId === s.id)));
            const whole = typeof Platform.polishRemoteShop === 'function' ? shops.filter(s => state.sales.products
              .filter(p => p.shopId === s.id && p.online && p.xianyuItemId && !p.transferDraft).every(p => ids.includes(p.id))) : [];
            if (whole.length) await polishShops(whole.map(s => s.id));
            const remaining = ids.filter(id => !whole.some(s => state.sales.products.some(p => p.id === id && p.shopId === s.id)));
            if (remaining.length) await products('polish', remaining);
          }
          else record('定时擦亮', false, '没有启用擦亮的闲鱼在售商品');
        }
        for (const rule of state.sales.republishRules || []) {
          if (!rule.enabled || !rule.platformEnabled || rule.republishType !== 'polish_orig') continue;
          const [from, to] = String(rule.timeWindow).split(/\s*[-~至]\s*/);
          if (from && to && (from <= to ? hhmm < from || hhmm > to : hhmm < from && hhmm > to)) continue;
          const interval = Math.max(24, Number(rule.intervalHours) || 24) * 3600000;
          const last = Number(rule.lastRunMs || new Date(rule.updatedAt).getTime() || 0);
          if (clock() - last < interval) continue;
          rule.lastRunMs = clock(); save();
          const out = await products('polish', [rule.productId]);
          if (out.succeeded > 0) { rule.executedCount = (rule.executedCount || 0) + 1; save(); }
        }
        for (const rule of state.sales.automaticRules || []) {
          if (!rule.enabled || !rule.platformEnabled || rule.upTime === rule.downTime) continue;
          const action = hhmm === rule.upTime ? 'online' : hhmm === rule.downTime ? 'offline' : '';
          const slot = day + ':' + hhmm;
          if (!action || rule.lastRunSlot === slot) continue;
          const ids = state.sales.products.filter(p => p.xianyuItemId &&
            (rule.shopId === 'ALL' || p.shopId === rule.shopId) &&
            (rule.productId === 'ALL' || p.id === rule.productId) &&
            (action === 'online' ? !p.online && ['manual-down', 'auto-down'].includes(p.listType) : p.online)).map(p => p.id);
          rule.lastRunSlot = slot; save();
          if (ids.length) await products(action, ids);
        }
      } finally { inflight.delete('maintenance'); }
    }

    return { products, polishShops, sendDelivery, confirmations, replies, restock, maintenance };
  }

  return { createRunner, replyResumeSince };
});
