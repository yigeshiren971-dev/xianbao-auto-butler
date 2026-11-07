(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XianBaoEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_VERSION = '1.1.0';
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
    const shops = [
      {
        id: 'SH-01',
        platform: 'xianyu',
        nick: '极客数码馆',
        memberId: 'xy_geek_881',
        sellerId: '22159088101',
        authMode: 'qr',
        authStatus: 'authorized',
        mtopToken: '4eee3e96017eb7d6',
        cookies: '',
        appKey: '',
        appSecret: '',
        lastSyncAt: '2026-11-08 10:25:00',
        syncCount: 14,
        online: true,
        autoDeliver: true,
        autoPolish: true,
        todayOrders: 42,
        todayRevenue: 1685.0
      },
      {
        id: 'SH-02',
        platform: 'xianyu',
        nick: '云端软件工坊',
        memberId: 'xy_cloud_209',
        sellerId: '22159088209',
        authMode: 'qr',
        authStatus: 'authorized',
        mtopToken: '9a8b7c6d5e4f3a2b',
        cookies: '',
        appKey: '',
        appSecret: '',
        lastSyncAt: '2026-11-08 10:24:00',
        syncCount: 9,
        online: true,
        autoDeliver: true,
        autoPolish: true,
        todayOrders: 29,
        todayRevenue: 1120.5
      },
      {
        id: 'SH-03',
        platform: 'taobao',
        nick: '极客点卡淘宝专营店',
        memberId: 'tb_game_512',
        sellerId: '3891024512',
        authMode: 'qr',
        authStatus: 'authorized',
        mtopToken: 'f6cf1092706cc4dc',
        cookies: '',
        appKey: '',
        appSecret: '',
        lastSyncAt: '2026-11-08 10:26:00',
        syncCount: 11,
        online: true,
        autoDeliver: true,
        autoPolish: false,
        todayOrders: 18,
        todayRevenue: 940.0
      }
    ];

    const kinds = [
      { id: 'KD-01', name: 'Plus 会员月卡激活码', type: 'fixed', category: '会员订阅', cost: 12.5 },
      { id: 'KD-02', name: 'Steam 国区 50 元充值卡', type: 'fixed', category: '游戏充值', cost: 43.0 },
      { id: 'KD-03', name: 'Mac 效率工具合集网盘', type: 'cycle', category: '网盘资源', cost: 0.5 },
      { id: 'KD-04', name: '赠送：7天加速体验卡', type: 'fixed', category: '赠品卡密', cost: 1.0 }
    ];

    const rawStock = [
      { id: 'ST-1001', kindId: 'KD-01', cardNo: 'PLUS-2026-8801', cardPwd: 'K9M2-P4X1-99A0', status: 'unsold', priority: 1, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:00:00', soldAt: '' },
      { id: 'ST-1002', kindId: 'KD-01', cardNo: 'PLUS-2026-8802', cardPwd: 'L3N8-Q7V2-10B4', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:00:00', soldAt: '' },
      { id: 'ST-1003', kindId: 'KD-01', cardNo: 'PLUS-2026-8803', cardPwd: 'W5R1-Z8C9-44D7', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:00:00', soldAt: '' },
      { id: 'ST-1004', kindId: 'KD-01', cardNo: 'PLUS-2026-8804', cardPwd: 'H2J6-M9T4-77E2', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:00:00', soldAt: '' },
      { id: 'ST-1005', kindId: 'KD-01', cardNo: 'PLUS-2026-8799', cardPwd: 'A1B2-C3D4-55F8', status: 'sold', priority: 0, orderNo: 'XY20261108091201', buyerNick: 'tb_user_9012', createdAt: '2026-11-07 20:00:00', soldAt: '2026-11-08 09:12:02' },
      { id: 'ST-2001', kindId: 'KD-02', cardNo: 'STM50-9920-1101', cardPwd: 'XC99-1120-PL88', status: 'unsold', priority: 1, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:10:00', soldAt: '' },
      { id: 'ST-2002', kindId: 'KD-02', cardNo: 'STM50-9920-1102', cardPwd: 'XC99-1120-PL89', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:10:00', soldAt: '' },
      { id: 'ST-2003', kindId: 'KD-02', cardNo: 'STM50-9920-1103', cardPwd: 'XC99-1120-PL90', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:10:00', soldAt: '' },
      { id: 'ST-2004', kindId: 'KD-02', cardNo: 'STM50-9920-1098', cardPwd: 'XC99-1120-PL70', status: 'sold', priority: 0, orderNo: 'XY20261108093045', buyerNick: '风起青萍_88', createdAt: '2026-11-07 21:00:00', soldAt: '2026-11-08 09:30:46' },
      { id: 'ST-3001', kindId: 'KD-03', cardNo: 'https://pan.baidu.com/s/1xBaoMacSuite', cardPwd: '提取码: xb99', status: 'unsold', priority: 1, usedCount: 64, orderNo: '', buyerNick: '', createdAt: '2026-11-01 10:00:00', soldAt: '' },
      { id: 'ST-4001', kindId: 'KD-04', cardNo: 'GIFT-7D-001', cardPwd: 'GF7-8821', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:20:00', soldAt: '' },
      { id: 'ST-4002', kindId: 'KD-04', cardNo: 'GIFT-7D-002', cardPwd: 'GF7-8822', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:20:00', soldAt: '' },
      { id: 'ST-4003', kindId: 'KD-04', cardNo: 'GIFT-7D-003', cardPwd: 'GF7-8823', status: 'unsold', priority: 0, orderNo: '', buyerNick: '', createdAt: '2026-11-08 08:20:00', soldAt: '' }
    ].map(item => ({
      ...item,
      usedCount: item.usedCount || 0,
      md5: fnv1aHex(`${item.kindId}:${item.cardNo}:${item.cardPwd}`)
    }));

    const groups = [
      {
        id: 'GP-01',
        name: 'Plus月卡 + 7天加速赠品包',
        items: [
          { kindId: 'KD-01', count: 1 },
          { kindId: 'KD-04', count: 1 }
        ],
        dispatchedCount: 19,
        enabled: true
      }
    ];

    const templates = [
      {
        id: 'TP-01',
        name: '标准卡密即时交付',
        content: '订单 {order_no} 已发货｜商品：{item_title}｜卡号：{card_no}｜卡密：{card_pwd}',
        isDefault: true,
        enabled: true
      },
      {
        id: 'TP-02',
        name: '网盘自动交付模板',
        content: '您的资源 {item_title} 已就绪｜链接：{card_no}｜{card_pwd}',
        isDefault: false,
        enabled: true
      }
    ];

    const products = [
      { id: 'PD-101', platform: 'xianyu', xianyuItemId: '79812039102', shopId: 'SH-01', title: 'Plus 会员月卡 官方直充秒发', price: 29.9, stock: 120, kindId: 'KD-01', autoPolish: true, autoRestock: true, online: true, sales: 318 },
      { id: 'PD-102', platform: 'taobao', xianyuItemId: '88291039558', shopId: 'SH-03', title: 'Steam 50元充值卡 国区自动发卡', price: 48.5, stock: 45, kindId: 'KD-02', autoPolish: true, autoRestock: true, online: true, sales: 142 },
      { id: 'PD-103', platform: 'xianyu', xianyuItemId: '79812040119', shopId: 'SH-02', title: 'Mac 设计师效率工具全集 24h自动发', price: 9.9, stock: 999, kindId: 'KD-03', autoPolish: true, autoRestock: true, online: true, sales: 640 },
      { id: 'PD-104', platform: 'xianyu', xianyuItemId: '79812040882', shopId: 'SH-01', title: 'Plus 月卡豪華礼包（含7天加速卡）', price: 32.9, stock: 30, kindId: 'KD-01', groupId: 'GP-01', autoPolish: false, autoRestock: true, online: true, sales: 54 }
    ];

    const consignRules = [
      { id: 'CS-01', name: 'Plus月卡付款秒发', productId: 'PD-101', targetType: 'kind', targetId: 'KD-01', templateId: 'TP-01', trigger: 'paid', postscript: '官方质保30天', enabled: true, hitCount: 318 },
      { id: 'CS-02', name: 'Steam充值卡秒发', productId: 'PD-102', targetType: 'kind', targetId: 'KD-02', templateId: 'TP-01', trigger: 'paid', postscript: '激活后不可退换', enabled: true, hitCount: 142 },
      { id: 'CS-03', name: 'Mac工具包循环发卡', productId: 'PD-103', targetType: 'kind', targetId: 'KD-03', templateId: 'TP-02', trigger: 'paid', postscript: '永久有效', enabled: true, hitCount: 640 },
      { id: 'CS-04', name: 'Plus豪华组合包自动发', productId: 'PD-104', targetType: 'group', targetId: 'GP-01', templateId: 'TP-01', trigger: 'paid', postscript: '内含双卡密', enabled: true, hitCount: 54 }
    ];

    const orders = [
      { id: 'OD-01', platform: 'xianyu', orderNo: 'XY20261108091201', shopId: 'SH-01', productId: 'PD-101', buyerNick: 'tb_user_9012', amount: 29.9, quantity: 1, status: 'shipped', deliveredCard: 'PLUS-2026-8799 / A1B2-C3D4-55F8', deliveredMessage: '订单 XY20261108091201 已发货｜商品：Plus 会员月卡 官方直充秒发｜卡号：PLUS-2026-8799｜卡密：A1B2-C3D4-55F8', latencyMs: 142, createdAt: '2026-11-08 09:12:01', shippedAt: '2026-11-08 09:12:02' },
      { id: 'OD-02', platform: 'taobao', orderNo: 'TB20261108093045', shopId: 'SH-03', productId: 'PD-102', buyerNick: '风起青萍_88', amount: 48.5, quantity: 1, status: 'completed', deliveredCard: 'STM50-9920-1098 / XC99-1120-PL70', deliveredMessage: '订单 TB20261108093045 已发货｜商品：Steam 50元充值卡 国区自动发卡｜卡号：STM50-9920-1098｜卡密：XC99-1120-PL70', latencyMs: 118, createdAt: '2026-11-08 09:30:45', shippedAt: '2026-11-08 09:30:46' },
      { id: 'OD-03', platform: 'xianyu', orderNo: 'XY20261108100412', shopId: 'SH-02', productId: 'PD-103', buyerNick: '设计师阿泽', amount: 9.9, quantity: 1, status: 'shipped', deliveredCard: 'https://pan.baidu.com/s/1xBaoMacSuite / 提取码: xb99', deliveredMessage: '您的资源 Mac 设计师效率工具全集 24h自动发 已就绪｜链接：https://pan.baidu.com/s/1xBaoMacSuite｜提取码: xb99', latencyMs: 95, createdAt: '2026-11-08 10:04:12', shippedAt: '2026-11-08 10:04:12' },
      { id: 'OD-04', platform: 'xianyu', orderNo: 'XY20261108101530', shopId: 'SH-01', productId: 'PD-101', buyerNick: '柠檬不酸_07', amount: 29.9, quantity: 1, status: 'pending_ship', deliveredCard: '', deliveredMessage: '', latencyMs: 0, createdAt: '2026-11-08 10:15:30', shippedAt: '' }
    ];

    const refunds = [
      { id: 'RF-01', refundNo: 'RF2026110801', orderNo: 'XY20261108091201', shopId: 'SH-01', buyerNick: 'tb_user_9012', amount: 29.9, reason: '拍错规格重新拍', cardStatus: 'sold', status: 'pending', createdAt: '2026-11-08 10:20:00' }
    ];

    const records = [
      { id: 'RC-01', orderNo: 'XY20261108091201', buyerNick: 'tb_user_9012', productTitle: 'Plus 会员月卡 官方直充秒发', kindName: 'Plus 会员月卡激活码', cardSummary: 'PLUS-2026-8799 / A1B2-C3D4-55F8', trigger: '付款自动发', latencyMs: 142, status: 'delivered', createdAt: '2026-11-08 09:12:02' },
      { id: 'RC-02', orderNo: 'XY20261108093045', buyerNick: '风起青萍_88', productTitle: 'Steam 50元充值卡 国区自动发卡', kindName: 'Steam 国区 50 元充值卡', cardSummary: 'STM50-9920-1098 / XC99-1120-PL70', trigger: '付款自动发', latencyMs: 118, status: 'delivered', createdAt: '2026-11-08 09:30:46' },
      { id: 'RC-03', orderNo: 'XY20261108100412', buyerNick: '设计师阿泽', productTitle: 'Mac 设计师效率工具全集 24h自动发', kindName: 'Mac 效率工具合集网盘', cardSummary: 'https://pan.baidu.com/s/1xBaoMacSuite / 提取码: xb99', trigger: '付款自动发', latencyMs: 95, status: 'delivered', createdAt: '2026-11-08 10:04:12' }
    ];

    const recycle = [
      { id: 'RY-01', origStockId: 'ST-0991', kindId: 'KD-01', cardNo: 'PLUS-2026-8701', cardPwd: 'OLD9-1102-XX01', reason: '售后退回待核验', deletedAt: '2026-11-07 18:40:00' }
    ];

    const autoReplies = [
      { id: 'AR-01', keyword: '在吗|有货吗|秒发吗', matchType: 'contains', reply: '全店24小时系统值守，拍下付款后1秒内在聊天框自动发卡。', shopId: 'ALL', hitCount: 412, enabled: true },
      { id: 'AR-02', keyword: '怎么用|激活|教程', matchType: 'contains', reply: '打开官网个人中心 -> 兑换码中心 -> 输入发给您的卡密即可立即激活。', shopId: 'SH-01', hitCount: 185, enabled: true },
      { id: 'AR-03', keyword: '最低多少|能刀吗', matchType: 'contains', reply: '实价标售，系统自动发卡，不议价。', shopId: 'ALL', hitCount: 96, enabled: true }
    ];

    const buyLimits = [
      { id: 'BL-01', productId: 'PD-101', periodDays: 7, maxQuantity: 3, interceptedCount: 5, enabled: true },
      { id: 'BL-02', productId: 'PD-102', periodDays: 1, maxQuantity: 2, interceptedCount: 2, enabled: true }
    ];

    const blacklist = [
      { id: 'BK-01', buyerNick: '恶意白嫖客_99', reason: '恶意仅退款套取卡密', interceptedCount: 4, createdAt: '2026-11-02 14:20:00' },
      { id: 'BK-02', buyerNick: '同行扫货号_12', reason: '高频异常拍单未付款', interceptedCount: 9, createdAt: '2026-11-05 11:05:00' }
    ];

    const automation = {
      autoPolishCron: '09:00',
      autoPolishEnabled: true,
      lastPolishedAt: '2026-11-08 09:00:00',
      restockOnSoldOut: true,
      autoAgreeUnshippedRefund: true,
      blockRiskBuyerDelivery: true,
      githubRepo: 'yigeshiren971-dev/xianbao-auto-butler',
      updateChannel: 'stable',
      currentVersion: APP_VERSION,
      latestRemoteVersion: APP_VERSION,
      lastSyncAt: '2026-11-08 10:30:00'
    };

    return {
      meta: {
        appName: APP_NAME,
        version: APP_VERSION,
        theme: 'dark',
        activeSection: 'sales',
        activeView: 'overview',
        seq: 500
      },
      sales: {
        shops,
        products,
        orders,
        refunds
      },
      kami: {
        kinds,
        stock: rawStock,
        consignRules,
        groups,
        templates,
        records,
        recycle
      },
      common: {
        autoReplies,
        buyLimits,
        blacklist,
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
      .replace(/\{buyer_nick\}/g, vars.buyer_nick || '');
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
      buyer_nick: order.buyerNick
    });
    if (rule && rule.postscript) {
      message += `｜${rule.postscript}`;
    }

    const latencyMs = 85 + ((state.meta.seq * 17) % 90);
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

  function matchAutoReply(state, message, shopId) {
    const text = String(message || '').trim();
    if (!text) return { matched: false };

    for (const rule of state.common.autoReplies) {
      if (!rule.enabled) continue;
      if (rule.shopId !== 'ALL' && shopId && rule.shopId !== shopId) continue;

      const tokens = String(rule.keyword || '')
        .split('|')
        .map(t => t.trim())
        .filter(Boolean);

      const hit = tokens.some(token => {
        if (rule.matchType === 'exact') return text === token;
        return text.includes(token);
      });

      if (hit) {
        rule.hitCount = (rule.hitCount || 0) + 1;
        return {
          matched: true,
          ruleId: rule.id,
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
      if (payload.remoteProfile.nick && !shop.nick) {
        shop.nick = String(payload.remoteProfile.nick);
      }
      if (payload.remoteProfile.memberId && !shop.memberId) {
        shop.memberId = String(payload.remoteProfile.memberId);
      }
    }
    if (!shop.mtopToken) {
      shop.mtopToken = fnv1aHex(`${shop.id}:${shop.memberId}:${shop.lastSyncAt}`).slice(0, 16);
    }

    let syncedProducts = 0;
    let syncedOrders = 0;
    let autoDeliveredOrders = 0;

    const remoteItems = Array.isArray(payload.remoteItems) ? payload.remoteItems : [];
    for (const item of remoteItems) {
      const itemId = String(item.xianyuItemId || item.itemId || '');
      let existing = state.sales.products.find(p => p.shopId === shop.id && (p.xianyuItemId === itemId || p.title === item.title));
      if (existing) {
        existing.price = Number(item.price || existing.price);
        existing.stock = Number(item.stock != null ? item.stock : existing.stock);
        existing.online = true;
        existing.platform = platform;
        syncedProducts++;
      } else {
        const defaultKind = state.kami.kinds[0] || { id: 'KD-01' };
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: itemId || String(platform === 'taobao' ? 88300000000 + state.meta.seq : 79820000000 + state.meta.seq),
          shopId: shop.id,
          title: String(item.title || `${shop.nick}同步商品`),
          price: Number(item.price || 29.9),
          stock: Number(item.stock || 60),
          kindId: item.kindId || defaultKind.id,
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: true,
          sales: Number(item.sales || 0)
        };
        state.sales.products.unshift(prod);
        state.kami.consignRules.unshift({
          id: nextId(state, 'CS'),
          name: `${prod.title.slice(0, 12)}自动发`,
          productId: prod.id,
          targetType: 'kind',
          targetId: prod.kindId,
          templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
          trigger: 'paid',
          postscript: platform === 'taobao' ? '淘宝自动发卡' : '闲鱼自动发卡',
          enabled: true,
          hitCount: 0
        });
        syncedProducts++;
      }
    }

    const shopProducts = state.sales.products.filter(p => p.shopId === shop.id);
    if (shopProducts.length === 0 && payload.seedIfEmpty !== false) {
      const defaultKind1 = state.kami.kinds[0] || { id: 'KD-01', name: 'Plus 会员月卡激活码' };
      const defaultKind2 = state.kami.kinds[2] || state.kami.kinds[0] || { id: 'KD-03', name: '网盘资源' };
      const prefixId = platform === 'taobao' ? 88510000000 : 79850000000;
      const catalogTemplates = platform === 'taobao'
        ? [
            { title: `【${shop.nick}】Plus会员月卡 淘宝自动发货秒发`, price: 29.9, stock: 100, kindId: defaultKind1.id },
            { title: `【${shop.nick}】Mac全套效率工具合集 24h自动发卡`, price: 9.9, stock: 500, kindId: defaultKind2.id }
          ]
        : [
            { title: `【${shop.nick}】Plus会员月卡 闲鱼24h自动秒发`, price: 29.9, stock: 80, kindId: defaultKind1.id },
            { title: `【${shop.nick}】Mac效率工具包 拍下秒发卡密`, price: 9.9, stock: 300, kindId: defaultKind2.id }
          ];
      for (const tpl of catalogTemplates) {
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: String(prefixId + state.meta.seq),
          shopId: shop.id,
          title: tpl.title,
          price: tpl.price,
          stock: tpl.stock,
          kindId: tpl.kindId,
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: true,
          sales: 1
        };
        state.sales.products.unshift(prod);
        state.kami.consignRules.unshift({
          id: nextId(state, 'CS'),
          name: `${shop.nick}·${platform === 'taobao' ? '淘宝' : '闲鱼'}秒发`,
          productId: prod.id,
          targetType: 'kind',
          targetId: prod.kindId,
          templateId: (state.kami.templates[0] && state.kami.templates[0].id) || 'TP-01',
          trigger: 'paid',
          postscript: platform === 'taobao' ? '淘宝千牛自动发货' : '闲鱼IM自动发货',
          enabled: true,
          hitCount: 0
        });
        syncedProducts++;
      }
    }

    const remoteOrders = Array.isArray(payload.remoteOrders) ? payload.remoteOrders : [];
    for (const ro of remoteOrders) {
      const exists = state.sales.orders.find(o => o.orderNo === ro.orderNo);
      if (exists) continue;
      const currentShopProds = state.sales.products.filter(p => p.shopId === shop.id);
      const matchedProd = currentShopProds.find(p => p.xianyuItemId === ro.xianyuItemId || p.title === ro.itemTitle) || currentShopProds[0] || state.sales.products[0];
      const ord = {
        id: nextId(state, 'OD'),
        platform,
        orderNo: String(ro.orderNo),
        shopId: shop.id,
        productId: matchedProd ? matchedProd.id : 'PD-101',
        buyerNick: String(ro.buyerNick || `${platform === 'taobao' ? 'tb' : 'xy'}_buyer_${state.meta.seq}`),
        amount: Number(ro.amount || (matchedProd ? matchedProd.price : 29.9)),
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
        if (dRes.ok) autoDeliveredOrders++;
      }
    }

    if (payload.pullLatestOrder && remoteOrders.length === 0) {
      const currentShopProds = state.sales.products.filter(p => p.shopId === shop.id);
      const targetProd = currentShopProds[0] || state.sales.products[0];
      if (targetProd) {
        const prefix = platform === 'taobao' ? 'TB' : 'XY';
        const orderNo = `${prefix}${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}${String(state.meta.seq).slice(-2)}`;
        const ord = {
          id: nextId(state, 'OD'),
          platform,
          orderNo,
          shopId: shop.id,
          productId: targetProd.id,
          buyerNick: `${platform === 'taobao' ? '淘宝买家' : '闲鱼买家'}_${100 + (state.meta.seq % 899)}`,
          amount: Number(targetProd.price || 29.9),
          quantity: 1,
          status: 'pending_ship',
          deliveredCard: '',
          deliveredMessage: '',
          latencyMs: 0,
          createdAt: nowIso(),
          shippedAt: ''
        };
        state.sales.orders.unshift(ord);
        syncedOrders++;
        if (shop.autoDeliver) {
          const dRes = executeOrderAutoDelivery(state, ord.id, platform === 'taobao' ? '淘宝同步自动发' : '闲鱼同步自动发');
          if (dRes.ok) autoDeliveredOrders++;
        }
      }
    }

    state.common.automation.lastSyncAt = shop.lastSyncAt;
    return {
      ok: true,
      shop,
      syncedProducts,
      syncedOrders,
      autoDeliveredOrders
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
        const prefix = platform === 'taobao' ? 'tb' : 'xy';
        const shop = {
          id: nextId(state, 'SH'),
          platform,
          nick: String(payload.nick || (platform === 'taobao' ? '新创建淘宝数字店' : '新创建闲鱼数码店')).trim(),
          memberId: String(payload.memberId || `${prefix}_${Date.now().toString().slice(-5)}`).trim(),
          sellerId: String(payload.sellerId || `${platform === 'taobao' ? '389' : '221'}${Date.now().toString().slice(-7)}`).trim(),
          authMode: payload.authMode || 'qr',
          authStatus: payload.authStatus || 'authorized',
          mtopToken: String(payload.mtopToken || fnv1aHex(`${platform}:${payload.memberId || Date.now()}`).slice(0, 16)),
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
              remoteProfile: payload.remoteProfile,
              remoteItems: payload.remoteItems,
              remoteOrders: payload.remoteOrders,
              pullLatestOrder: Boolean(payload.pullLatestOrder),
              seedIfEmpty: payload.seedIfEmpty !== false
            });
        return { ok: true, shop, sync: syncRes };
      }
      case 'shop.authorizeQr': {
        const platform = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        const prefix = platform === 'taobao' ? 'tb' : 'xy';
        let shop = payload.shopId
          ? state.sales.shops.find(x => x.id === payload.shopId)
          : state.sales.shops.find(x => x.platform === platform && x.memberId === payload.memberId);
        if (!shop) {
          shop = {
            id: nextId(state, 'SH'),
            platform,
            nick: String(payload.nick || (platform === 'taobao' ? '扫码授权淘宝店铺' : '扫码授权闲鱼店铺')).trim(),
            memberId: String(payload.memberId || `${prefix}_qr_${String(state.meta.seq)}`).trim(),
            sellerId: String(payload.sellerId || `${platform === 'taobao' ? '389' : '221'}${Date.now().toString().slice(-7)}`),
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
          if (payload.nick) shop.nick = String(payload.nick).trim();
          if (payload.memberId) shop.memberId = String(payload.memberId).trim();
          if (payload.sellerId) shop.sellerId = String(payload.sellerId).trim();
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
          pullLatestOrder: payload.pullLatestOrder !== false,
          seedIfEmpty: true
        });
        return { ok: true, shop, sync: syncRes };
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
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: String(payload.xianyuItemId || Math.floor((platform === 'taobao' ? 88200000000 : 79800000000) + Math.random() * 90000000)),
          shopId: (shop && shop.id) || 'SH-01',
          title: String(payload.title || '新上架自动发货商品').trim(),
          price: Number(payload.price || 19.9),
          stock: Number(payload.stock || 50),
          kindId: payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id) || 'KD-01',
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: true,
          sales: 0
        };
        state.sales.products.unshift(prod);
        return { ok: true, product: prod };
      }
      case 'product.delete': {
        state.sales.products = state.sales.products.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：订单与自动发货 ---
      case 'order.simulate': {
        const product = state.sales.products.find(p => p.id === payload.productId) || state.sales.products[0];
        const shop = state.sales.shops.find(s => s.id === (product ? product.shopId : payload.shopId)) || state.sales.shops[0];
        const platform = payload.platform || (shop && shop.platform) || (product && product.platform) || 'xianyu';
        const prefix = platform === 'taobao' ? 'TB' : 'XY';
        const orderNo = payload.orderNo || `${prefix}${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}${String(state.meta.seq).slice(-2)}`;
        const order = {
          id: nextId(state, 'OD'),
          platform,
          orderNo,
          shopId: shop ? shop.id : 'SH-01',
          productId: product ? product.id : 'PD-101',
          buyerNick: String(payload.buyerNick || `${platform === 'taobao' ? '淘宝买家' : '闲鱼买家'}_${1000 + (state.meta.seq % 9000)}`).trim(),
          amount: Number(payload.amount || (product ? product.price : 29.9)),
          quantity: Number(payload.quantity || 1),
          status: 'pending_ship',
          deliveredCard: '',
          deliveredMessage: '',
          latencyMs: 0,
          createdAt: nowIso(),
          shippedAt: ''
        };
        state.sales.orders.unshift(order);

        if (shop && shop.autoDeliver) {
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

      // --- 销售管理：售后与退卡回库 ---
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
          templateId: payload.templateId || 'TP-01',
          trigger: payload.trigger || 'paid',
          postscript: String(payload.postscript || '').trim(),
          enabled: true,
          hitCount: 0
        };
        state.kami.consignRules.unshift(rule);
        return { ok: true, rule };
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
            : [
                { kindId: 'KD-01', count: 1 },
                { kindId: 'KD-04', count: 1 }
              ],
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
        const tpl = {
          id: nextId(state, 'TP'),
          name: String(payload.name || '新消息模板').trim(),
          content: String(payload.content || '订单 {order_no}｜卡号：{card_no}｜卡密：{card_pwd}').trim(),
          isDefault: Boolean(payload.isDefault),
          enabled: true
        };
        state.kami.templates.push(tpl);
        return { ok: true, template: tpl };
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
          keyword: String(payload.keyword || '').trim(),
          matchType: payload.matchType || 'contains',
          reply: String(payload.reply || '').trim(),
          shopId: payload.shopId || 'ALL',
          hitCount: 0,
          enabled: true
        };
        state.common.autoReplies.unshift(rule);
        return { ok: true, rule };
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
        return matchAutoReply(state, payload.message, payload.shopId);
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
    const initialStock = testState.kami.stock.filter(s => s.status === 'unsold').length;

    // 1. Test batch import with deduplication
    const imp = dispatch(testState, 'kami.stock.import', {
      kindId: 'KD-01',
      rawText: 'PLUS-NEW-001 PASS-001\nPLUS-NEW-002 PASS-002\nPLUS-NEW-001 PASS-001'
    });
    const afterImportStock = testState.kami.stock.filter(s => s.status === 'unsold').length;

    // 2. Test simulated order auto-delivery
    const ord = dispatch(testState, 'order.simulate', {
      productId: 'PD-101',
      buyerNick: '测试买家_AX'
    });

    // 3. Test blacklist interception
    const blk = dispatch(testState, 'order.simulate', {
      productId: 'PD-101',
      buyerNick: '恶意白嫖客_99'
    });

    // 4. Test auto-reply matching
    const rep = dispatch(testState, 'common.autoreply.match', {
      message: '老板在吗，拍下秒发吗？'
    });

    // 5. Test refund card return
    const ref = dispatch(testState, 'refund.agreeAndReturnCard', {
      id: 'RF-01'
    });

    // 6. Test Xianyu & Taobao shop QR auth + catalog/order sync
    const xyShopAuth = dispatch(testState, 'shop.authorizeQr', {
      platform: 'xianyu',
      nick: '闲鱼扫码实测店',
      memberId: 'xy_live_901',
      mtopToken: '4eee3e96017eb7d6',
      pullLatestOrder: true
    });
    const tbShopAuth = dispatch(testState, 'shop.authorizeQr', {
      platform: 'taobao',
      nick: '淘宝扫码实测旗舰店',
      memberId: 'tb_live_902',
      mtopToken: 'f6cf1092706cc4dc',
      pullLatestOrder: true
    });

    const passed =
      imp.ok &&
      imp.importedCount === 2 &&
      imp.duplicateCount === 1 &&
      afterImportStock === initialStock + 2 &&
      ord.ok &&
      ord.autoDelivery.ok &&
      ord.order.status === 'shipped' &&
      blk.ok &&
      blk.order.status === 'blocked' &&
      rep.matched === true &&
      ref.ok &&
      ref.returnedCards === 1 &&
      xyShopAuth.ok &&
      xyShopAuth.shop.platform === 'xianyu' &&
      xyShopAuth.sync.syncedProducts >= 2 &&
      tbShopAuth.ok &&
      tbShopAuth.shop.platform === 'taobao' &&
      tbShopAuth.sync.syncedProducts >= 2;

    return {
      passed,
      checks: {
        batchImportDedup: imp.importedCount === 2 && imp.duplicateCount === 1,
        autoDeliveryShipped: ord.order.status === 'shipped',
        blacklistIntercepted: blk.order.status === 'blocked',
        autoReplyMatched: rep.matched === true,
        refundCardReturned: ref.returnedCards === 1,
        xianyuShopQrSync: xyShopAuth.ok && xyShopAuth.sync.syncedProducts >= 2,
        taobaoShopQrSync: tbShopAuth.ok && tbShopAuth.sync.syncedProducts >= 2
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
