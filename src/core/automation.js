(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XianBaoAutomation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function createRunner({ Engine, Platform, readState, persist, clock = Date.now, makeToken }) {
    const inflight = new Set();
    const token = makeToken || (() => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join(''));
    const save = () => persist();
    const stamp = () => new Date(clock()).toISOString();
    const authError = value => String(value || '平台未确认成功').split('::')[0].slice(0, 110);

    function record(task, ok, detail) {
      const a = readState().common.automation;
      a.activity = [{ task, ok, detail, at: stamp() }, ...(a.activity || [])].slice(0, 40);
      save();
    }

    async function products(action, ids, options = {}) {
      const state = readState();
      const targets = state.sales.products.filter(p => ids.includes(p.id));
      const result = { ok: false, succeeded: 0, failed: 0, results: [] };
      for (const p of targets) {
        const shop = state.sales.shops.find(s => s.id === p.shopId);
        const key = 'product:' + p.id;
        if (p.transferDraft) {
          result.failed++; result.results.push({ id: p.id, ok: false, reason: '请先在闲鱼发布，再绑定同步后的商品' });
          continue;
        }
        if (inflight.has(key)) {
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
          if (action === 'polish') Engine.dispatch(state, 'product.polishOne', { id: p.id });
          else {
            Object.assign(p, patch);
            if (p.xianyuItemId && 'stock' in patch) {
              p.stockSyncedAt = stamp();
              delete p.stockSyncError;
            }
            if ('online' in patch) p.listType = patch.online ? 'on-sale' : 'manual-down';
          }
          result.succeeded++;
          result.results.push({ id: p.id, ok: true, local: Boolean(out.local) });
        } catch (err) {
          result.failed++; result.results.push({ id: p.id, ok: false, reason: String(err.message || err) });
        } finally {
          inflight.delete(key);
        }
      }
      result.ok = targets.length > 0 && result.failed === 0;
      if (targets.length) record(action === 'polish' ? '商品擦亮' : '商品更新', result.ok,
        `成功 ${result.succeeded} · 失败 ${result.failed}${result.failed ? ' · ' + result.results.find(x => !x.ok).reason : ''}`);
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
      const paid = new Set((remoteOrders || []).filter(o => o.status === 'pending_ship').map(o => String(o.orderNo)));
      const settings = state.common.confirmationRelay || {};
      let base = '';
      try {
        const url = new URL(settings.url);
        if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) base = url.origin;
      } catch (_) {}
      for (const order of state.sales.orders) {
        const gate = order.buyerConfirmation;
        const key = 'confirm:' + order.id;
        if (!shop.autoDeliver || order.shopId !== shop.id || order.status !== 'pending_ship' || !gate || order.remoteDelivery || !paid.has(order.orderNo) || inflight.has(key)) continue;
        if (!base || !settings.secret || settings.secret.length < 32) continue;
        if (gate.base && gate.base !== base) continue;
        if (!gate.token) { gate.token = token(); gate.base = base; save(); }
        inflight.add(key);
        const headers = { Authorization: 'Bearer ' + settings.secret };
        try {
          const url = base + '/api/requests/' + gate.token;
          if (!gate.sentAt && !gate.sendAttemptedAt) {
            const request = await Platform.requestRemote({ url, method: 'POST', headers, publicService: true });
            if (!request.ok || request.json?.ok !== true) continue;
            const link = base + '/confirm/' + gate.token;
            const rule = state.kami.consignRules.find(r => r.enabled && r.productId && r.productId === order.productId) ||
              state.kami.consignRules.find(r => r.enabled && !r.productId && (r.platform || 'xianyu') === (shop.platform || 'xianyu'));
            const text = Engine.resolveStatementText(state, rule, shop.platform, {
              order_no: order.orderNo, item_title: order.itemTitle, quantity: order.quantity, price: order.amount, confirm_url: link
            }) || Engine.renderTemplate(Engine.createInitialState().kami.statements.xianyu.content, { order_no: order.orderNo, confirm_url: link });
            gate.sendAttemptedAt = stamp();
            save();
            const sent = await Platform.sendBuyerMessage(shop, order, text.includes(link) ? text : text + '\n' + link);
            if (!sent?.ok) { gate.sendError = authError(sent?.reason || sent?.ret?.[0]); save(); continue; }
            gate.sentAt = stamp(); save();
          }
          if (!gate.sentAt) continue;
          if (!gate.confirmedAt) {
            const confirmed = await Platform.requestRemote({ url, method: 'GET', headers, publicService: true });
            if (!confirmed.ok || confirmed.json?.confirmed !== true) continue;
            gate.confirmedAt = stamp(); save();
          }
          const result = Engine.dispatch(state, 'order.deliverManual', { id: order.id });
          if (result.ok) { delete gate.deliveryError; await sendDelivery(shop, order, result.deliveryMessages); }
          else gate.deliveryError = result.reason || result.error || '发货设置有误';
        } catch (_) {
          // In-flight chat requests are not replayed after an ambiguous transport failure.
        } finally {
          inflight.delete(key);
          save();
        }
      }
    }

    async function replies(shop, remote, since) {
      if (!remote.imConnected || shop.platform === 'taobao' || !shop.cookies) return;
      const state = readState();
      const a = state.common.automation;
      if (a.autoReplyEnabled === false || (!a.replyLiveConfigured && !state.sales.products.some(p => p.shopId === shop.id &&
        (p.smartReply?.bargainTemplateId || p.smartReply?.offlineTemplateId)))) return;
      const seen = a.replySeen ||= {};
      const cooldown = a.replyCooldown ||= {};
      const now = clock();
      for (const id of Object.keys(seen)) if (seen[id] < now - 86400000) delete seen[id];
      for (const id of Object.keys(cooldown)) if (cooldown[id] < now - 86400000) delete cooldown[id];
      for (const msg of remote.incomingMessages || []) {
        if (!msg.sessionId || !msg.buyerUserId || String(shop.sellerId) !== msg.sellerUserId || msg.createdAt < since || msg.createdAt > now + 30000) continue;
        const id = shop.id + ':' + msg.sessionId + ':' + msg.id;
        const room = shop.id + ':' + msg.sessionId;
        if (seen[id]) continue;
        seen[id] = now;
        const itemId = String(msg.xianyuItemId || '');
        const conversationOrders = state.sales.orders.filter(o => o.shopId === shop.id && o.sessionId === msg.sessionId &&
          o.buyerUserId === msg.buyerUserId && (!itemId || String(o.xianyuItemId) === itemId));
        const orderProductIds = new Set(conversationOrders.map(o => o.productId).filter(Boolean));
        const ord = itemId || orderProductIds.size <= 1 ? conversationOrders[0] : null;
        const product = state.sales.products.find(p => p.shopId === shop.id && (itemId
          ? String(p.xianyuItemId || '') === itemId
          : orderProductIds.size === 1 && orderProductIds.has(p.id)));
        const scene = ({ pending_pay: 'unpaid', wait_pay: 'unpaid', completed: 'received', rated: 'received', refunding: 'aftersale', refunded: 'aftersale' })[ord?.status] || 'consult';
        const smart = scene === 'consult' || product?.smartReply?.matchType === 'any'
          ? Engine.matchProductReply(state, product, msg.text, msg.createdAt) : { matched: false };
        const match = smart.matched ? smart : a.replyLiveConfigured
          ? Engine.matchAutoReply(state, msg.text, shop.id, scene, product?.id, false) : { matched: false };
        const delay = Math.max(0, Number(a.autoReplyCooldownSec ?? 30)) * 1000;
        if (!match.matched || (cooldown[room] != null && now - cooldown[room] < delay)) continue;
        cooldown[room] = now;
        save();
        try {
          const out = await Platform.sendBuyerMessage(shop, msg, match.reply);
          if (!out?.ok) throw new Error(authError(out?.reason || out?.ret?.[0]));
          const rule = state.common.autoReplies.find(r => r.id === match.ruleId);
          if (rule) { rule.hitCount = (rule.hitCount || 0) + 1; rule.lastHitAt = stamp(); }
          record(match.scenario || '自动回复', true, '平台已接收回复');
        } catch (err) { record(match.scenario || '自动回复', false, authError(err.message)); }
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
          const ids = state.sales.products.filter(p => p.online && p.autoPolish && p.platform !== 'taobao' &&
            state.sales.shops.some(s => s.id === p.shopId && s.autoPolish)).map(p => p.id);
          if (ids.length) await products('polish', ids);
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
          if (out.ok) { rule.executedCount = (rule.executedCount || 0) + 1; save(); }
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

    return { products, sendDelivery, confirmations, replies, restock, maintenance };
  }

  return { createRunner };
});
