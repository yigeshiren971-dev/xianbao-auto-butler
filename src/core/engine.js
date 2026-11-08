(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XianBaoEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_VERSION = '2.1.0';
  const APP_NAME = '闲宝自动管家';

  function fnv1aHex(input) {
    const str = String(input || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    let h3 = 0xdeadbeef;
    let h4 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
      h3 ^= (c * 31); h3 = Math.imul(h3, 0xc2b2ae35) >>> 0;
      h4 ^= (c ^ (i << 3)); h4 = Math.imul(h4, 0x27d4eb2f) >>> 0;
    }
    return [h1, h2, h3, h4].map(n => n.toString(16).padStart(8, '0')).join('');
  }

  function nowIso() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function createInitialState() {
    const templates = [
      {
        id: 'TP-01',
        type: 'message',
        name: '标准发货格式',
        content: '订单 {order_no} 已发货｜商品：{item_title}｜卡号：{card_no}｜卡密：{card_pwd}',
        isDefault: true,
        enabled: true
      },
      {
        id: 'TP-02',
        type: 'description',
        name: '24h自动发货商品详情模板',
        content: '【发货方式】24小时系统自动发卡，拍下付款后聊天窗口秒出卡密。\n【使用说明】收到卡密后请按说明激活使用，支持全天自助提取。\n【售后保障】虚拟数字商品一经发出非卡密本身问题不支持退换，有问题请直接留言。',
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-03',
        type: 'shipping',
        name: '全国包邮 · 免物流虚拟发货',
        content: '免物流虚拟发货｜全国0元包邮｜付款后毫秒级自动交付',
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-04',
        type: 'autorate',
        name: '交易完成自动回评模板',
        content: '感谢老板支持与信任！卡密已自动交付，祝您使用愉快，期待再次光临！',
        isDefault: false,
        enabled: true
      }
    ];

    const automation = {
      autoPolishCron: '09:00',
      autoPolishEnabled: true,
      lastPolishedAt: '—',
      restockOnSoldOut: true,
      autoAgreeUnshippedRefund: true,
      blockRiskBuyerDelivery: true,
      autoReplyEnabled: true,
      autoReplyCooldownSec: 30,
      autoRateOnComplete: true,
      autoFreeShipping: true,
      githubRepo: 'yigeshiren971-dev/xianbao-auto-butler',
      updateChannel: 'stable',
      currentVersion: APP_VERSION,
      latestRemoteVersion: APP_VERSION,
      lastSyncAt: '—'
    };

    return {
      meta: {
        appName: APP_NAME,
        version: APP_VERSION,
        theme: 'dark',
        activeSection: 'sales',
        activeView: 'overview',
        seq: 100
      },
      sales: {
        shops: [],
        products: [],
        orders: [],
        refunds: []
      },
      kami: {
        kinds: [],
        stock: [],
        consignRules: [],
        groups: [],
        templates,
        records: [],
        recycle: []
      },
      common: {
        autoReplies: [],
        buyLimits: [],
        blacklist: [],
        automation
      }
    };
  }

  function nextId(state, prefix) {
    state.meta.seq = (state.meta.seq || 500) + 1;
    return `${prefix}-${state.meta.seq}`;
  }

  function computeKindStats(state, kindId) {
    const kind = state.kami.kinds.find(k => k.id === kindId);
    const items = state.kami.stock.filter(s => s.kindId === kindId);
    const unsold = items.filter(s => s.status === 'unsold').length;
    const sold = kind && kind.type === 'cycle'
      ? items.reduce((sum, s) => sum + (s.usedCount || 0), 0)
      : items.filter(s => s.status === 'sold').length;
    return { unsold, sold, total: items.length };
  }

  function renderTemplate(templateStr, vars) {
    return String(templateStr || '')
      .replace(/\{card_no\}/g, vars.card_no || '')
      .replace(/\{card_pwd\}/g, vars.card_pwd || '')
      .replace(/\{order_no\}/g, vars.order_no || '')
      .replace(/\{item_title\}/g, vars.item_title || '')
      .replace(/\{buyer_nick\}/g, vars.buyer_nick || '')
      .replace(/\{price\}/g, vars.price != null ? String(vars.price) : '');
  }

  function allocateFromKind(state, kindId, count, orderNo, buyerNick) {
    const kind = state.kami.kinds.find(k => k.id === kindId);
    if (!kind) return { ok: false, reason: '未找到绑定卡种' };

    if (kind.type === 'api') {
      const generated = [];
      for (let i = 0; i < count; i++) {
        const token = `API-${orderNo.slice(-6)}-${String(i + 1).padStart(2, '0')}`;
        generated.push({ cardNo: token, cardPwd: '直充已到账', kindName: kind.name });
      }
      return { ok: true, cards: generated, kindName: kind.name };
    }

    if (kind.type === 'cycle') {
      const candidate = state.kami.stock.find(s => s.kindId === kindId && s.status === 'unsold');
      if (!candidate) return { ok: false, reason: `循环卡种 [${kind.name}] 无可用卡密` };
      candidate.usedCount = (candidate.usedCount || 0) + count;
      candidate.soldAt = nowIso();
      return {
        ok: true,
        cards: [{ cardNo: candidate.cardNo, cardPwd: candidate.cardPwd, kindName: kind.name }],
        kindName: kind.name
      };
    }

    const candidates = state.kami.stock
      .filter(s => s.kindId === kindId && s.status === 'unsold')
      .sort((a, b) => (b.priority || 0) - (a.priority || 0));

    if (candidates.length < count) {
      return { ok: false, reason: `卡种 [${kind.name}] 库存不足（需 ${count}，余 ${candidates.length}）` };
    }

    const picked = candidates.slice(0, count);
    const stamp = nowIso();
    for (const item of picked) {
      item.status = 'sold';
      item.orderNo = orderNo;
      item.buyerNick = buyerNick;
      item.soldAt = stamp;
    }

    return {
      ok: true,
      cards: picked.map(p => ({ cardNo: p.cardNo, cardPwd: p.cardPwd, kindName: kind.name })),
      kindName: kind.name
    };
  }

  function executeOrderAutoDelivery(state, orderId, triggerLabel) {
    const startMs = Date.now();
    const order = state.sales.orders.find(o => o.id === orderId || o.orderNo === orderId);
    if (!order) return { ok: false, error: '订单不存在' };

    const product = state.sales.products.find(p => p.id === order.productId) || state.sales.products[0];
    const shop = state.sales.shops.find(s => s.id === order.shopId);

    // 1. Risk buyer blacklist check
    if (state.common.automation.blockRiskBuyerDelivery) {
      const blackHit = state.common.blacklist.find(b => b.buyerNick === order.buyerNick);
      if (blackHit) {
        blackHit.interceptedCount = (blackHit.interceptedCount || 0) + 1;
        order.status = 'blocked';
        order.deliveredMessage = `黑名单拦截：${blackHit.reason}`;
        return { ok: false, status: 'blocked', reason: order.deliveredMessage, order };
      }
    }

    // 2. Buy limit rule check
    const limitRule = state.common.buyLimits.find(r => r.enabled && r.productId === order.productId);
    if (limitRule) {
      const buyerHistoryQty = state.sales.orders
        .filter(o => o.buyerNick === order.buyerNick && o.productId === order.productId && o.id !== order.id && o.status !== 'blocked')
        .reduce((sum, o) => sum + (o.quantity || 1), 0);
      if (buyerHistoryQty + (order.quantity || 1) > limitRule.maxQuantity) {
        limitRule.interceptedCount = (limitRule.interceptedCount || 0) + 1;
        order.status = 'blocked';
        order.deliveredMessage = `触发限购拦截：${limitRule.periodDays}天内限购${limitRule.maxQuantity}件`;
        return { ok: false, status: 'blocked', reason: order.deliveredMessage, order };
      }
    }

    // 3. Match consign rule
    const rule = state.kami.consignRules.find(r => r.enabled && r.productId === order.productId);
    const targetType = rule ? rule.targetType : (product && product.groupId ? 'group' : 'kind');
    const targetId = rule ? rule.targetId : (product && (product.groupId || product.kindId));

    let allocatedCards = [];
    let kindLabel = '';

    if (targetType === 'group') {
      const grp = state.kami.groups.find(g => g.id === targetId && g.enabled);
      if (!grp) {
        return { ok: false, reason: '组合卡种未启用或不存在' };
      }
      const names = [];
      for (const sub of grp.items) {
        const res = allocateFromKind(state, sub.kindId, sub.count * (order.quantity || 1), order.orderNo, order.buyerNick);
        if (!res.ok) return res;
        allocatedCards.push(...res.cards);
        names.push(res.kindName);
      }
      grp.dispatchedCount = (grp.dispatchedCount || 0) + 1;
      kindLabel = grp.name;
    } else if (targetType === 'text') {
      const fixedContent = (rule && rule.fixedText) || '固定口令已发放';
      allocatedCards = [{ cardNo: fixedContent, cardPwd: '免密直享', kindName: '固定文本/网盘口令' }];
      kindLabel = '固定文本/网盘口令';
    } else {
      const res = allocateFromKind(state, targetId, order.quantity || 1, order.orderNo, order.buyerNick);
      if (!res.ok) return res;
      allocatedCards = res.cards;
      kindLabel = res.kindName;
    }

    const templateId = rule ? rule.templateId : 'TP-01';
    const tpl = state.kami.templates.find(t => t.id === templateId) || state.kami.templates[0];
    const cardNoJoined = allocatedCards.map(c => c.cardNo).join(' ; ');
    const cardPwdJoined = allocatedCards.map(c => c.cardPwd).join(' ; ');
    const cardSummary = allocatedCards.map(c => `${c.cardNo} / ${c.cardPwd}`).join(' ＋ ');

    let message = renderTemplate(tpl ? tpl.content : '{card_no} {card_pwd}', {
      card_no: cardNoJoined,
      card_pwd: cardPwdJoined,
      order_no: order.orderNo,
      item_title: product ? product.title : '',
      buyer_nick: order.buyerNick,
      price: order.amount
    });
    if (rule && rule.postscript) {
      message += `｜${rule.postscript}`;
    }
    if (rule && rule.statement) {
      message += `\n【发货声明】${rule.statement}`;
    }

    const latencyMs = Math.max(1, Date.now() - startMs);
    const stamp = nowIso();
    order.status = 'shipped';
    order.deliveredCard = cardSummary;
    order.deliveredMessage = message;
    order.latencyMs = latencyMs;
    order.shippedAt = stamp;

    if (rule) {
      rule.hitCount = (rule.hitCount || 0) + 1;
    }

    if (product) {
      product.sales = (product.sales || 0) + (order.quantity || 1);
      product.stock = Math.max(0, (product.stock || 1) - (order.quantity || 1));
      if (product.stock === 0 && (product.autoRestock || state.common.automation.restockOnSoldOut)) {
        const remaining = computeKindStats(state, product.kindId).unsold;
        if (remaining > 0) {
          product.stock = remaining;
        }
      }
    }

    if (shop) {
      shop.todayOrders = (shop.todayOrders || 0) + 1;
      shop.todayRevenue = Number(((shop.todayRevenue || 0) + Number(order.amount || 0)).toFixed(2));
    }

    const record = {
      id: nextId(state, 'RC'),
      orderNo: order.orderNo,
      buyerNick: order.buyerNick,
      productTitle: product ? product.title : '',
      kindName: kindLabel,
      cardSummary,
      trigger: triggerLabel || '付款自动发',
      latencyMs,
      status: 'delivered',
      createdAt: stamp
    };
    state.kami.records.unshift(record);

    return { ok: true, order, record, allocatedCards };
  }

  function parseBatchCards(rawText, kindId, existingStock) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    const existingMd5 = new Set(existingStock.map(s => s.md5));
    const batchMd5 = new Set();
    const added = [];
    const duplicates = [];

    for (const line of lines) {
      let cardNo = line;
      let cardPwd = '';
      const delimMatch = line.match(/^([^\s,|;\t]+)[\s,|;\t]+(.+)$/);
      if (delimMatch) {
        cardNo = delimMatch[1].trim();
        cardPwd = delimMatch[2].trim();
      }
      const md5 = fnv1aHex(`${kindId}:${cardNo}:${cardPwd}`);
      if (existingMd5.has(md5) || batchMd5.has(md5)) {
        duplicates.push({ cardNo, cardPwd, md5 });
        continue;
      }
      batchMd5.add(md5);
      added.push({ cardNo, cardPwd, md5 });
    }
    return { added, duplicates, totalInput: lines.length };
  }

  function matchAutoReply(state, message, shopId, scene, productId) {
    const text = String(message || '').trim();
    if (!text) return { matched: false };
    if (state.common.automation && state.common.automation.autoReplyEnabled === false) {
      return { matched: false, disabled: true };
    }

    for (const rule of state.common.autoReplies) {
      if (!rule.enabled) continue;
      if (rule.shopId && rule.shopId !== 'ALL' && shopId && rule.shopId !== shopId) continue;
      if (scene && rule.scene && rule.scene !== 'ALL' && rule.scene !== scene) continue;
      if (productId && rule.productId && rule.productId !== 'ALL' && rule.productId !== productId) continue;

      const tokens = String(rule.keyword || '')
        .split('|')
        .map(t => t.trim())
        .filter(Boolean);

      const hit = tokens.some(token => {
        if (rule.matchType === 'exact') return text === token;
        if (rule.matchType === 'regex') {
          try { return new RegExp(token, 'i').test(text); } catch (_) { return text.includes(token); }
        }
        return text.includes(token);
      });

      if (hit) {
        rule.hitCount = (rule.hitCount || 0) + 1;
        rule.lastHitAt = nowIso();
        return {
          matched: true,
          ruleId: rule.id,
          scene: rule.scene || 'consult',
          keyword: rule.keyword,
          reply: rule.reply
        };
      }
    }
    return { matched: false };
  }

  function getOverviewMetrics(state) {
    const totalRevenue = state.sales.shops.reduce((s, x) => s + Number(x.todayRevenue || 0), 0);
    const totalOrders = state.sales.orders.length;
    const deliveredOrders = state.sales.orders.filter(o => o.status === 'shipped' || o.status === 'completed').length;
    const unsoldCards = state.kami.stock.filter(s => s.status === 'unsold').length;
    const avgLatency = state.kami.records.length
      ? Math.round(state.kami.records.reduce((s, r) => s + (r.latencyMs || 100), 0) / state.kami.records.length)
      : 0;
    const pendingRefunds = state.sales.refunds.filter(r => r.status === 'pending').length;
    const xianyuShops = state.sales.shops.filter(s => (s.platform || 'xianyu') === 'xianyu').length;
    const taobaoShops = state.sales.shops.filter(s => s.platform === 'taobao').length;

    return {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalOrders,
      deliveredOrders,
      unsoldCards,
      avgLatency,
      pendingRefunds,
      xianyuShops,
      taobaoShops
    };
  }

  function syncSingleShopState(state, shop, payload = {}) {
    if (!shop) return { ok: false, error: '店铺不存在' };
    const platform = shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    shop.platform = platform;
    shop.online = true;
    shop.authStatus = 'authorized';
    shop.lastSyncAt = nowIso();
    shop.syncCount = (shop.syncCount || 0) + 1;

    if (payload.cookies) shop.cookies = String(payload.cookies);
    if (payload.mtopToken) shop.mtopToken = String(payload.mtopToken).slice(0, 16);
    if (payload.remoteProfile) {
      if (payload.remoteProfile.mtopToken) {
        shop.mtopToken = String(payload.remoteProfile.mtopToken).slice(0, 16);
      }
      if (payload.remoteProfile.nick) {
        shop.nick = String(payload.remoteProfile.nick);
      }
      if (payload.remoteProfile.accountNick) {
        shop.accountNick = String(payload.remoteProfile.accountNick);
      }
      if (payload.remoteProfile.memberId) {
        shop.memberId = String(payload.remoteProfile.memberId);
      }
      if (payload.remoteProfile.sellerId) {
        shop.sellerId = String(payload.remoteProfile.sellerId);
      }
      if (payload.remoteProfile.avatar) {
        shop.avatar = String(payload.remoteProfile.avatar);
      }
      if (payload.remoteProfile.ipLocation) {
        shop.ipLocation = String(payload.remoteProfile.ipLocation);
      }
      if (payload.remoteProfile.shopLevel) {
        shop.shopLevel = String(payload.remoteProfile.shopLevel);
      }
      if (payload.remoteProfile.creditText) {
        shop.creditText = String(payload.remoteProfile.creditText);
      }
      if (payload.remoteProfile.onSaleCount != null) {
        shop.onSaleCount = Number(payload.remoteProfile.onSaleCount);
      }
    }

    let syncedProducts = 0;
    let syncedOrders = 0;
    let syncedRefunds = 0;
    let autoDeliveredOrders = 0;
    const autoDeliveredList = [];

    const remoteItems = Array.isArray(payload.remoteItems) ? payload.remoteItems : [];
    for (const item of remoteItems) {
      const itemId = String(item.xianyuItemId || item.itemId || '');
      if (!itemId && !item.title) continue;
      let existing = state.sales.products.find(p => p.shopId === shop.id && (p.xianyuItemId === itemId || p.title === item.title));
      if (existing) {
        if (item.title) existing.title = String(item.title);
        if (itemId) existing.xianyuItemId = itemId;
        existing.price = Number(item.price || existing.price);
        if (item.originalPrice != null) existing.originalPrice = Number(item.originalPrice);
        existing.stock = Number(item.stock != null ? item.stock : existing.stock);
        if (item.sales != null) existing.sales = Number(item.sales);
        if (item.wantCnt != null) existing.wantCnt = Number(item.wantCnt);
        if (item.browseCnt != null) existing.browseCnt = Number(item.browseCnt);
        if (item.picUrl) existing.picUrl = String(item.picUrl);
        if (item.desc) existing.desc = String(item.desc);
        if (item.categoryId) existing.categoryId = String(item.categoryId);
        if (Array.isArray(item.tags) && item.tags.length) existing.tags = item.tags;
        if (item.kindId) existing.kindId = item.kindId;
        existing.online = item.online !== false;
        existing.platform = platform;
        syncedProducts++;
      } else {
        const defaultKind = state.kami.kinds[0];
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: itemId,
          shopId: shop.id,
          title: String(item.title || ''),
          price: Number(item.price || 0),
          originalPrice: Number(item.originalPrice || 0),
          stock: Number(item.stock || 0),
          kindId: item.kindId || (defaultKind ? defaultKind.id : ''),
          groupId: item.groupId || '',
          picUrl: String(item.picUrl || ''),
          desc: String(item.desc || item.title || ''),
          categoryId: String(item.categoryId || ''),
          tags: Array.isArray(item.tags) ? item.tags : [],
          wantCnt: Number(item.wantCnt || 0),
          browseCnt: Number(item.browseCnt || 0),
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: item.online !== false,
          sales: Number(item.sales || 0)
        };
        state.sales.products.unshift(prod);
        if (prod.kindId) {
          state.kami.consignRules.unshift({
            id: nextId(state, 'CS'),
            name: `${prod.title.slice(0, 12)}自动发`,
            productId: prod.id,
            targetType: 'kind',
            targetId: prod.kindId,
            templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
            trigger: 'paid',
            postscript: '',
            statement: '',
            enabled: true,
            hitCount: 0
          });
        }
        syncedProducts++;
      }
    }
    const shopProdCount = state.sales.products.filter(p => p.shopId === shop.id && p.online).length;
    if (!shop.onSaleCount || shopProdCount > shop.onSaleCount) {
      shop.onSaleCount = shopProdCount;
    }

    const remoteOrders = Array.isArray(payload.remoteOrders) ? payload.remoteOrders : [];
    for (const ro of remoteOrders) {
      if (!ro.orderNo) continue;
      const exists = state.sales.orders.find(o => o.orderNo === ro.orderNo);
      if (exists) continue;
      const currentShopProds = state.sales.products.filter(p => p.shopId === shop.id);
      const matchedProd = currentShopProds.find(p => p.xianyuItemId === ro.xianyuItemId || p.title === ro.itemTitle) || currentShopProds[0] || state.sales.products[0];
      const ord = {
        id: nextId(state, 'OD'),
        platform,
        orderNo: String(ro.orderNo),
        shopId: shop.id,
        productId: matchedProd ? matchedProd.id : '',
        buyerNick: String(ro.buyerNick || ''),
        amount: Number(ro.amount || (matchedProd ? matchedProd.price : 0)),
        quantity: Number(ro.quantity || 1),
        status: ro.status || 'pending_ship',
        deliveredCard: '',
        deliveredMessage: '',
        latencyMs: 0,
        createdAt: nowIso(),
        shippedAt: ''
      };
      state.sales.orders.unshift(ord);
      syncedOrders++;
      if (ord.status === 'pending_ship' && shop.autoDeliver) {
        const dRes = executeOrderAutoDelivery(state, ord.id, platform === 'taobao' ? '淘宝同步自动发' : '闲鱼同步自动发');
        if (dRes.ok) {
          autoDeliveredOrders++;
          autoDeliveredList.push({ shopId: shop.id, orderId: ord.id, orderNo: ord.orderNo, message: ord.deliveredMessage });
        }
      }
    }

    const remoteRefunds = Array.isArray(payload.remoteRefunds) ? payload.remoteRefunds : [];
    for (const rf of remoteRefunds) {
      if (!rf.refundNo) continue;
      const exists = state.sales.refunds.find(r => r.refundNo === rf.refundNo);
      if (exists) continue;
      const relatedOrder = state.sales.orders.find(o => o.orderNo === rf.orderNo);
      const autoAgree = Boolean(state.common.automation.autoAgreeUnshippedRefund && (!relatedOrder || relatedOrder.status === 'pending_ship'));
      const item = {
        id: nextId(state, 'RF'),
        refundNo: String(rf.refundNo),
        orderNo: String(rf.orderNo || ''),
        shopId: shop.id,
        buyerNick: String(rf.buyerNick || ''),
        amount: Number(rf.amount || 0),
        reason: String(rf.reason || '买家申请退款'),
        cardStatus: relatedOrder && relatedOrder.deliveredCard ? 'sold' : 'unsold',
        status: autoAgree ? 'agreed' : 'pending',
        createdAt: nowIso()
      };
      state.sales.refunds.unshift(item);
      syncedRefunds++;
    }

    state.common.automation.lastSyncAt = shop.lastSyncAt;
    return {
      ok: true,
      shop,
      syncedProducts,
      syncedOrders,
      syncedRefunds,
      autoDeliveredOrders,
      autoDeliveredList
    };
  }

  function dispatch(state, action, payload = {}) {
    switch (action) {
      case 'nav.set': {
        if (payload.section) state.meta.activeSection = payload.section;
        if (payload.view) state.meta.activeView = payload.view;
        return { ok: true, meta: state.meta };
      }

      case 'theme.toggle': {
        state.meta.theme = payload.theme || (state.meta.theme === 'dark' ? 'light' : 'dark');
        return { ok: true, theme: state.meta.theme };
      }

      // --- 销售管理：店铺 ---
      case 'shop.toggleOnline': {
        const s = state.sales.shops.find(x => x.id === payload.id);
        if (!s) return { ok: false, error: '店铺不存在' };
        s.online = !s.online;
        return { ok: true, shop: s };
      }
      case 'shop.toggleAutoDeliver': {
        const s = state.sales.shops.find(x => x.id === payload.id);
        if (!s) return { ok: false, error: '店铺不存在' };
        s.autoDeliver = !s.autoDeliver;
        return { ok: true, shop: s };
      }
      case 'shop.toggleAutoPolish': {
        const s = state.sales.shops.find(x => x.id === payload.id);
        if (!s) return { ok: false, error: '店铺不存在' };
        s.autoPolish = !s.autoPolish;
        return { ok: true, shop: s };
      }
      case 'shop.create': {
        const platform = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        const nick = String(payload.nick || (payload.remoteProfile && payload.remoteProfile.nick) || '').trim();
        const memberId = String(payload.memberId || (payload.remoteProfile && payload.remoteProfile.memberId) || '').trim();
        if (!nick && !memberId) {
          return { ok: false, error: '请输入店铺名称或卖家账号' };
        }
        const shop = {
          id: nextId(state, 'SH'),
          platform,
          nick: nick || memberId,
          memberId: memberId || nick,
          sellerId: String(payload.sellerId || '').trim(),
          authMode: payload.authMode || 'qr',
          authStatus: payload.authStatus || 'authorized',
          mtopToken: String(payload.mtopToken || '').slice(0, 16),
          cookies: String(payload.cookies || ''),
          appKey: String(payload.appKey || ''),
          appSecret: String(payload.appSecret || ''),
          lastSyncAt: nowIso(),
          syncCount: 1,
          online: true,
          autoDeliver: true,
          autoPolish: platform === 'xianyu',
          todayOrders: 0,
          todayRevenue: 0
        };
        state.sales.shops.push(shop);
        const syncRes = payload.autoSync === false
          ? { syncedProducts: 0, syncedOrders: 0, autoDeliveredOrders: 0 }
          : syncSingleShopState(state, shop, {
              cookies: payload.cookies,
              mtopToken: payload.mtopToken,
              remoteProfile: payload.remoteProfile,
              remoteItems: payload.remoteItems,
              remoteOrders: payload.remoteOrders
            });
        return { ok: true, shop, sync: syncRes };
      }
      case 'shop.authorizeQr': {
        const platform = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        const rp = payload.remoteProfile || {};
        const sellerId = String(payload.sellerId || rp.sellerId || '').trim();
        const nick = String(rp.nick || payload.nick || rp.accountNick || sellerId || '').trim();
        const memberId = String(rp.memberId || payload.memberId || rp.accountNick || sellerId || nick || '').trim();
        let shop = payload.shopId
          ? state.sales.shops.find(x => x.id === payload.shopId)
          : state.sales.shops.find(x =>
              x.platform === platform &&
              ((sellerId && (x.sellerId === sellerId || x.memberId === sellerId)) ||
               (memberId && (x.memberId === memberId || x.accountNick === memberId)) ||
               (nick && x.nick === nick))
            );
        const hasCookieAuth = Boolean(payload.cookies && String(payload.cookies).trim());
        if (!shop && !nick && !memberId && !hasCookieAuth) {
          return { ok: false, error: '未获取到有效的店铺账号信息' };
        }
        const fallbackName = nick || memberId || (platform === 'taobao' ? '淘宝已授权店铺' : '闲鱼已授权店铺');
        if (!shop) {
          shop = {
            id: nextId(state, 'SH'),
            platform,
            nick: fallbackName,
            accountNick: String(rp.accountNick || memberId || fallbackName),
            memberId: memberId || fallbackName,
            sellerId: sellerId,
            avatar: String(rp.avatar || ''),
            ipLocation: String(rp.ipLocation || ''),
            shopLevel: String(rp.shopLevel || ''),
            creditText: String(rp.creditText || ''),
            onSaleCount: Number(rp.onSaleCount || 0),
            authMode: payload.authMode || 'qr',
            authStatus: 'authorized',
            mtopToken: String(payload.mtopToken || '').slice(0, 16),
            cookies: String(payload.cookies || ''),
            appKey: String(payload.appKey || ''),
            appSecret: String(payload.appSecret || ''),
            lastSyncAt: nowIso(),
            syncCount: 0,
            online: true,
            autoDeliver: true,
            autoPolish: platform === 'xianyu',
            todayOrders: 0,
            todayRevenue: 0
          };
          state.sales.shops.push(shop);
        } else {
          shop.platform = platform;
          if (nick) shop.nick = nick;
          if (memberId) shop.memberId = memberId;
          if (sellerId) shop.sellerId = sellerId;
          if (payload.authMode) shop.authMode = payload.authMode;
          if (payload.cookies) shop.cookies = String(payload.cookies);
          if (payload.appKey) shop.appKey = String(payload.appKey);
          if (payload.appSecret) shop.appSecret = String(payload.appSecret);
        }
        const syncRes = syncSingleShopState(state, shop, {
          cookies: payload.cookies,
          mtopToken: payload.mtopToken,
          remoteProfile: payload.remoteProfile,
          remoteItems: payload.remoteItems,
          remoteOrders: payload.remoteOrders,
          remoteRefunds: payload.remoteRefunds
        });
        return { ok: true, shop, sync: syncRes };
      }
      case 'shop.update': {
        const s = state.sales.shops.find(x => x.id === payload.id);
        if (!s) return { ok: false, error: '店铺不存在' };
        if (payload.platform) s.platform = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        if (payload.nick != null) s.nick = String(payload.nick).trim() || s.nick;
        if (payload.memberId != null) s.memberId = String(payload.memberId).trim() || s.memberId;
        if (payload.sellerId != null) s.sellerId = String(payload.sellerId).trim();
        if (payload.cookies != null) s.cookies = String(payload.cookies).trim();
        if (payload.appKey != null) s.appKey = String(payload.appKey).trim();
        if (payload.appSecret != null) s.appSecret = String(payload.appSecret).trim();
        return { ok: true, shop: s };
      }
      case 'shop.sync': {
        if (!payload.id || payload.id === 'ALL') {
          const results = [];
          for (const s of state.sales.shops) {
            if (payload.platform && s.platform !== payload.platform) continue;
            results.push(syncSingleShopState(state, s, payload));
          }
          return {
            ok: true,
            syncedShops: results.length,
            syncedProducts: results.reduce((a, b) => a + (b.syncedProducts || 0), 0),
            syncedOrders: results.reduce((a, b) => a + (b.syncedOrders || 0), 0),
            syncedRefunds: results.reduce((a, b) => a + (b.syncedRefunds || 0), 0),
            autoDeliveredOrders: results.reduce((a, b) => a + (b.autoDeliveredOrders || 0), 0)
          };
        }
        const targetShop = state.sales.shops.find(x => x.id === payload.id);
        if (!targetShop) return { ok: false, error: '店铺不存在' };
        return syncSingleShopState(state, targetShop, payload);
      }
      case 'shop.delete': {
        state.sales.shops = state.sales.shops.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：商品 ---
      case 'product.toggleOnline': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false };
        p.online = !p.online;
        return { ok: true, product: p };
      }
      case 'product.togglePolish': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false };
        p.autoPolish = !p.autoPolish;
        return { ok: true, product: p };
      }
      case 'product.toggleRestock': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false };
        p.autoRestock = !p.autoRestock;
        return { ok: true, product: p };
      }
      case 'product.create': {
        const shop = state.sales.shops.find(s => s.id === payload.shopId) || state.sales.shops[0];
        const platform = payload.platform || (shop && shop.platform) || 'xianyu';
        const title = String(payload.title || '').trim();
        if (!title) return { ok: false, error: '请输入商品标题' };
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: String(payload.xianyuItemId || '').trim(),
          shopId: (shop && shop.id) || String(payload.shopId || ''),
          title,
          price: Number(payload.price || 0),
          originalPrice: Number(payload.originalPrice || 0),
          stock: Number(payload.stock || 0),
          kindId: payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id) || '',
          groupId: payload.groupId || '',
          picUrl: String(payload.picUrl || '').trim(),
          desc: String(payload.desc || title).trim(),
          categoryId: String(payload.categoryId || '').trim(),
          tags: Array.isArray(payload.tags) ? payload.tags : [],
          wantCnt: Number(payload.wantCnt || 0),
          browseCnt: Number(payload.browseCnt || 0),
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: true,
          sales: 0
        };
        state.sales.products.unshift(prod);
        if (prod.kindId) {
          state.kami.consignRules.unshift({
            id: nextId(state, 'CS'),
            name: `${prod.title.slice(0, 12)}自动发`,
            productId: prod.id,
            targetType: 'kind',
            targetId: prod.kindId,
            templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
            trigger: 'paid',
            postscript: '',
            statement: '',
            enabled: true,
            hitCount: 0
          });
        }
        return { ok: true, product: prod };
      }
      case 'product.update': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false, error: '商品不存在' };
        if (payload.title != null && String(payload.title).trim()) p.title = String(payload.title).trim();
        if (payload.xianyuItemId != null) p.xianyuItemId = String(payload.xianyuItemId).trim();
        if (payload.price != null) p.price = Number(payload.price);
        if (payload.originalPrice != null) p.originalPrice = Number(payload.originalPrice);
        if (payload.stock != null) p.stock = Number(payload.stock);
        if (payload.shopId != null) p.shopId = String(payload.shopId);
        if (payload.picUrl != null) p.picUrl = String(payload.picUrl).trim();
        if (payload.desc != null) p.desc = String(payload.desc).trim();
        if (payload.categoryId != null) p.categoryId = String(payload.categoryId).trim();
        if (payload.online != null) p.online = Boolean(payload.online);
        if (payload.kindId != null) {
          p.kindId = String(payload.kindId);
          if (p.kindId) {
            let rule = state.kami.consignRules.find(r => r.productId === p.id);
            if (rule) {
              rule.targetType = 'kind';
              rule.targetId = p.kindId;
              rule.enabled = true;
            } else {
              state.kami.consignRules.unshift({
                id: nextId(state, 'CS'),
                name: `${p.title.slice(0, 12)}自动发`,
                productId: p.id,
                targetType: 'kind',
                targetId: p.kindId,
                templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
                trigger: 'paid',
                postscript: '',
                statement: '',
                enabled: true,
                hitCount: 0
              });
            }
          }
        }
        return { ok: true, product: p };
      }
      case 'product.batchAction': {
        const ids = Array.isArray(payload.ids) && payload.ids.length
          ? payload.ids
          : state.sales.products.map(p => p.id);
        const targets = state.sales.products.filter(p => ids.includes(p.id));
        const batchType = payload.batchType || 'polish';
        let affected = 0;
        const stamp = nowIso();
        if (batchType === 'delete') {
          const before = state.sales.products.length;
          state.sales.products = state.sales.products.filter(p => !ids.includes(p.id));
          return { ok: true, affected: before - state.sales.products.length };
        }
        for (const p of targets) {
          if (batchType === 'online') { p.online = true; affected++; }
          else if (batchType === 'offline') { p.online = false; affected++; }
          else if (batchType === 'polish') { p.lastPolishedAt = stamp; state.common.automation.lastPolishedAt = stamp; affected++; }
          else if (batchType === 'bindKind' && payload.kindId != null) {
            dispatch(state, 'product.bindKind', { id: p.id, kindId: payload.kindId });
            affected++;
          } else if (batchType === 'adjustPrice' && payload.value != null) {
            p.price = Math.max(0.01, Number(payload.value));
            affected++;
          } else if (batchType === 'adjustStock' && payload.value != null) {
            p.stock = Math.max(0, Number(payload.value));
            affected++;
          } else if (batchType === 'applyTemplate' && payload.templateId) {
            const tpl = state.kami.templates.find(t => t.id === payload.templateId);
            if (tpl) {
              p.desc = tpl.content;
              affected++;
            }
          }
        }
        return { ok: true, batchType, affected };
      }
      case 'product.bindKind': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false, error: '商品不存在' };
        p.kindId = String(payload.kindId || '');
        if (p.kindId) {
          let rule = state.kami.consignRules.find(r => r.productId === p.id);
          if (rule) {
            rule.targetType = 'kind';
            rule.targetId = p.kindId;
            rule.enabled = true;
          } else {
            state.kami.consignRules.unshift({
              id: nextId(state, 'CS'),
              name: `${p.title.slice(0, 12)}自动发`,
              productId: p.id,
              targetType: 'kind',
              targetId: p.kindId,
              templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
              trigger: 'paid',
              postscript: '',
              enabled: true,
              hitCount: 0
            });
          }
        }
        return { ok: true, product: p };
      }
      case 'product.polishOne': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false, error: '商品不存在' };
        p.lastPolishedAt = nowIso();
        state.common.automation.lastPolishedAt = p.lastPolishedAt;
        return { ok: true, product: p, lastPolishedAt: p.lastPolishedAt };
      }
      case 'product.delete': {
        state.sales.products = state.sales.products.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：订单与自动发货 ---
      case 'order.create': {
        const product = state.sales.products.find(p => p.id === payload.productId) || state.sales.products[0];
        const shop = state.sales.shops.find(s => s.id === (product ? product.shopId : payload.shopId)) || state.sales.shops[0];
        const platform = payload.platform || (shop && shop.platform) || (product && product.platform) || 'xianyu';
        const prefix = platform === 'taobao' ? 'TB' : 'XY';
        const orderNo = String(payload.orderNo || `${prefix}${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}${String(state.meta.seq).slice(-2)}`).trim();
        const order = {
          id: nextId(state, 'OD'),
          platform,
          orderNo,
          shopId: shop ? shop.id : String(payload.shopId || ''),
          productId: product ? product.id : String(payload.productId || ''),
          buyerNick: String(payload.buyerNick || '').trim(),
          amount: Number(payload.amount != null ? payload.amount : (product ? product.price : 0)),
          quantity: Number(payload.quantity || 1),
          status: 'pending_ship',
          deliveredCard: '',
          deliveredMessage: '',
          latencyMs: 0,
          createdAt: nowIso(),
          shippedAt: ''
        };
        state.sales.orders.unshift(order);

        if (!shop || shop.autoDeliver) {
          const deliveryRes = executeOrderAutoDelivery(state, order.id, platform === 'taobao' ? '淘宝付款自动发' : '闲鱼付款自动发');
          return { ok: true, order, autoDelivery: deliveryRes };
        }
        return { ok: true, order, autoDelivery: { ok: false, reason: '店铺自动发货未开启' } };
      }

      case 'order.deliverManual': {
        return executeOrderAutoDelivery(state, payload.id, '手动秒发');
      }

      case 'order.resendMessage': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order || !order.deliveredCard) return { ok: false, error: '无已发卡密可补发' };
        order.shippedAt = nowIso();
        return { ok: true, order, message: order.deliveredMessage };
      }
      case 'order.updateRemark': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        if (payload.sellerRemark != null) order.sellerRemark = String(payload.sellerRemark).trim();
        if (payload.amount != null && !Number.isNaN(Number(payload.amount))) {
          order.amount = Number(payload.amount);
        }
        return { ok: true, order };
      }
      case 'order.complete': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        order.status = 'completed';
        order.completedAt = nowIso();
        return { ok: true, order };
      }

      // --- 销售管理：售后与退卡回库 ---
      case 'refund.create': {
        const rf = {
          id: nextId(state, 'RF'),
          refundNo: String(payload.refundNo || `RF${Date.now()}`).trim(),
          orderNo: String(payload.orderNo || '').trim(),
          shopId: String(payload.shopId || ''),
          buyerNick: String(payload.buyerNick || '').trim(),
          amount: Number(payload.amount || 0),
          reason: String(payload.reason || '').trim(),
          cardStatus: 'sold',
          status: 'pending',
          createdAt: nowIso()
        };
        state.sales.refunds.unshift(rf);
        return { ok: true, refund: rf };
      }
      case 'refund.agreeAndReturnCard': {
        const rf = state.sales.refunds.find(r => r.id === payload.id);
        if (!rf) return { ok: false, error: '售后单不存在' };
        rf.status = 'agreed';
        rf.cardStatus = 'returned';

        const relatedStock = state.kami.stock.filter(s => s.orderNo === rf.orderNo);
        for (const st of relatedStock) {
          st.status = 'unsold';
          st.orderNo = '';
          st.buyerNick = '';
          st.soldAt = '';
          st.priority = 1;
        }
        const relatedOrder = state.sales.orders.find(o => o.orderNo === rf.orderNo);
        if (relatedOrder) {
          relatedOrder.status = 'refunded';
        }
        return { ok: true, refund: rf, returnedCards: relatedStock.length };
      }

      case 'refund.reject': {
        const rf = state.sales.refunds.find(r => r.id === payload.id);
        if (!rf) return { ok: false, error: '售后单不存在' };
        rf.status = 'rejected';
        return { ok: true, refund: rf };
      }

      // --- 卡密仓库：卡种 ---
      case 'kami.kind.create': {
        const kind = {
          id: nextId(state, 'KD'),
          name: String(payload.name || '新卡种').trim(),
          type: payload.type || 'fixed',
          category: String(payload.category || '默认分类').trim(),
          cost: Number(payload.cost || 0)
        };
        state.kami.kinds.push(kind);
        return { ok: true, kind };
      }
      case 'kami.kind.delete': {
        state.kami.kinds = state.kami.kinds.filter(k => k.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：库存与批量导卡 ---
      case 'kami.stock.import': {
        const kindId = payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id) || 'KD-01';
        const parsed = parseBatchCards(payload.rawText, kindId, state.kami.stock);
        const stamp = nowIso();
        const inserted = parsed.added.map(item => ({
          id: nextId(state, 'ST'),
          kindId,
          cardNo: item.cardNo,
          cardPwd: item.cardPwd,
          status: 'unsold',
          priority: Number(payload.priority || 0),
          usedCount: 0,
          orderNo: '',
          buyerNick: '',
          createdAt: stamp,
          soldAt: '',
          md5: item.md5
        }));
        state.kami.stock.unshift(...inserted);
        return {
          ok: true,
          importedCount: inserted.length,
          duplicateCount: parsed.duplicates.length,
          totalInput: parsed.totalInput
        };
      }

      case 'kami.stock.togglePriority': {
        const st = state.kami.stock.find(s => s.id === payload.id);
        if (!st) return { ok: false };
        st.priority = st.priority ? 0 : 1;
        return { ok: true, stock: st };
      }
      case 'kami.stock.toggleStatus': {
        const st = state.kami.stock.find(s => s.id === payload.id);
        if (!st) return { ok: false };
        st.status = st.status === 'unsold' ? 'sold' : 'unsold';
        if (st.status === 'unsold') {
          st.orderNo = '';
          st.buyerNick = '';
          st.soldAt = '';
        } else {
          st.soldAt = nowIso();
        }
        return { ok: true, stock: st };
      }
      case 'kami.stock.take': {
        const kindId = payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id);
        const count = Math.max(1, Number(payload.count || 1));
        const buyerNick = String(payload.buyerNick || '手动提取').trim();
        const takeOrderNo = `TAKE-${Date.now().toString().slice(-8)}`;
        const res = allocateFromKind(state, kindId, count, takeOrderNo, buyerNick);
        if (!res.ok) return res;
        const cardSummary = res.cards.map(c => `${c.cardNo}${c.cardPwd ? ' ' + c.cardPwd : ''}`).join('\n');
        const rec = {
          id: nextId(state, 'RC'),
          orderNo: takeOrderNo,
          buyerNick,
          productTitle: String(payload.remark || '手动提卡出库'),
          kindName: res.kindName,
          cardSummary: res.cards.map(c => `${c.cardNo} / ${c.cardPwd}`).join(' ＋ '),
          trigger: '手动提卡',
          latencyMs: 1,
          status: 'delivered',
          createdAt: nowIso()
        };
        state.kami.records.unshift(rec);
        return { ok: true, cards: res.cards, text: cardSummary, record: rec };
      }

      case 'kami.stock.recycle': {
        const idx = state.kami.stock.findIndex(s => s.id === payload.id);
        if (idx === -1) return { ok: false };
        const [removed] = state.kami.stock.splice(idx, 1);
        state.kami.recycle.unshift({
          id: nextId(state, 'RY'),
          origStockId: removed.id,
          kindId: removed.kindId,
          cardNo: removed.cardNo,
          cardPwd: removed.cardPwd,
          reason: payload.reason || '手动移入回收站',
          deletedAt: nowIso()
        });
        return { ok: true };
      }

      // --- 卡密仓库：自动发货规则 ---
      case 'kami.consign.create': {
        const rule = {
          id: nextId(state, 'CS'),
          name: String(payload.name || '新建自动发货规则').trim(),
          productId: payload.productId || (state.sales.products[0] && state.sales.products[0].id),
          targetType: payload.targetType || 'kind',
          targetId: payload.targetId || (state.kami.kinds[0] && state.kami.kinds[0].id),
          fixedText: String(payload.fixedText || '').trim(),
          templateId: payload.templateId || 'TP-01',
          trigger: payload.trigger || 'paid',
          postscript: String(payload.postscript || '').trim(),
          statement: String(payload.statement || '').trim(),
          enabled: true,
          hitCount: 0
        };
        state.kami.consignRules.unshift(rule);
        return { ok: true, rule };
      }
      case 'kami.consign.update': {
        const r = state.kami.consignRules.find(x => x.id === payload.id);
        if (!r) return { ok: false, error: '发货规则不存在' };
        if (payload.name != null) r.name = String(payload.name).trim() || r.name;
        if (payload.productId != null) r.productId = payload.productId;
        if (payload.targetType != null) r.targetType = payload.targetType;
        if (payload.targetId != null) r.targetId = payload.targetId;
        if (payload.fixedText != null) r.fixedText = String(payload.fixedText).trim();
        if (payload.templateId != null) r.templateId = payload.templateId;
        if (payload.trigger != null) r.trigger = payload.trigger;
        if (payload.postscript != null) r.postscript = String(payload.postscript).trim();
        if (payload.statement != null) r.statement = String(payload.statement).trim();
        return { ok: true, rule: r };
      }

      case 'kami.consign.toggle': {
        const r = state.kami.consignRules.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }

      case 'kami.consign.delete': {
        state.kami.consignRules = state.kami.consignRules.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：组合卡种 ---
      case 'kami.group.create': {
        const grp = {
          id: nextId(state, 'GP'),
          name: String(payload.name || '新组合卡种').trim(),
          items: Array.isArray(payload.items) && payload.items.length
            ? payload.items
            : state.kami.kinds.slice(0, 2).map(k => ({ kindId: k.id, count: 1 })),
          dispatchedCount: 0,
          enabled: true
        };
        state.kami.groups.push(grp);
        return { ok: true, group: grp };
      }

      case 'kami.group.toggle': {
        const g = state.kami.groups.find(x => x.id === payload.id);
        if (!g) return { ok: false };
        g.enabled = !g.enabled;
        return { ok: true, group: g };
      }

      case 'kami.group.delete': {
        state.kami.groups = state.kami.groups.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：消息模板 ---
      case 'kami.template.create': {
        const tplType = payload.type || 'message';
        if (payload.isDefault) {
          state.kami.templates.forEach(t => {
            if ((t.type || 'message') === tplType) t.isDefault = false;
          });
        }
        const tpl = {
          id: nextId(state, 'TP'),
          type: tplType,
          name: String(payload.name || '新消息模板').trim(),
          content: String(payload.content || '订单 {order_no}｜卡号：{card_no}｜卡密：{card_pwd}').trim(),
          isDefault: Boolean(payload.isDefault),
          enabled: true
        };
        state.kami.templates.push(tpl);
        return { ok: true, template: tpl };
      }
      case 'kami.template.setDefault': {
        const target = state.kami.templates.find(x => x.id === payload.id);
        if (!target) return { ok: false };
        const tType = target.type || 'message';
        state.kami.templates.forEach(t => {
          if ((t.type || 'message') === tType) t.isDefault = (t.id === target.id);
        });
        return { ok: true, template: target };
      }

      case 'kami.template.delete': {
        state.kami.templates = state.kami.templates.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：回收站 ---
      case 'kami.recycle.restore': {
        const idx = state.kami.recycle.findIndex(r => r.id === payload.id);
        if (idx === -1) return { ok: false };
        const [item] = state.kami.recycle.splice(idx, 1);
        const restored = {
          id: item.origStockId || nextId(state, 'ST'),
          kindId: item.kindId,
          cardNo: item.cardNo,
          cardPwd: item.cardPwd,
          status: 'unsold',
          priority: 1,
          usedCount: 0,
          orderNo: '',
          buyerNick: '',
          createdAt: nowIso(),
          soldAt: '',
          md5: fnv1aHex(`${item.kindId}:${item.cardNo}:${item.cardPwd}`)
        };
        state.kami.stock.unshift(restored);
        return { ok: true, restored };
      }

      case 'kami.recycle.deletePermanent': {
        state.kami.recycle = state.kami.recycle.filter(r => r.id !== payload.id);
        return { ok: true };
      }

      // --- 常用功能：自动回复 ---
      case 'common.autoreply.create': {
        const rule = {
          id: nextId(state, 'AR'),
          scene: payload.scene || 'consult',
          keyword: String(payload.keyword || '').trim(),
          matchType: payload.matchType || 'contains',
          reply: String(payload.reply || '').trim(),
          shopId: payload.shopId || 'ALL',
          productId: payload.productId || 'ALL',
          hitCount: 0,
          enabled: true
        };
        state.common.autoReplies.unshift(rule);
        return { ok: true, rule };
      }
      case 'common.autoreply.importPresets': {
        const presets = [
          { scene: 'consult', keyword: '在吗|秒发吗|自动发货|多久发', matchType: 'contains', reply: '亲，本店商品24小时系统自动秒发！拍下付款后系统会在1秒内通过聊天窗口自动发送卡密/提取链接，无需等待人工客服~' },
          { scene: 'consult', keyword: '怎么用|教程|不会用|支持苹果吗|安卓', matchType: 'contains', reply: '亲，拍下自动发货附带完整图文使用说明，按提示操作即可正常激活使用，遇到任何问题随时留言~' },
          { scene: 'consult', keyword: '便宜|少点|刀|优惠|最低多少', matchType: 'contains', reply: '亲，小店已是全网底价跑量，支持24小时无人值守秒发，不议价哦，直接拍下即可秒出卡密~' },
          { scene: 'unpaid', keyword: '拍下未付款|待付款', matchType: 'contains', reply: '亲，看到您已拍下宝贝，付款后系统会自动为您秒发卡密到本聊天窗口哦~' },
          { scene: 'aftersale', keyword: '用不了|失效|报错|退|客服', matchType: 'contains', reply: '亲别着急，请发送一下您的报错截图或具体问题，店主看到后会第一时间为您核实处理或补发！' }
        ];
        let addedCount = 0;
        for (const p of presets) {
          const exists = state.common.autoReplies.some(r => r.keyword === p.keyword);
          if (!exists) {
            state.common.autoReplies.push({
              id: nextId(state, 'AR'),
              scene: p.scene,
              keyword: p.keyword,
              matchType: p.matchType,
              reply: p.reply,
              shopId: 'ALL',
              productId: 'ALL',
              hitCount: 0,
              enabled: true
            });
            addedCount++;
          }
        }
        return { ok: true, addedCount };
      }

      case 'common.autoreply.toggle': {
        const r = state.common.autoReplies.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }

      case 'common.autoreply.delete': {
        state.common.autoReplies = state.common.autoReplies.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      case 'common.autoreply.match': {
        return matchAutoReply(state, payload.message, payload.shopId, payload.scene, payload.productId);
      }

      // --- 常用功能：限购规则 ---
      case 'common.buylimit.create': {
        const rule = {
          id: nextId(state, 'BL'),
          productId: payload.productId || (state.sales.products[0] && state.sales.products[0].id),
          periodDays: Number(payload.periodDays || 7),
          maxQuantity: Number(payload.maxQuantity || 1),
          interceptedCount: 0,
          enabled: true
        };
        state.common.buyLimits.unshift(rule);
        return { ok: true, rule };
      }

      case 'common.buylimit.toggle': {
        const r = state.common.buyLimits.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }

      case 'common.buylimit.delete': {
        state.common.buyLimits = state.common.buyLimits.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 常用功能：黑名单 ---
      case 'common.blacklist.create': {
        const item = {
          id: nextId(state, 'BK'),
          buyerNick: String(payload.buyerNick || '').trim(),
          reason: String(payload.reason || '风控拉黑').trim(),
          interceptedCount: 0,
          createdAt: nowIso()
        };
        state.common.blacklist.unshift(item);
        return { ok: true, item };
      }

      case 'common.blacklist.delete': {
        state.common.blacklist = state.common.blacklist.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 常用功能：自动化任务与同步 ---
      case 'common.automation.toggle': {
        const key = payload.key;
        if (key in state.common.automation && typeof state.common.automation[key] === 'boolean') {
          state.common.automation[key] = !state.common.automation[key];
        }
        return { ok: true, automation: state.common.automation };
      }

      case 'common.automation.polishNow': {
        state.common.automation.lastPolishedAt = nowIso();
        const polishedCount = state.sales.products.filter(p => p.online && p.autoPolish).length;
        return { ok: true, polishedCount, lastPolishedAt: state.common.automation.lastPolishedAt };
      }

      case 'common.automation.syncUpdate': {
        state.common.automation.lastSyncAt = nowIso();
        if (payload.remoteVersion) {
          state.common.automation.latestRemoteVersion = payload.remoteVersion;
        }
        return { ok: true, automation: state.common.automation };
      }

      case 'state.replace': {
        if (payload.state && payload.state.sales && payload.state.kami && payload.state.common) {
          Object.assign(state, payload.state);
          return { ok: true };
        }
        return { ok: false, error: '无效状态结构' };
      }

      default:
        return { ok: false, error: `未知动作: ${action}` };
    }
  }

  function runSelfTest() {
    const testState = createInitialState();
    const kRes = dispatch(testState, 'kami.kind.create', {
      name: '标准固定卡种',
      type: 'fixed',
      category: '默认分类',
      cost: 10
    });
    const kindId = kRes.kind.id;
    const initialStock = testState.kami.stock.filter(s => s.status === 'unsold').length;

    // 1. Test batch import with deduplication
    const imp = dispatch(testState, 'kami.stock.import', {
      kindId,
      rawText: 'PLUS-NEW-001 PASS-001\nPLUS-NEW-002 PASS-002\nPLUS-NEW-001 PASS-001'
    });
    const afterImportStock = testState.kami.stock.filter(s => s.status === 'unsold').length;

    // 2. Create shop, product, consign rule, and test order auto-delivery
    const xyShopAuth = dispatch(testState, 'shop.authorizeQr', {
      platform: 'xianyu',
      nick: '闲鱼授权店铺',
      memberId: 'xy_auth_01',
      mtopToken: '4eee3e96017eb7d6',
      remoteItems: [{ xianyuItemId: '79800001', title: '闲鱼在售商品', price: 29.9, stock: 10, kindId }]
    });
    const prodId = testState.sales.products[0].id;
    const ord = dispatch(testState, 'order.create', {
      productId: prodId,
      buyerNick: 'buyer_01'
    });
    const ordInitialStatus = ord.order.status;

    // 3. Test blacklist interception
    dispatch(testState, 'common.blacklist.create', {
      buyerNick: 'risk_buyer_99',
      reason: '风控拦截'
    });
    const blk = dispatch(testState, 'order.create', {
      productId: prodId,
      buyerNick: 'risk_buyer_99'
    });

    // 4. Test auto-reply matching
    dispatch(testState, 'common.autoreply.create', {
      keyword: '在吗|秒发吗',
      reply: '24小时系统自动发卡'
    });
    const rep = dispatch(testState, 'common.autoreply.match', {
      message: '老板在吗，拍下秒发吗？'
    });

    // 5. Test refund card return
    const rfCreated = dispatch(testState, 'refund.create', {
      orderNo: ord.order.orderNo,
      buyerNick: 'buyer_01',
      amount: 29.9,
      reason: '退单退卡'
    });
    const ref = dispatch(testState, 'refund.agreeAndReturnCard', {
      id: rfCreated.refund.id
    });

    // 6. Test Taobao shop QR auth + remote item sync
    const tbShopAuth = dispatch(testState, 'shop.authorizeQr', {
      platform: 'taobao',
      nick: '淘宝授权店铺',
      memberId: 'tb_auth_02',
      mtopToken: 'f6cf1092706cc4dc',
      remoteItems: [{ xianyuItemId: '88200001', title: '淘宝在售商品', price: 39.9, stock: 20, kindId }]
    });

    const passed =
      createInitialState().sales.shops.length === 0 &&
      createInitialState().sales.orders.length === 0 &&
      createInitialState().kami.stock.length === 0 &&
      imp.ok &&
      imp.importedCount === 2 &&
      imp.duplicateCount === 1 &&
      afterImportStock === initialStock + 2 &&
      ord.ok &&
      ord.autoDelivery.ok &&
      ordInitialStatus === 'shipped' &&
      blk.ok &&
      blk.order.status === 'blocked' &&
      rep.matched === true &&
      ref.ok &&
      ref.returnedCards === 1 &&
      xyShopAuth.ok &&
      xyShopAuth.shop.platform === 'xianyu' &&
      xyShopAuth.sync.syncedProducts === 1 &&
      tbShopAuth.ok &&
      tbShopAuth.shop.platform === 'taobao' &&
      tbShopAuth.sync.syncedProducts === 1;

    return {
      passed,
      checks: {
        cleanInitialState: createInitialState().sales.shops.length === 0,
        batchImportDedup: imp.importedCount === 2 && imp.duplicateCount === 1,
        autoDeliveryShipped: ordInitialStatus === 'shipped',
        blacklistIntercepted: blk.order.status === 'blocked',
        autoReplyMatched: rep.matched === true,
        refundCardReturned: ref.returnedCards === 1 && ord.order.status === 'refunded',
        xianyuShopQrSync: xyShopAuth.ok && xyShopAuth.sync.syncedProducts === 1,
        taobaoShopQrSync: tbShopAuth.ok && tbShopAuth.sync.syncedProducts === 1
      }
    };
  }

  return {
    APP_NAME,
    APP_VERSION,
    fnv1aHex,
    nowIso,
    createInitialState,
    computeKindStats,
    renderTemplate,
    parseBatchCards,
    matchAutoReply,
    getOverviewMetrics,
    dispatch,
    runSelfTest
  };
});
