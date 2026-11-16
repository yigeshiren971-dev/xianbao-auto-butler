(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XianBaoEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_VERSION = '2.5.14';
  const APP_NAME = '闲宝自动管家';
  function normalizeStock(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }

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

  function polishDay(value = Date.now()) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const at = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${at.year}-${at.month}-${at.day}`;
  }

  function getShopPolishState(shop, at = Date.now()) {
    const state = shop?.officialPolishState;
    const verified = Boolean(state && state.scope === 'shop' && state.platform === 'xianyu' && shop.platform !== 'taobao' &&
      shop.sellerId && state.sellerId === String(shop.sellerId) && state.source === 'mtop.taobao.idle.user.publish.items' &&
      state.version === '9.3' && [1, 2, 3].includes(state.headerType) && typeof state.hasPolish === 'boolean' &&
      (state.headerType !== 2 || typeof state.hasTaskPolish === 'boolean') &&
      typeof state.checkedAt === 'string' && Number.isFinite(Date.parse(state.checkedAt)));
    const current = verified && polishDay(state.checkedAt) === polishDay(at);
    const completed = verified && state.hasPolish && (state.headerType !== 2 || state.hasTaskPolish);
    return { verified, current, completed, completedToday: current && completed, checkedAt: verified ? state.checkedAt : '' };
  }

  function getProductPolishState(product, shop, at = Date.now()) {
    const proof = product?.polishConfirmation;
    const valid = Boolean(product?.xianyuItemId && shop?.sellerId && product.platform !== 'taobao' && shop.platform !== 'taobao' && proof && proof.platform === 'xianyu' && proof.itemId === String(product.xianyuItemId || '') &&
      proof.sellerId === String(shop?.sellerId || '') && typeof proof.checkedAt === 'string' && Number.isFinite(Date.parse(proof.checkedAt)) && polishDay(proof.checkedAt) &&
      ((proof.code === 'SUCCESS' && proof.outcome === 'polished') ||
       (proof.code === 'FAIL_BIZ_IDLEITEM_POLISH_AGAIN' && proof.outcome === 'already_polished')));
    return { confirmed: valid, confirmedToday: valid && polishDay(proof.checkedAt) === polishDay(at),
      checkedAt: valid ? proof.checkedAt : '', outcome: valid ? proof.outcome : '' };
  }

  function shopName(...values) {
    return values.filter(value => typeof value === 'string').map(value => value.trim()).find(Boolean) || '';
  }

  function publicShopName(shop, ...names) {
    const accountValues = [shop.accountNick, shop.memberId, shop.sellerId].map(v => String(v || '').trim().toLowerCase());
    return shopName(...names.filter(value => typeof value === 'string' &&
      !accountValues.includes(value.trim().toLowerCase()) &&
      (shop.platform === 'taobao' || !/^xy\d+$/i.test(value.trim()))));
  }

  function getShopIdentity(shop = {}) {
    const memberId = shopName(shop.memberId);
    const account = shopName(shop.accountNick, /^\d+$/.test(memberId) ? '' : memberId, /^xy\d+$/i.test(shopName(shop.nick)) ? shop.nick : '');
    const nickname = publicShopName(shop, shop.platformNickname, shop.displayName);
    const title = publicShopName(shop, shop.platformShopName, shop.shopName);
    const legacyName = publicShopName(shop, shop.platformDisplayName, shop.nick);
    return { name: shopName(shop.displayNameOverride, title, nickname, legacyName), nickname, account };
  }

  function getShopDisplayName(shop) {
    if (!shop) return '未绑定店铺';
    return getShopIdentity(shop).name ||
      (shop.platform === 'taobao' ? '淘宝店铺（名称待同步）' : '闲鱼店铺（名称待同步）');
  }

  function clearUnverifiedShopName(shop) {
    for (const key of ['platformShopName', 'shopName', 'platformNickname', 'displayName', 'platformDisplayName']) delete shop[key];
    shop.nick = shopName(shop.accountNick, shop.memberId && !/^\d+$/.test(shop.memberId) ? shop.memberId : '');
  }

  function migrateShopIdentity(shop) {
    if (shop.platform !== 'xianyu' || !/^\d+$/.test(String(shop.sellerId || '')) || shop.identityVersion === 1) return;
    clearUnverifiedShopName(shop);
    shop.identityVersion = 1;
    shop.identitySyncError = '店铺昵称待核验';
  }

  function applyShopProfile(shop, profile) {
    if (profile.identityVerified === false) {
      if (!shop.identityUid || shop.identityUid !== String(shop.sellerId || '')) clearUnverifiedShopName(shop);
      shop.identitySyncError = profile.authorizationMismatch ? '授权账号不匹配，请重新扫码'
        : profile.authorizationExpired ? '登录已失效，请重新扫码'
        : shop.identityUid === String(shop.sellerId || '') ? '' : '平台暂未返回可核验的店铺昵称';
      return;
    }
    const title = publicShopName(shop, profile.platformShopName, profile.shopName);
    const nickname = publicShopName(shop, profile.platformNickname, profile.displayName);
    const legacyName = publicShopName(shop, profile.platformDisplayName, profile.nick);
    if (title) shop.platformShopName = title;
    if (nickname) shop.platformNickname = nickname;
    if (legacyName && !title && !nickname) shop.platformDisplayName = legacyName;
    if (title || nickname || legacyName) shop.nick = shopName(shop.platformShopName, shop.platformNickname, legacyName);
    if (profile.identityVerified === true) {
      shop.identityUid = String(profile.identityUid);
      shop.identityVersion = 1;
    }
    shop.identitySyncError = profile.authorizationMismatch ? '授权账号不匹配，请重新扫码' : '';
  }

  function createInitialState() {
    const templates = [
      {
        id: 'TP-01',
        type: 'message',
        scene: 'paid',
        name: '标准付款后发货模板',
        content: '订单 {order_no} 已发货｜商品：{item_title}｜卡号：{card_no}｜卡密：{card_pwd}',
        joinRandom: true,
        isDefault: true,
        enabled: true
      },
      {
        id: 'TP-05',
        type: 'message',
        scene: 'receive_gift',
        name: '收货后自动赠送模板',
        content: '感谢老板确认收货！为您奉上订单 {order_no} 专属收货赠礼｜赠品卡号：{card_no}｜提取码：{card_pwd}',
        joinRandom: true,
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-06',
        type: 'message',
        scene: 'rate_gift',
        name: '好评后自动赠送模板',
        content: '感谢老板五星好评支持！为您发放订单 {order_no} 好评返礼｜福利卡号：{card_no}｜福利密码：{card_pwd}',
        joinRandom: true,
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-07',
        type: 'direct',
        scene: 'paid',
        name: '全变量标准整合发卡模板',
        content: '订单编号：{$订单编号}\n商品名称：{$商品标题}\n购买数量：{$购买数量}\n卡密信息：{$卡密信息}\n发货附言：{$发货附言}',
        joinRandom: true,
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-02',
        type: 'description',
        scene: 'product',
        name: '24h自动发货商品详情模板',
        content: '【发货方式】24小时系统自动发卡，拍下付款后聊天窗口秒出卡密。\n【收货与好评福利】确认收货及好评后系统自动追加赠送专属福利卡密！\n【售后保障】虚拟数字商品一经发出非卡密本身问题不支持退换，有问题请直接留言。',
        joinRandom: false,
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-03',
        type: 'shipping',
        scene: 'logistics',
        name: '全国包邮 · 免物流虚拟发货',
        content: '免物流虚拟发货｜全国0元包邮｜付款后毫秒级自动交付',
        joinRandom: false,
        isDefault: false,
        enabled: true
      },
      {
        id: 'TP-04',
        type: 'autorate',
        scene: 'rate',
        name: '交易完成自动回评模板',
        content: '感谢老板支持与信任！卡密已自动交付，祝您使用愉快，期待再次光临！',
        joinRandom: false,
        isDefault: false,
        enabled: true
      }
    ];

    const DEFAULT_STATEMENT_CONTENT = '订单编号：{$订单编号}\' . "\\n\\n你好，该订单包含的商品为虚拟商品，发货后将不支持退换，如无异议可点击下方链接确认发货。如有异议请勿点击链接，直接申请退款。\\n" . \'{$发货确认链接}';

    const statements = {
      xianyu: {
        enabled: true,
        effectType: 'all',
        position: 'bottom',
        title: '闲鱼发货声明',
        content: DEFAULT_STATEMENT_CONTENT
      },
      taobao: {
        enabled: true,
        effectType: 'all',
        position: 'bottom',
        title: '淘宝发货声明',
        content: DEFAULT_STATEMENT_CONTENT
      }
    };

    const statementList = [
      {
        id: 'STMT-01',
        platform: 'xianyu',
        title: '虚拟商品默认确认发货声明',
        content: DEFAULT_STATEMENT_CONTENT,
        effectType: 'all',
        position: 'bottom',
        isDefault: true,
        enabled: true,
        updatedAt: '2026-11-09 09:00:00'
      },
      {
        id: 'STMT-02',
        platform: 'xianyu',
        title: '防刷单诈骗与卡密激活免责声明',
        content: '虚拟数字商品系统24小时自动发卡，一经发出非卡密本身问题不支持退换；请勿将卡密泄露给第三方，谨防刷单与共享屏幕诈骗。',
        effectType: 'all',
        position: 'bottom',
        isDefault: false,
        enabled: true,
        updatedAt: '2026-11-09 09:00:00'
      },
      {
        id: 'STMT-03',
        platform: 'taobao',
        title: '淘宝虚拟商品自动发卡声明',
        content: DEFAULT_STATEMENT_CONTENT,
        effectType: 'all',
        position: 'bottom',
        isDefault: true,
        enabled: true,
        updatedAt: '2026-11-09 09:00:00'
      }
    ];

    const categories = ['默认分类', '影视会员', '游戏点卡', '软件激活码', '网盘资源', '赠品福利'];

    const automation = {
      autoPolishCron: '09:00',
      autoPolishEnabled: true,
      lastPolishedAt: '—',
      restockOnSoldOut: true,
      autoAgreeUnshippedRefund: true,
      blockRiskBuyerDelivery: true,
      autoReplyEnabled: true,
      autoReplyCooldownSec: 3,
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
        theme: 'light',
        activeSection: 'sales',
        activeView: 'overview',
        activeSubView: 'dashboard',
        platformScope: 'ALL',
        seq: 100
      },
      sales: {
        shops: [],
        products: [],
        orders: [],
        refunds: [],
        republishRules: [],
        automaticRules: [],
        productLogs: [],
        addressChanges: [],
        freightTemplates: [],
        addresses: [],
        autoRefundRules: [],
        transfers: []
      },
      kami: {
        categories,
        kinds: [],
        stock: [],
        consignRules: [],
        statements,
        statementList,
        groups: [],
        templates,
        records: [],
        recycle: []
      },
      common: {
        autoReplies: [],
        buyLimits: [],
        blacklist: [],
        worryFree: {
          enabled: true,
          autoRestock: true,
          autoPolish: true,
          autoRepublishSoldOut: true,
          riskFilter: true,
          priceGuard: true,
          renewDays: 7,
          protocolAgreed: true
        },
        forms: [],
        accounts: [],
        soundConfig: {
          orderSound: true,
          refundSound: true,
          imSound: true,
          lowStockSound: true
        },
        securityConfig: {
          pwdModifyPrice: false,
          pwdCancelOrder: false,
          pwdAgreeRefund: false,
          pwdViewCard: false,
          operationPassword: ''
        },
        orderAutoMsgConfig: {
          afterPayMsgEnabled: false,
          afterPayTplId: 'TP-01',
          afterShipMsgEnabled: true,
          afterShipTplId: 'TP-01',
          afterReceiveMsgEnabled: false,
          afterReceiveTplId: 'TP-05',
          afterRefundMsgEnabled: false,
          afterRefundTplId: 'TP-04'
        },
        logs: [],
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
    const warnThreshold = kind && kind.warnThreshold != null ? Number(kind.warnThreshold) : 5;
    const lowStock = kind && kind.type !== 'api' && kind.type !== 'text' ? unsold <= warnThreshold : false;
    return { unsold, sold, total: items.length, warnThreshold, lowStock };
  }

  function renderTemplate(templateStr, varsOrOrder = {}, productArg, cardArg, postscriptArg) {
    let vars = varsOrOrder || {};
    if (productArg !== undefined || cardArg !== undefined || postscriptArg !== undefined || vars.orderNo) {
      const ord = varsOrOrder || {};
      const prod = productArg || {};
      const crd = cardArg || {};
      vars = {
        order_no: ord.orderNo || ord.order_no || '',
        buyer_nick: ord.buyerNick || ord.buyer_nick || '',
        price: ord.amount != null ? ord.amount : ord.price,
        quantity: ord.quantity != null ? ord.quantity : 1,
        item_title: prod.title || ord.item_title || '',
        spec_text: prod.specName || prod.specText || '默认规格',
        card_no: crd.cardNo || ord.card_no || '',
        card_pwd: crd.cardPwd || ord.card_pwd || '',
        postscript: postscriptArg != null ? postscriptArg : (ord.postscript || '')
      };
    }
    const sendTime = vars.send_time || nowIso();
    const payTime = vars.pay_time || sendTime;
    const qty = vars.quantity != null ? String(vars.quantity) : '1';
    const priceStr = vars.price != null ? String(vars.price) : '';
    const cardNo = vars.card_no || '';
    const cardPwd = vars.card_pwd || '';
    const cardInfo = vars.card_info || (cardNo && cardPwd ? `${cardNo} / ${cardPwd}` : (cardNo || cardPwd || ''));
    const orderNo = vars.order_no || '';
    const confirmUrl = vars.confirm_url || '';
    return String(templateStr || '')
      .replace(/'\s*\.\s*"\\n\\n/g, '\n\n')
      .replace(/\\n"\s*\.\s*'/g, '\n')
      .replace(/\{\$?卡密信息\}|\{card_info\}/g, () => cardInfo)
      .replace(/\{card_no\}|\{\$?卡号\}/g, () => cardNo)
      .replace(/\{card_pwd\}|\{\$?卡密\}|\{\$?密码\}/g, () => cardPwd)
      .replace(/\{order_no\}|\{\$?订单编号\}|\{\$?订单号\}/g, () => orderNo)
      .replace(/\{item_title\}|\{\$?商品标题\}/g, vars.item_title || '')
      .replace(/\{buyer_nick\}|\{\$?买家昵称\}/g, vars.buyer_nick || '')
      .replace(/\{price\}|\{\$?实付金额\}/g, () => priceStr)
      .replace(/\{quantity\}|\{\$?购买数量\}|\{\$?数量\}/g, () => qty)
      .replace(/\{postscript\}|\{\$?发货附言\}/g, vars.postscript || '')
      .replace(/\{spec_text\}|\{\$?商品规格\}/g, vars.spec_text || '默认规格')
      .replace(/\{pay_time\}|\{\$?付款时间\}/g, () => payTime)
      .replace(/\{send_time\}|\{\$?发货时间\}|\{\$?当前时间\}/g, () => sendTime)
      .replace(/\{confirm_url\}|\{\$?发货确认链接\}/g, () => confirmUrl)
      .replace(/\{\$?分段符\}|\{\$?换行符\}/g, '\n');
  }

  function allocateFromKind(state, kindId, count, orderNo, buyerNick) {
    const kind = state.kami.kinds.find(k => k.id === kindId);
    if (!kind) return { ok: false, reason: '未找到绑定卡种' };

    if (kind.type === 'api') {
      const generated = [];
      const apiEndpoint = kind.apiUrl ? ` (${kind.apiUrl.slice(0, 24)})` : '';
      for (let i = 0; i < count; i++) {
        const token = `API-${String(orderNo || 'ORD').slice(-6)}-${String(i + 1).padStart(2, '0')}`;
        generated.push({ cardNo: token, cardPwd: `直充已下发${apiEndpoint}`, kindName: kind.name });
      }
      return { ok: true, cards: generated, kindName: kind.name };
    }

    if (kind.type === 'text') {
      const fixedVal = kind.fixedText || '图文直发内容已交付';
      return {
        ok: true,
        cards: [{ cardNo: fixedVal, cardPwd: '图文直享', kindName: kind.name }],
        kindName: kind.name
      };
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

    const rawCandidates = state.kami.stock.filter(s => s.kindId === kindId && s.status === 'unsold');
    const dispatchOrder = kind.dispatchOrder || 'fifo';
    let candidates = [...rawCandidates];

    if (dispatchOrder === 'fifo') {
      // Oldest first (chronological import order), priority first
      candidates.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    } else if (dispatchOrder === 'random') {
      candidates.sort((a, b) => {
        if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
        return (a.md5 || '').localeCompare(b.md5 || '');
      });
    } else {
      // lifo: newest first, priority first
      candidates.reverse();
      candidates.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    }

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
      cards: picked.map(p => ({ id: p.id, cardNo: p.cardNo, cardPwd: p.cardPwd, kindName: kind.name })),
      kindName: kind.name
    };
  }

  function allocateByTarget(state, targetType, targetId, fixedText, qty, orderNo, buyerNick) {
    let allocatedCards = [];
    let kindLabel = '';

    if (targetType === 'none') {
      allocatedCards = [{ cardNo: String(fixedText || '无需卡密直发').trim(), cardPwd: '免卡密', kindName: '无卡发货' }];
      kindLabel = '无卡发货';
    } else if (targetType === 'group') {
      const grp = state.kami.groups.find(g => g.id === targetId && g.enabled);
      if (!grp) {
        return { ok: false, reason: '组合卡种未启用或不存在' };
      }
      for (const sub of grp.items) {
        const res = allocateFromKind(state, sub.kindId, (Number(sub.count) || 1) * qty, orderNo, buyerNick);
        if (!res.ok) return res;
        allocatedCards.push(...res.cards);
      }
      grp.dispatchedCount = (grp.dispatchedCount || 0) + 1;
      kindLabel = grp.name;
    } else if (targetType === 'text') {
      const content = String(fixedText || '固定口令/网盘链接已发放').trim();
      allocatedCards = [{ cardNo: content, cardPwd: '免密直享', kindName: '固定文本/网盘口令' }];
      kindLabel = '固定文本/网盘口令';
    } else if (targetType === 'api') {
      const apiNote = String(fixedText || 'API实时生成凭证').trim();
      allocatedCards = [{ cardNo: `API-${String(orderNo || '').slice(-6)}`, cardPwd: apiNote, kindName: '自定义API接口' }];
      kindLabel = '自定义API接口';
    } else {
      const res = allocateFromKind(state, targetId, qty, orderNo, buyerNick);
      if (!res.ok) return res;
      allocatedCards = res.cards;
      kindLabel = res.kindName;
    }

    return { ok: true, allocatedCards, kindLabel };
  }

  function buildConsignRuleObject(state, payload = {}, existing = null) {
    const product = state.sales.products.find(p => p.id === (payload.productId || (existing && existing.productId))) || state.sales.products[0];
    const platform = payload.platform || (existing && existing.platform) || (product && product.platform) || 'xianyu';
    const defaultKindId = (state.kami.kinds[0] && state.kami.kinds[0].id) || '';
    const targetType = payload.contentMode || payload.targetType || (existing && (existing.contentMode || existing.targetType)) || 'kind';
    const targetId = payload.targetId != null ? payload.targetId : (existing ? existing.targetId : defaultKindId);

    return {
      id: existing ? existing.id : nextId(state, 'CS'),
      platform: platform === 'taobao' ? 'taobao' : 'xianyu',
      name: String(payload.name != null ? payload.name : (existing ? existing.name : '新建发货设置')).trim() || '新建发货设置',
      productId: payload.productId != null ? payload.productId : (existing ? existing.productId : (product ? product.id : '')),
      enabled: payload.enabled != null ? Boolean(payload.enabled) : (existing ? existing.enabled !== false : true),

      // 阶段一：付款后发货配置
      paidEnabled: payload.paidEnabled != null ? Boolean(payload.paidEnabled) : (existing ? existing.paidEnabled !== false : true),
      contentMode: targetType,
      targetType: targetType,
      targetId: targetId,
      fixedText: String(payload.fixedText != null ? payload.fixedText : (existing ? existing.fixedText || '' : '')).trim(),
      deliveryMode: payload.deliveryMode || (existing && existing.deliveryMode) || 'virtual_and_im',
      quantityMode: payload.quantityMode || (existing && existing.quantityMode) || 'match_buy',
      sendMultiple: Math.max(1, Number(payload.sendMultiple != null ? payload.sendMultiple : (existing && existing.sendMultiple != null ? existing.sendMultiple : 1))),
      sendLimitMin: Math.max(1, Number(payload.sendLimitMin != null ? payload.sendLimitMin : (existing && existing.sendLimitMin != null ? existing.sendLimitMin : 1))),
      sendLimitMax: Math.max(1, Number(payload.sendLimitMax != null ? payload.sendLimitMax : (existing && existing.sendLimitMax != null ? existing.sendLimitMax : 9999))),
      againSend: payload.againSend != null ? Boolean(payload.againSend) : Boolean(existing && existing.againSend),
      isCheckPrice: payload.isCheckPrice != null ? Boolean(payload.isCheckPrice) : (existing && existing.isCheckPrice != null ? Boolean(existing.isCheckPrice) : true),
      isFailedRefund: payload.isFailedRefund != null ? Boolean(payload.isFailedRefund) : (existing && existing.isFailedRefund != null ? Boolean(existing.isFailedRefund) : true),
      autoRestock: payload.autoRestock != null ? Boolean(payload.autoRestock) : (existing && existing.autoRestock != null ? Boolean(existing.autoRestock) : true),
      autoCancelOrder: payload.autoCancelOrder != null ? Boolean(payload.autoCancelOrder) : Boolean(existing && existing.autoCancelOrder),
      exUrlStatus: payload.exUrlStatus != null ? Boolean(payload.exUrlStatus) : Boolean(existing && existing.exUrlStatus),
      exUrlPrefix: String(payload.exUrlPrefix != null ? payload.exUrlPrefix : (existing ? existing.exUrlPrefix || '' : '')).trim(),
      templateId: payload.templateId || (existing && existing.templateId) || 'TP-01',
      trigger: payload.trigger || (existing && existing.trigger) || 'paid',
      postscript: String(payload.postscript != null ? payload.postscript : (existing ? existing.postscript || '' : '')).trim(),
      requireBuyerConfirmation: payload.requireBuyerConfirmation != null ? Boolean(payload.requireBuyerConfirmation) : Boolean(existing?.requireBuyerConfirmation),
      statementEnabled: payload.statementEnabled != null ? Boolean(payload.statementEnabled) : (existing ? existing.statementEnabled !== false : true),
      statementId: payload.statementId != null ? String(payload.statementId) : (existing && existing.statementId ? existing.statementId : 'GLOBAL'),
      statement: String(payload.statement != null ? payload.statement : (payload.statementId ? '' : (existing ? existing.statement || '' : ''))).trim(),

      // 阶段二：收货后赠送配置
      receiveGiftEnabled: payload.receiveGiftEnabled != null ? Boolean(payload.receiveGiftEnabled) : Boolean(existing && existing.receiveGiftEnabled),
      receiveGiftType: payload.receiveGiftType || (existing && existing.receiveGiftType) || 'kind',
      receiveGiftTargetId: payload.receiveGiftTargetId != null ? payload.receiveGiftTargetId : ((existing && existing.receiveGiftTargetId) || defaultKindId),
      receiveGiftText: String(payload.receiveGiftText != null ? payload.receiveGiftText : (existing ? existing.receiveGiftText || '' : '')).trim(),
      receiveGiftQuantityMode: payload.receiveGiftQuantityMode || (existing && existing.receiveGiftQuantityMode) || 'fixed_one',
      receiveGiftTemplateId: payload.receiveGiftTemplateId || (existing && existing.receiveGiftTemplateId) || 'TP-05',
      receiveGiftPostscript: String(payload.receiveGiftPostscript != null ? payload.receiveGiftPostscript : (existing ? existing.receiveGiftPostscript || '' : '')).trim(),
      receiveGiftCount: existing ? (existing.receiveGiftCount || 0) : 0,

      // 阶段三：好评后赠送配置
      rateGiftEnabled: payload.rateGiftEnabled != null ? Boolean(payload.rateGiftEnabled) : Boolean(existing && existing.rateGiftEnabled),
      rateGiftType: payload.rateGiftType || (existing && existing.rateGiftType) || 'kind',
      rateGiftTargetId: payload.rateGiftTargetId != null ? payload.rateGiftTargetId : ((existing && existing.rateGiftTargetId) || defaultKindId),
      rateGiftText: String(payload.rateGiftText != null ? payload.rateGiftText : (existing ? existing.rateGiftText || '' : '')).trim(),
      rateGiftQuantityMode: payload.rateGiftQuantityMode || (existing && existing.rateGiftQuantityMode) || 'fixed_one',
      rateGiftTemplateId: payload.rateGiftTemplateId || (existing && existing.rateGiftTemplateId) || 'TP-06',
      rateGiftPostscript: String(payload.rateGiftPostscript != null ? payload.rateGiftPostscript : (existing ? existing.rateGiftPostscript || '' : '')).trim(),
      rateGiftCount: existing ? (existing.rateGiftCount || 0) : 0,

      hitCount: existing ? (existing.hitCount || 0) : 0,
      updatedAt: nowIso()
    };
  }

  function resolveStatementText(state, rule, platform, vars = {}) {
    if (rule && rule.statementEnabled === false) return '';
    if (rule && rule.statement) {
      return renderTemplate(rule.statement, vars);
    }
    if (rule && rule.statementId && rule.statementId !== 'GLOBAL' && Array.isArray(state.kami.statementList)) {
      const foundStmt = state.kami.statementList.find(s => s.id === rule.statementId && s.enabled !== false);
      if (foundStmt && foundStmt.content) {
        return renderTemplate(foundStmt.content, vars);
      }
    }
    const platKey = platform === 'taobao' ? 'taobao' : 'xianyu';
    const globalStmt = state.kami.statements && state.kami.statements[platKey];
    if (globalStmt && globalStmt.enabled && globalStmt.content) {
      if (globalStmt.effectType === 'selected' && (!rule || !rule.statementEnabled)) {
        return '';
      }
      return renderTemplate(globalStmt.content, vars);
    }
    return '';
  }

  const isDeliveryTemplate = t => !t.type || t.type === 'message' || t.type === 'direct';

  function getConfirmationServiceStatus(state) {
    const settings = state.common.confirmationRelay || {};
    if (!settings.url) return { ok: false, base: '', reason: '未配置买家确认服务，发货声明尚未发送' };
    try {
      const url = new URL(settings.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error();
      if (typeof settings.secret !== 'string' || settings.secret.length < 32) {
        return { ok: false, base: '', reason: '买家确认服务密钥未配置或不足 32 个字符' };
      }
      return { ok: true, base: url.origin, reason: '' };
    } catch (_) { return { ok: false, base: '', reason: '买家确认服务需要有效的 HTTPS 根地址' }; }
  }

  function resolveTemplateById(state, templateId, defaultId = 'TP-01') {
    const templates = (state.kami.templates || []).filter(t => t.enabled !== false && isDeliveryTemplate(t));
    if (templateId === 'RANDOM') {
      const randomPool = templates.filter(t => t.joinRandom === true);
      if (randomPool.length > 0) {
        const idx = (state.meta.seq || 0) % randomPool.length;
        return randomPool[idx];
      }
    }
    return templates.find(t => t.id === (templateId || defaultId)) ||
      templates.find(t => t.isDefault && t.enabled !== false) ||
      templates[0];
  }

  function executeOrderAutoDelivery(state, orderId, triggerLabel) {
    const startMs = Date.now();
    const order = state.sales.orders.find(o => o.id === orderId || o.orderNo === orderId);
    if (!order) return { ok: false, error: '订单不存在' };
    if (order.status !== 'pending_ship' || order.remoteDelivery) return { ok: false, reason: '订单当前不可发货' };

    const product = state.sales.products.find(p => p.shopId === order.shopId &&
      (order.xianyuItemId ? String(p.xianyuItemId || '') === String(order.xianyuItemId) : order.productId && p.id === order.productId));
    const shop = state.sales.shops.find(s => s.id === order.shopId);
    const platform = order.platform || (shop && shop.platform) || (product && product.platform) || 'xianyu';
    if (shop && ['expired', 'mismatch'].includes(shop.authStatus)) return { ok: false, reason: '店铺授权已失效或账号不匹配，请更新授权后同步订单' };
    if (product?.transferDraft) return { ok: false, reason: '搬家草稿未关联闲鱼在售商品' };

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

    // 3. Match consign rule (付款后发货)
    const specificRule = state.kami.consignRules.find(r => r.enabled && product && r.productId === product.id);
    if (!specificRule && product?.transferManual) return { ok: false, reason: '该搬家商品设置为人工发货' };
    if (!specificRule && (!product || product.transferAwaitingLink) &&
        state.sales.transfers?.some(t => t.targetShopId === order.shopId && t.status === 'draft')) {
      return { ok: false, reason: '待核对新上架商品的搬家绑定' };
    }
    const rule = specificRule ||
      state.kami.consignRules.find(r => r.enabled && !r.productId && (r.platform || 'xianyu') === platform);
    if (rule && rule.paidEnabled === false) {
      return { ok: false, reason: '该商品已关闭付款后自动发货' };
    }

    const buyQty = Number(order.quantity || 1);
    if (rule) {
      const minQ = Number(rule.sendLimitMin || 1);
      const maxQ = Number(rule.sendLimitMax || 9999);
      if (buyQty < minQ || buyQty > maxQ) {
        return { ok: false, reason: `购买数量 (${buyQty}) 不在允许发货范围 (${minQ}~${maxQ}) 内` };
      }
    }

    const targetType = rule ? (rule.contentMode || rule.targetType || 'kind') : (product && product.groupId ? 'group' : 'kind');
    const targetId = (rule && rule.targetId) || (product && (product.groupId || product.kindId)) || '';
    const fixedText = rule ? rule.fixedText : '';
    if (targetType === 'text' && !String(fixedText || '').trim()) return { ok: false, reason: '固定文本为空' };
    const baseQty = (rule && rule.quantityMode === 'fixed_one') ? 1 : buyQty;
    const mult = Math.max(1, Number((rule && rule.sendMultiple) || 1));
    const dispatchQty = baseQty * mult;

    if ((order.buyerConfirmation || (rule?.requireBuyerConfirmation && rule.statementEnabled !== false)) && !order.buyerConfirmation?.confirmedAt) {
      if (!order.buyerConfirmation) {
        order.buyerConfirmation = { createdAt: nowIso() };
      }
      return { ok: false, waitingForBuyer: true, reason: '等待买家确认发货', order };
    }

    const alloc = allocateByTarget(state, targetType, targetId, fixedText, dispatchQty, order.orderNo, order.buyerNick);
    if (!alloc.ok) return alloc;

    const allocatedCards = alloc.allocatedCards;
    const kindLabel = alloc.kindLabel;

    const templateId = rule ? rule.templateId : 'TP-01';
    const tpl = resolveTemplateById(state, templateId, 'TP-01');
    const cardNoJoined = allocatedCards.map(c => c.cardNo).join(' ; ');
    const cardPwdJoined = allocatedCards
      .map(c => (c.cardPwd && c.cardPwd !== '免密直享' && c.cardPwd !== '免卡密' ? c.cardPwd : ''))
      .filter(Boolean)
      .join(' ; ');
    const cardSummary = allocatedCards
      .map(c => (c.cardPwd && c.cardPwd !== '免密直享' && c.cardPwd !== '免卡密' ? `${c.cardNo} / ${c.cardPwd}` : c.cardNo))
      .join(' ＋ ');
    const stamp = nowIso();
    const tplContent = tpl ? tpl.content : '{card_no} {card_pwd}';
    const tplVars = {
      card_no: cardNoJoined,
      card_pwd: cardPwdJoined,
      card_info: cardSummary,
      order_no: order.orderNo,
      item_title: order.itemTitle || (product ? product.title : '') || '',
      spec_text: product ? (product.specText || '默认规格') : '默认规格',
      buyer_nick: order.buyerNick,
      price: order.amount,
      quantity: order.quantity || 1,
      postscript: (rule && rule.postscript) || '',
      send_time: stamp
    };

    let mainCardMessage = renderTemplate(tplContent, tplVars).replace(/\s*密码：(?=，|,|\s|$)/g, '');
    if (targetType === 'text' && !mainCardMessage.includes(fixedText)) mainCardMessage += '\n' + fixedText;
    if (rule && rule.postscript && !/\{\$?发货附言\}|\{postscript\}/.test(tplContent)) {
      mainCardMessage += `｜${rule.postscript}`;
    }
    let message = mainCardMessage;
    const stmtText = order.buyerConfirmation || resolveStatementText(state, rule, platform, { ...tplVars, confirm_url: '{confirm_url}' }).includes('{confirm_url}')
      ? '' : resolveStatementText(state, rule, platform, tplVars);
    const stmtPos = (rule && rule.statementPosition) || (state.kami.statements && state.kami.statements[platform] && state.kami.statements[platform].position) || 'bottom';
    const deliveryMessages = [];
    if (rule && rule.againSend) {
      for (const c of allocatedCards) {
        const singleStr = (c.cardPwd && c.cardPwd !== '免密直享' && c.cardPwd !== '免卡密')
          ? `${c.cardNo} ${c.cardPwd}`
          : String(c.cardNo || '');
        if (singleStr) deliveryMessages.push(singleStr);
      }
    }
    if (stmtText && stmtPos === 'top') {
      deliveryMessages.push(stmtText);
    }
    if (mainCardMessage) {
      deliveryMessages.push(mainCardMessage);
    }
    if (stmtText && stmtPos !== 'top') {
      deliveryMessages.push(stmtText);
    }
    if (stmtText) {
      message += `\n【发货声明】${stmtText}`;
    }
    if (rule && rule.againSend) {
      message += `\n【独立复制卡密】${cardSummary}`;
    }

    const deliveryMode = (rule && rule.deliveryMode) || 'virtual_and_im';
    const deliveryModeLabelMap = {
      virtual_and_im: '自动发货+聊天发卡',
      manual_and_im: '手动确认后聊天发卡',
      im_only: '仅聊天窗口发卡',
      status_only: '仅修改发货状态'
    };

    const latencyMs = Math.max(1, Date.now() - startMs);
    order.status = 'shipped';
    order.deliveryMode = deliveryMode;
    order.deliveryModeLabel = deliveryModeLabelMap[deliveryMode] || '自动发货+聊天发卡';
    order.deliveredCard = cardSummary;
    order.deliveredMessage = message;
    order.statementMessage = stmtText || '';
    order.deliveryMessages = deliveryMessages;
    order.latencyMs = latencyMs;
    order.shippedAt = stamp;

    if (rule) {
      rule.hitCount = (rule.hitCount || 0) + 1;
    }

    // A marketplace order has already affected marketplace inventory.
    if (product && !product.xianyuItemId) {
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
      platform,
      orderNo: order.orderNo,
      buyerNick: order.buyerNick,
      productTitle: order.itemTitle || (product ? product.title : '') || '',
      kindName: kindLabel,
      cardSummary,
      stage: 'paid',
      trigger: triggerLabel || '付款后发货',
      deliveryModeLabel: order.deliveryModeLabel,
      latencyMs,
      status: 'delivered',
      createdAt: stamp
    };
    state.kami.records.unshift(record);

    return { ok: true, order, record, allocatedCards, deliveryMode, deliveryMessages };
  }

  function executeOrderStageGift(state, order, stage) {
    const startMs = Date.now();
    const product =
      state.sales.products.find(p =>
        (order.productId && p.id === order.productId) ||
        (order.xianyuItemId && p.xianyuItemId === String(order.xianyuItemId)) ||
        (order.itemTitle && p.title === order.itemTitle)
      ) || (!order.itemTitle && !order.xianyuItemId ? state.sales.products[0] : null);
    const rule = state.kami.consignRules.find(r => r.enabled && r.productId === order.productId);
    if (!rule) {
      return { ok: false, skipped: true, reason: '未配置关联发货规则' };
    }

    const isReceive = stage === 'receive';
    const enabled = isReceive ? rule.receiveGiftEnabled : rule.rateGiftEnabled;
    if (!enabled) {
      return { ok: false, skipped: true, reason: isReceive ? '未开启收货后赠送' : '未开启好评后赠送' };
    }

    const giftType = isReceive ? (rule.receiveGiftType || 'kind') : (rule.rateGiftType || 'kind');
    const giftTargetId = isReceive ? rule.receiveGiftTargetId : rule.rateGiftTargetId;
    const giftText = isReceive ? rule.receiveGiftText : rule.rateGiftText;
    const qtyMode = isReceive ? rule.receiveGiftQuantityMode : rule.rateGiftQuantityMode;
    const giftQty = qtyMode === 'match_buy' ? (order.quantity || 1) : 1;
    const tplId = isReceive ? (rule.receiveGiftTemplateId || 'TP-05') : (rule.rateGiftTemplateId || 'TP-06');
    const postscript = isReceive ? rule.receiveGiftPostscript : rule.rateGiftPostscript;

    const alloc = allocateByTarget(state, giftType, giftTargetId, giftText, giftQty, order.orderNo, order.buyerNick);
    if (!alloc.ok) return alloc;

    const tpl = resolveTemplateById(state, tplId, isReceive ? 'TP-05' : 'TP-06');
    const cardNoJoined = alloc.allocatedCards.map(c => c.cardNo).join(' ; ');
    const cardPwdJoined = alloc.allocatedCards.map(c => c.cardPwd).join(' ; ');
    const cardSummary = alloc.allocatedCards.map(c => `${c.cardNo} / ${c.cardPwd}`).join(' ＋ ');
    const stamp = nowIso();
    const tplContent = tpl ? tpl.content : '{card_no} {card_pwd}';

    let message = renderTemplate(tplContent, {
      card_no: cardNoJoined,
      card_pwd: cardPwdJoined,
      card_info: cardSummary,
      order_no: order.orderNo,
      item_title: order.itemTitle || (product ? product.title : '') || '',
      buyer_nick: order.buyerNick,
      price: order.amount,
      quantity: giftQty,
      postscript: postscript || '',
      send_time: stamp
    });
    if (postscript && !/\{\$?发货附言\}|\{postscript\}/.test(tplContent)) {
      message += `｜${postscript}`;
    }

    const latencyMs = Math.max(1, Date.now() - startMs);
    if (isReceive) {
      order.receiveGiftCard = cardSummary;
      order.receiveGiftMessage = message;
      order.receiveGiftAt = stamp;
      rule.receiveGiftCount = (rule.receiveGiftCount || 0) + 1;
    } else {
      order.rateGiftCard = cardSummary;
      order.rateGiftMessage = message;
      order.rateGiftAt = stamp;
      rule.rateGiftCount = (rule.rateGiftCount || 0) + 1;
    }

    const record = {
      id: nextId(state, 'RC'),
      platform: order.platform || 'xianyu',
      orderNo: order.orderNo,
      buyerNick: order.buyerNick,
      productTitle: order.itemTitle || (product ? product.title : '') || '',
      kindName: alloc.kindLabel,
      cardSummary,
      stage: isReceive ? 'receive_gift' : 'rate_gift',
      trigger: isReceive ? '收货后赠送' : '好评后赠送',
      deliveryModeLabel: '聊天窗口赠礼',
      latencyMs,
      status: 'delivered',
      createdAt: stamp
    };
    state.kami.records.unshift(record);

    return { ok: true, giftStage: stage, cardSummary, message, record, allocatedCards: alloc.allocatedCards };
  }

  function parseBatchCards(rawText, kindId, existingStock, allowDuplicates = false) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    const existingMd5 = new Set(existingStock.filter(s => s.kindId === kindId).map(s => s.md5));
    const batchMd5 = new Set();
    const added = [];
    const duplicates = [];

    for (const line of lines) {
      let cardNo = line;
      let cardPwd = '';
      const dashMatch = line.split('----').map(s => s.trim()).filter(Boolean);
      if (dashMatch.length >= 2) {
        cardNo = dashMatch[0];
        cardPwd = dashMatch.slice(1).join(' ');
      } else {
        const delimMatch = line.match(/^([^\s,|;\t]+)[\s,|;\t]+(.+)$/);
        if (delimMatch) {
          cardNo = delimMatch[1].trim();
          cardPwd = delimMatch[2].trim();
        }
      }
      const md5 = fnv1aHex(`${kindId}:${cardNo}:${cardPwd}`);
      if (!allowDuplicates && (existingMd5.has(md5) || batchMd5.has(md5))) {
        duplicates.push({ cardNo, cardPwd, md5 });
        continue;
      }
      batchMd5.add(md5);
      added.push({ cardNo, cardPwd, md5 });
    }
    return { added, duplicates, totalInput: lines.length };
  }

  function matchAutoReply(state, message, shopId, scene, productId, countHit = true) {
    const text = String(message || '').trim();
    if (!text) return { matched: false };
    if (state.common.automation && state.common.automation.autoReplyEnabled === false) {
      return { matched: false, disabled: true };
    }

    const rules = state.common.autoReplies;
    for (const rule of [...rules.filter(r => r.matchType !== 'any'), ...rules.filter(r => r.matchType === 'any')]) {
      if (!rule.enabled) continue;
      if (rule.shopId && rule.shopId !== 'ALL' && rule.shopId !== shopId) continue;
      if (scene && rule.scene && rule.scene !== 'ALL' && rule.scene !== scene) continue;
      if (rule.productId && rule.productId !== 'ALL' && rule.productId !== productId) continue;

      const tokens = String(rule.keyword || '')
        .split('|')
        .map(t => t.trim())
        .filter(Boolean);

      const hit = rule.matchType === 'any' || tokens.some(token => {
        if (rule.matchType === 'exact') return text === token;
        if (rule.matchType === 'regex') {
          try { return new RegExp(token, 'i').test(text); } catch (_) { return text.includes(token); }
        }
        return text.toLowerCase().includes(token.toLowerCase());
      });

      if (hit) {
        if (countHit) { rule.hitCount = (rule.hitCount || 0) + 1; rule.lastHitAt = nowIso(); }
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

  const DEFAULT_BARGAIN_WORDS = '能便宜|可以便宜|便宜点|便宜吗|最低价|最低多少|少一点|少点|小刀|能刀|可以刀|可刀|刀吗|还价|能优惠|优惠吗|改价';
  const isClockTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

  function getReplyTemplate(state, reference) {
    if (typeof reference !== 'string' || !reference) return null;
    if (reference.startsWith('rule:')) {
      const rule = state.common.autoReplies.find(r => r.id === reference.slice(5));
      return rule?.enabled && rule.reply?.trim() ? { content: rule.reply, name: rule.keyword || '任意消息' } : null;
    }
    return state.kami.templates.find(t => t.id === reference && t.type === 'reply' && t.enabled !== false && t.content?.trim()) || null;
  }

  function matchProductReply(state, product, message, time) {
    const text = String(message || '').trim();
    const settings = product?.smartReply;
    if (!text || !settings || product.platform === 'taobao' || state.common.automation?.autoReplyEnabled === false) return { matched: false };
    const bargain = getReplyTemplate(state, settings.bargainTemplateId);
    const words = (settings.keywords ?? DEFAULT_BARGAIN_WORDS).split('|').filter(Boolean);
    if (bargain && (settings.matchType === 'any' || words.some(word => text.toLowerCase().includes(word.toLowerCase())))) {
      return { matched: true, reply: bargain.content, scenario: settings.matchType === 'any' ? '任意消息回复' : '不砍价回复' };
    }
    const offline = getReplyTemplate(state, settings.offlineTemplateId);
    if (!offline) return { matched: false };
    const { onlineStart = '09:00', onlineEnd = '18:00' } = settings;
    let away = settings.offlineMode === 'always';
    if (!away && Number.isFinite(time) && isClockTime(onlineStart) && isClockTime(onlineEnd) && onlineStart !== onlineEnd) {
      const chinaClock = new Date(time + 8 * 3600000).toISOString().slice(11, 16);
      const online = onlineStart < onlineEnd
        ? chinaClock >= onlineStart && chinaClock < onlineEnd
        : chinaClock >= onlineStart || chinaClock < onlineEnd;
      away = !online;
    }
    return away ? { matched: true, reply: offline.content, scenario: '不在线回复' } : { matched: false };
  }

  function getOverviewMetrics(state, scope = 'ALL') {
    const inScope = item => scope === 'ALL' || (item.platform || 'xianyu') === scope;
    const orders = state.sales.orders.filter(inScope);
    const shops = state.sales.shops.filter(inScope);
    const refunds = state.sales.refunds.filter(inScope);
    const records = state.kami.records.filter(inScope);
    const todayPrefix = nowIso().slice(0, 10);
    const hasLocalToday = orders.some(o => String(o && o.createdAt || '').slice(0, 10) === todayPrefix);
    const allDatePrefixes = state.sales.orders
      .map(o => String(o && o.createdAt || '').slice(0, 10))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const activeDatePrefix = hasLocalToday
      ? todayPrefix
      : (allDatePrefixes[allDatePrefixes.length - 1] || todayPrefix);
    const isValidRevenueOrder = (o) =>
      o &&
      o.status !== 'blocked' &&
      o.status !== 'refunded' &&
      o.status !== 'refunding' &&
      o.status !== 'closed' &&
      o.status !== 'pending_pay' &&
      o.status !== 'wait_pay';
    const todayValidOrders = orders.filter(o =>
      isValidRevenueOrder(o) &&
      (!o.createdAt || String(o.createdAt).slice(0, 10) === activeDatePrefix)
    );
    const orderRevenue = todayValidOrders.reduce((s, o) => s + Number(o.amount || 0), 0);
    const hasOrderDates = orders.some(o => Boolean(o && o.createdAt));
    const shopRevenue = hasOrderDates ? 0 : shops.reduce((s, x) => s + Number(x.todayRevenue || 0), 0);
    const totalRevenue = Math.max(shopRevenue, orderRevenue);
    const totalOrders = orders.length;
    const deliveredOrders = orders.filter(o =>
      o.status === 'shipped' || o.status === 'completed' || o.status === 'rated'
    ).length;
    const unsoldCards = state.kami.stock.filter(s => s.status === 'unsold').length;
    const soldCards = state.kami.stock.filter(s => s.status === 'sold').length;
    const avgLatency = records.length
      ? Math.round(records.reduce((s, r) => s + (r.latencyMs || 80), 0) / records.length)
      : 0;
    const pendingRefunds = refunds.filter(r => r.status === 'pending').length;
    const xianyuShops = shops.filter(s => (s.platform || 'xianyu') === 'xianyu').length;
    const taobaoShops = shops.filter(s => s.platform === 'taobao').length;
    const xianyuOrders = orders.filter(o => (o.platform || 'xianyu') === 'xianyu').length;
    const taobaoOrders = orders.filter(o => o.platform === 'taobao').length;
    const giftDispatchedCount = records.filter(r => r.stage === 'receive_gift' || r.stage === 'rate_gift').length;

    return {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalOrders,
      deliveredOrders,
      unsoldCards,
      soldCards,
      avgLatency,
      pendingRefunds,
      xianyuShops,
      taobaoShops,
      xianyuOrders,
      taobaoOrders,
      giftDispatchedCount
    };
  }

  function updateShopConnection(shop, profile = {}) {
    const owner = String(profile.authenticatedUserId || '');
    const mismatch = Boolean(profile.authorizationMismatch || (owner && owner !== String(shop.sellerId)));
    if (profile.authorizationExpired || profile.authExpired) {
      shop.authStatus = 'expired'; shop.online = false; shop.imConnected = false;
      shop.identitySyncError = '登录已失效，请重新扫码'; return;
    }
    if (mismatch) {
      shop.authStatus = 'mismatch'; shop.online = false; shop.imConnected = false;
      shop.identitySyncError = '授权账号不匹配，请重新扫码'; return;
    }
    if (profile.authorizationVerified === true && (!owner || owner === String(shop.sellerId))) {
      shop.authStatus = 'authorized'; shop.online = true;
      shop.authorizationUid = String(shop.sellerId); shop.authorizationVerifiedAt = nowIso();
      if (shop.identityUid === String(shop.sellerId)) shop.identitySyncError = '';
    } else if (!shop.authStatus) { shop.authStatus = 'unverified'; shop.online = false; }
    if (profile.imConnected != null) shop.imConnected = Boolean(profile.imConnected);
  }

  function syncSingleShopState(state, shop, payload = {}) {
    if (!shop) return { ok: false, error: '店铺不存在' };
    const profile = payload.remoteProfile || {};
    const sellerId = String(profile.sellerId || '').trim();
    if (sellerId && shop.sellerId && sellerId !== String(shop.sellerId)) {
      return { ok: false, error: '返回的卖家账号与已授权店铺不一致' };
    }
    if (profile.identityVerified === true && (!profile.identityUid || String(profile.identityUid) !== (sellerId || String(shop.sellerId || '')))) {
      return { ok: false, error: '店铺昵称所属账号与已授权店铺不一致' };
    }
    const platform = shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    shop.platform = platform;
    updateShopConnection(shop, profile);
    if (profile.officialPolishState && !profile.authorizationMismatch) dispatch(state, 'shop.polish.update', { id: shop.id, state: profile.officialPolishState });
    shop.lastSyncAt = nowIso();
    shop.syncCount = (shop.syncCount || 0) + 1;

    if (payload.cookies && !profile.authorizationMismatch) shop.cookies = String(payload.cookies);
    if (payload.mtopToken) shop.mtopToken = String(payload.mtopToken).slice(0, 16);
    if (payload.remoteProfile) {
      if (payload.remoteProfile.mtopToken) {
        shop.mtopToken = String(payload.remoteProfile.mtopToken).slice(0, 16);
      }
      const accountNick = shopName(profile.accountNick);
      const memberId = shopName(profile.memberId);
      if (accountNick) shop.accountNick = accountNick;
      if (memberId) shop.memberId = memberId;
      if (sellerId) shop.sellerId = sellerId;
      applyShopProfile(shop, profile);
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
    const remoteItemIdSet = new Set();
    for (const item of remoteItems) {
      const itemId = String(item.xianyuItemId || item.itemId || '');
      if (!itemId && !item.title) continue;
      if (itemId && remoteItemIdSet.has(itemId)) continue;
      if (itemId) remoteItemIdSet.add(itemId);
      const stock = normalizeStock(item.stock);
      const existing = state.sales.products.find(p => p.shopId === shop.id && (
        itemId ? String(p.xianyuItemId || '') === itemId : p.title === item.title
      ));
      if (existing) {
        existing.shopId = shop.id;
        if (itemId) existing.remoteSyncedAt = shop.lastSyncAt;
        if (item.title) existing.remoteTitle = existing.title = String(item.title);
        if (itemId) existing.xianyuItemId = itemId;
        existing.price = Number(item.price || existing.price);
        if (item.originalPrice != null) existing.originalPrice = Number(item.originalPrice);
        if (stock !== null) {
          existing.stock = stock;
          existing.stockSyncedAt = shop.lastSyncAt;
          delete existing.stockSyncError;
        } else {
          if (!existing.stockSyncedAt) existing.stock = null;
          existing.stockSyncError = item.stockSyncError || '平台未返回库存';
        }
        if (item.sales != null) existing.sales = Number(item.sales);
        if (item.wantCnt != null) existing.wantCnt = Number(item.wantCnt);
        if (item.browseCnt != null) existing.browseCnt = Number(item.browseCnt);
        if (item.picUrl) existing.picUrl = String(item.picUrl);
        if (item.desc) existing.desc = String(item.desc);
        if (item.categoryId) existing.categoryId = String(item.categoryId);
        if (Array.isArray(item.tags) && item.tags.length) existing.tags = item.tags;
        if (item.kindId) existing.kindId = item.kindId;
        if (item.online !== false) existing.listType = 'on-sale';
        else if (existing.online) existing.listType = 'manual-down';
        existing.online = item.online !== false;
        existing.platform = platform;
        syncedProducts++;
      } else {
        const prod = {
          id: nextId(state, 'PD'),
          platform,
          xianyuItemId: itemId,
          remoteSyncedAt: itemId ? shop.lastSyncAt : '',
          shopId: shop.id,
          title: String(item.title || ''),
          remoteTitle: String(item.title || ''),
          price: Number(item.price || 0),
          originalPrice: Number(item.originalPrice || 0),
          stock,
          stockSyncedAt: stock === null ? '' : shop.lastSyncAt,
          stockSyncError: stock === null ? item.stockSyncError || '平台未返回库存' : '',
          transferAwaitingLink: platform === 'xianyu' && state.sales.transfers.some(t => t.targetShopId === shop.id && t.status === 'draft'),
          kindId: item.kindId || '',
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
          listType: item.online === false ? 'manual-down' : 'on-sale',
          specText: String(item.specText || '默认规格'),
          sales: Number(item.sales || 0)
        };
        state.sales.products.unshift(prod);
        if (prod.kindId) {
          state.kami.consignRules.unshift(buildConsignRuleObject(state, {
            platform,
            name: `${prod.title.slice(0, 12)}自动发`,
            productId: prod.id,
            targetType: 'kind',
            targetId: prod.kindId
          }));
        }
        syncedProducts++;
      }
    }
    if (Array.isArray(payload.remoteItems)) {
      for (const p of state.sales.products) {
        if (p.shopId !== shop.id || !p.xianyuItemId || !p.online || remoteItemIdSet.has(String(p.xianyuItemId))) continue;
        if (payload.remoteItemsComplete !== true) {
          if (p.stockSyncedAt) p.stockSyncError = '本次未收到该商品的库存';
          continue;
        }
        // Keep the listing's rule binding for paid orders that arrive after the listing leaves the active catalog.
        p.online = false;
        p.listType = 'auto-down';
      }
    }
    const shopProdCount = state.sales.products.filter(p => p.shopId === shop.id && p.online).length;
    if (remoteItems.length > 0 || !shop.onSaleCount || shopProdCount > shop.onSaleCount) {
      shop.onSaleCount = shopProdCount;
    }

    const remoteOrders = Array.isArray(payload.remoteOrders) ? payload.remoteOrders : [];
    for (const ro of remoteOrders) {
      if (!ro.orderNo) continue;
      if (ro.platform && ro.platform !== platform) continue;
      if (shop.sellerId && ro.sellerUserId && String(shop.sellerId) !== String(ro.sellerUserId)) continue;
      const currentShopProds = state.sales.products.filter(p => p.shopId === shop.id);
      const matchedProd = ro.xianyuItemId
        ? currentShopProds.find(p => String(p.xianyuItemId || '') === String(ro.xianyuItemId))
        : null;
      const targetShop = shop;
      const exists = state.sales.orders.find(o => o.shopId === shop.id && o.orderNo === String(ro.orderNo));
      if (exists) {
        if (ro.sessionId) exists.sessionId = String(ro.sessionId);
        if (ro.cid) exists.cid = String(ro.cid);
        if (ro.buyerUserId) exists.buyerUserId = String(ro.buyerUserId);
        if (ro.sellerUserId) exists.sellerUserId = String(ro.sellerUserId);
        if (ro.xianyuItemId) exists.xianyuItemId = String(ro.xianyuItemId);
        if (ro.itemTitle) exists.itemTitle = String(ro.itemTitle);
        exists.productId = matchedProd ? matchedProd.id : (ro.xianyuItemId || ro.itemTitle ? '' : exists.productId);
        if (ro.createdAt) exists.createdAt = String(ro.createdAt);
        if (ro.buyerNick && (!exists.buyerNick || exists.buyerNick === exists.buyerUserId || /新消息|评价|补充凭证|已发货/.test(exists.buyerNick))) {
          exists.buyerNick = String(ro.buyerNick);
        }
        if (ro.statusName) exists.statusName = String(ro.statusName);
        if (ro.statusTips) exists.statusTips = String(ro.statusTips);
        if (ro.latestNotice) exists.latestNotice = String(ro.latestNotice);
        if (['refunding', 'refunded', 'closed'].includes(ro.status) ||
            (['pending_pay', 'wait_pay'].includes(exists.status) && ro.status === 'pending_ship') ||
            (exists.status === 'pending_ship' && ['shipped', 'completed', 'rated'].includes(ro.status))) {
          exists.status = ro.status;
        }
        if (ro.status === 'pending_ship' && exists.status === 'pending_ship' && targetShop.autoDeliver && !exists.deliveredMessage) {
          const dRes = executeOrderAutoDelivery(state, exists.id, platform === 'taobao' ? '淘宝付款自动发' : '闲鱼付款自动发');
          if (dRes.ok) delete exists.autoDeliveryError;
          else exists.autoDeliveryError = dRes.reason || dRes.error || '自动发货未完成';
          if (dRes.ok) {
            autoDeliveredOrders++;
            autoDeliveredList.push({
              shopId: targetShop.id,
              orderId: exists.id,
              orderNo: exists.orderNo,
              xianyuItemId: exists.xianyuItemId || '',
              sessionId: exists.sessionId || '',
              cid: exists.cid || '',
              buyerUserId: exists.buyerUserId || '',
              sellerUserId: exists.sellerUserId || targetShop.sellerId || '',
              buyerNick: exists.buyerNick,
              deliveryMode: dRes.deliveryMode || 'virtual_and_im',
              message: exists.deliveredMessage,
              messages: dRes.deliveryMessages || [exists.deliveredMessage]
            });
          }
        } else if (ro.status === 'completed' && exists.status === 'shipped') {
          exists.status = 'completed';
          executeOrderStageGift(state, exists, 'receive');
        }
        continue;
      }
      const ord = {
        id: nextId(state, 'OD'),
        platform,
        orderNo: String(ro.orderNo),
        shopId: targetShop.id,
        productId: matchedProd ? matchedProd.id : '',
        xianyuItemId: String(ro.xianyuItemId || (matchedProd ? matchedProd.xianyuItemId : '') || ''),
        itemTitle: String(ro.itemTitle || (matchedProd ? matchedProd.title : '') || ''),
        sessionId: String(ro.sessionId || ''),
        cid: String(ro.cid || ''),
        buyerUserId: String(ro.buyerUserId || ''),
        sellerUserId: String(ro.sellerUserId || targetShop.sellerId || ''),
        buyerNick: String(ro.buyerNick || ''),
        amount: Number(ro.amount || (matchedProd ? matchedProd.price : 0)),
        quantity: Number(ro.quantity || 1),
        status: ro.status || 'pending_pay',
        statusName: String(ro.statusName || ''),
        statusTips: String(ro.statusTips || ''),
        latestNotice: String(ro.latestNotice || ''),
        flagColor: ro.flagColor || '',
        sellerRemark: ro.sellerRemark || '',
        deliveredCard: ro.deliveredCard || '',
        deliveredMessage: ro.deliveredMessage || '',
        statementMessage: ro.statementMessage || '',
        deliveryMessages: Array.isArray(ro.deliveryMessages) ? ro.deliveryMessages : [],
        receiveGiftCard: '',
        rateGiftCard: '',
        latencyMs: 0,
        createdAt: ro.createdAt || nowIso(),
        shippedAt: ro.shippedAt || ''
      };
      state.sales.orders.unshift(ord);
      syncedOrders++;
      if (ord.status === 'pending_ship' && targetShop.autoDeliver) {
        const dRes = executeOrderAutoDelivery(state, ord.id, platform === 'taobao' ? '淘宝付款自动发' : '闲鱼付款自动发');
        if (dRes.ok) delete ord.autoDeliveryError;
        else ord.autoDeliveryError = dRes.reason || dRes.error || '自动发货未完成';
        if (dRes.ok) {
          autoDeliveredOrders++;
          autoDeliveredList.push({
            shopId: targetShop.id,
            orderId: ord.id,
            orderNo: ord.orderNo,
            xianyuItemId: ord.xianyuItemId || '',
            sessionId: ord.sessionId || '',
            cid: ord.cid || '',
            buyerUserId: ord.buyerUserId || '',
            sellerUserId: ord.sellerUserId || targetShop.sellerId || '',
            buyerNick: ord.buyerNick,
            deliveryMode: dRes.deliveryMode || 'virtual_and_im',
            message: ord.deliveredMessage,
            messages: dRes.deliveryMessages || [ord.deliveredMessage]
          });
        }
      }
    }

    const remoteRefunds = Array.isArray(payload.remoteRefunds) ? payload.remoteRefunds : [];
    for (const rf of remoteRefunds) {
      if (!rf.refundNo) continue;
      const exists = state.sales.refunds.find(r => r.refundNo === String(rf.refundNo) || (rf.orderNo && r.orderNo === String(rf.orderNo)));
      const relatedOrder = state.sales.orders.find(o => o.orderNo === String(rf.orderNo || ''));
      const rfShop = (rf.sellerUserId && state.sales.shops.find(s => String(s.sellerId || '') === String(rf.sellerUserId))) ||
        (relatedOrder && state.sales.shops.find(s => s.id === relatedOrder.shopId)) ||
        shop;
      if (exists) {
        exists.shopId = rfShop.id;
        if (rf.disputeId) exists.disputeId = String(rf.disputeId);
        if (rf.xianyuItemId) exists.xianyuItemId = String(rf.xianyuItemId);
        if (rf.itemTitle) exists.itemTitle = String(rf.itemTitle);
        if (rf.buyerNick) exists.buyerNick = String(rf.buyerNick);
        if (rf.buyerUserId) exists.buyerUserId = String(rf.buyerUserId);
        if (rf.sessionId) exists.sessionId = String(rf.sessionId);
        if (rf.cid) exists.cid = String(rf.cid);
        if (rf.amount) exists.amount = Number(rf.amount);
        if (rf.reason) exists.reason = String(rf.reason);
        if (rf.refundType) exists.refundType = String(rf.refundType);
        if (rf.applyTime) exists.applyTime = String(rf.applyTime);
        if (rf.statusTitle) exists.statusTitle = String(rf.statusTitle);
        if (rf.latestNotice) exists.latestNotice = String(rf.latestNotice);
        if (rf.myClaim) exists.myClaim = String(rf.myClaim);
        if (Array.isArray(rf.progressNodes) && rf.progressNodes.length > 0) {
          exists.progressNodes = rf.progressNodes;
        }
        if ((relatedOrder && (relatedOrder.deliveredCard || relatedOrder.status !== 'pending_ship')) || rf.disputeId) {
          if (exists.cardStatus === 'unsold') exists.cardStatus = 'sold';
        }
        if (rf.refundClosed || /关闭|成功|完结|完成/.test(String(rf.statusTitle || ''))) {
          exists.status = /拒绝|关闭/.test(String(rf.statusTitle || '')) ? 'rejected' : 'agreed';
        }
        continue;
      }
      const autoAgree = Boolean(state.common.automation.autoAgreeUnshippedRefund && (!relatedOrder || relatedOrder.status === 'pending_ship'));
      const isShippedOrDispute = Boolean((relatedOrder && (relatedOrder.deliveredCard || relatedOrder.status !== 'pending_ship')) || rf.disputeId);
      const item = {
        id: nextId(state, 'RF'),
        platform,
        refundNo: String(rf.refundNo),
        disputeId: String(rf.disputeId || ''),
        orderNo: String(rf.orderNo || ''),
        xianyuItemId: String(rf.xianyuItemId || (relatedOrder && relatedOrder.xianyuItemId) || ''),
        itemTitle: String(rf.itemTitle || (relatedOrder && relatedOrder.itemTitle) || ''),
        shopId: rfShop.id,
        buyerNick: String(rf.buyerNick || ''),
        buyerUserId: String(rf.buyerUserId || ''),
        sessionId: String(rf.sessionId || ''),
        cid: String(rf.cid || ''),
        amount: Number(rf.amount || 0),
        reason: String(rf.reason || '买家申请退款'),
        refundType: String(rf.refundType || '退款'),
        applyTime: String(rf.applyTime || ''),
        statusTitle: String(rf.statusTitle || '售后处理中'),
        latestNotice: String(rf.latestNotice || ''),
        myClaim: String(rf.myClaim || ''),
        progressNodes: Array.isArray(rf.progressNodes) ? rf.progressNodes : [],
        cardStatus: isShippedOrDispute ? 'sold' : 'unsold',
        status: rf.refundClosed ? 'agreed' : (autoAgree ? 'agreed' : 'pending'),
        createdAt: rf.applyTime || nowIso()
      };
      state.sales.refunds.unshift(item);
      syncedRefunds++;
    }

    // Recompute each shop's todayOrders and todayRevenue accurately from today's valid orders
    const todayPrefix = nowIso().slice(0, 10);
    const hasLocalToday = state.sales.orders.some(o => String(o && o.createdAt || '').slice(0, 10) === todayPrefix);
    const allDatePrefixes = state.sales.orders
      .map(o => String(o && o.createdAt || '').slice(0, 10))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const activeDatePrefix = hasLocalToday
      ? todayPrefix
      : (allDatePrefixes[allDatePrefixes.length - 1] || todayPrefix);
    for (const s of state.sales.shops) {
      const sTodayOrds = state.sales.orders.filter(o =>
        o.shopId === s.id &&
        String(o.createdAt || '').slice(0, 10) === activeDatePrefix &&
        !['blocked', 'refunded', 'refunding', 'closed', 'pending_pay', 'wait_pay'].includes(o.status)
      );
      s.todayOrders = sTodayOrds.length;
      s.todayRevenue = Number(sTodayOrds.reduce((sum, o) => sum + Number(o.amount || 0), 0).toFixed(2));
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
    if (!state.kami.categories) {
      state.kami.categories = ['默认分类', '影视会员', '游戏点卡', '软件激活码', '网盘资源', '赠品福利'];
    }
    if (!state.kami.statements) {
      state.kami.statements = createInitialState().kami.statements;
    }
    if (!Array.isArray(state.kami.statementList)) {
      state.kami.statementList = createInitialState().kami.statementList;
    }
    if (!state.sales.republishRules) state.sales.republishRules = [];
    if (!state.sales.automaticRules) state.sales.automaticRules = [];
    if (!state.sales.productLogs) state.sales.productLogs = [];
    if (!state.sales.addressChanges) state.sales.addressChanges = [];
    if (!state.sales.freightTemplates) state.sales.freightTemplates = [];
    if (!state.sales.addresses) state.sales.addresses = [];
    if (!state.sales.autoRefundRules) state.sales.autoRefundRules = [];
    if (!state.sales.transfers) state.sales.transfers = [];
    if (!state.common.worryFree) state.common.worryFree = createInitialState().common.worryFree;
    if (!state.common.forms) state.common.forms = [];
    if (!state.common.accounts) state.common.accounts = [];
    if (!state.common.soundConfig) state.common.soundConfig = createInitialState().common.soundConfig;
    if (!state.common.securityConfig) state.common.securityConfig = createInitialState().common.securityConfig;
    if (!state.common.orderAutoMsgConfig) state.common.orderAutoMsgConfig = createInitialState().common.orderAutoMsgConfig;
    if (!state.common.logs) state.common.logs = [];

    switch (action) {
      case 'meta.setPlatformScope': {
        const scope = payload.platformScope;
        if (!['ALL', 'xianyu', 'taobao'].includes(scope)) return { ok: false, error: '无效的平台范围' };
        state.meta.platformScope = scope;
        const { activeView, activeSubView } = state.meta;
        if ((activeView === 'shops' && ['all', 'xianyu', 'taobao'].includes(activeSubView)) ||
            (activeView === 'orders' && ['xianyu', 'taobao'].includes(activeSubView))) {
          state.meta.activeSubView = scope === 'ALL' ? 'all' : scope;
        } else if (activeView === 'consign' && scope !== 'ALL' && ['xianyu-list', 'taobao-list'].includes(activeSubView)) {
          state.meta.activeSubView = scope + '-list';
        }
        return { ok: true, meta: state.meta };
      }
      case 'nav.set': {
        if (payload.section) state.meta.activeSection = payload.section;
        if (payload.view) state.meta.activeView = payload.view;
        if (payload.subView !== undefined) state.meta.activeSubView = payload.subView;
        if (['ALL', 'xianyu', 'taobao'].includes(payload.platformScope)) state.meta.platformScope = payload.platformScope;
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
        const profile = payload.remoteProfile || {};
        const nick = shopName(payload.nick, profile.platformShopName, profile.shopName, profile.platformNickname, profile.displayName, profile.nick);
        const memberId = shopName(payload.memberId, profile.memberId, profile.accountNick);
        if (!nick && !memberId) {
          return { ok: false, error: '请输入店铺名称或卖家账号' };
        }
        const shop = {
          id: nextId(state, 'SH'),
          platform,
          nick: nick || memberId,
          memberId,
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
          remoteItemsComplete: payload.remoteItemsComplete,
              remoteOrders: payload.remoteOrders
            });
        return { ok: true, shop, sync: syncRes };
      }
      case 'shop.authorizeQr': {
        const platform = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        const rp = payload.remoteProfile || {};
        if (rp.authorizationMismatch) return { ok: false, error: '登录会话与扫码账号不一致，请重新扫码授权' };
        const sellerId = String(payload.sellerId || rp.sellerId || '').trim();
        if (rp.sellerId && sellerId !== String(rp.sellerId).trim()) {
          return { ok: false, error: '返回的卖家账号与授权账号不一致' };
        }
        if (rp.identityVerified === true && (!rp.identityUid || String(rp.identityUid) !== sellerId)) {
          return { ok: false, error: '店铺昵称所属账号与授权账号不一致' };
        }
        const nick = shopName(rp.platformShopName, rp.shopName, rp.platformNickname, rp.displayName, rp.nick, payload.nick);
        const memberId = shopName(rp.memberId, payload.memberId, rp.accountNick) || sellerId;
        const accountNick = shopName(rp.accountNick);
        const accountKeys = [memberId, accountNick].filter(Boolean);
        let shop = payload.shopId
          ? state.sales.shops.find(x => x.id === payload.shopId)
          : (sellerId && state.sales.shops.find(x => x.platform === platform && String(x.sellerId || '') === sellerId)) ||
            state.sales.shops.find(x => x.platform === platform && (!sellerId || !x.sellerId) &&
              accountKeys.some(key => key === x.accountNick || key === x.memberId));
        if (payload.shopId && (!shop || shop.platform !== platform ||
            (sellerId && shop.sellerId && sellerId !== String(shop.sellerId)))) {
          return { ok: false, error: '请使用原店铺账号更新授权。其他账号可另行添加。' };
        }
        const hasCookieAuth = Boolean(payload.cookies && String(payload.cookies).trim());
        if (!shop && !nick && !memberId && !hasCookieAuth) {
          return { ok: false, error: '未获取到有效的店铺账号信息' };
        }
        if (!shop) {
          shop = {
            id: nextId(state, 'SH'),
            platform,
            nick,
            accountNick,
            memberId,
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
          if (!shop.nick && nick) shop.nick = nick;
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
          remoteItemsComplete: payload.remoteItemsComplete,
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
        if (payload.displayNameOverride != null) s.displayNameOverride = shopName(payload.displayNameOverride);
        if (payload.memberId != null) s.memberId = String(payload.memberId).trim() || s.memberId;
        if (payload.sellerId != null) s.sellerId = String(payload.sellerId).trim();
        if (payload.cookies != null) s.cookies = String(payload.cookies).trim();
        if (payload.appKey != null) s.appKey = String(payload.appKey).trim();
        if (payload.appSecret != null) s.appSecret = String(payload.appSecret).trim();
        return { ok: true, shop: s };
      }
      case 'shop.polish.update': {
        const shop = state.sales.shops.find(s => s.id === payload.id);
        if (!shop) return { ok: false, error: '店铺不存在' };
        if (!getShopPolishState({ ...shop, officialPolishState: payload.state }).verified) return { ok: false, error: '官方一键擦亮状态未经核验' };
        shop.officialPolishState = { ...payload.state };
        if (payload.submittedAt && getShopPolishState(shop).completed) shop.lastOfficialPolishedAt = String(payload.submittedAt);
        return { ok: true, shop };
      }
      case 'shop.connection.update': {
        const shop = state.sales.shops.find(s => s.id === payload.id);
        if (!shop) return { ok: false, error: '店铺不存在' };
        updateShopConnection(shop, payload);
        if (payload.cookies && shop.authStatus === 'authorized' && String(payload.authenticatedUserId) === String(shop.sellerId)) shop.cookies = String(payload.cookies);
        return { ok: true, shop };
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
            autoDeliveredOrders: results.reduce((a, b) => a + (b.autoDeliveredOrders || 0), 0),
            autoDeliveredList: results.reduce((acc, b) => acc.concat(b.autoDeliveredList || []), [])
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
        p.listType = p.online ? 'on-sale' : 'manual-down';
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
          kindId: payload.kindId || '',
          groupId: payload.groupId || '',
          picUrl: String(payload.picUrl || '').trim(),
          desc: String(payload.desc || title).trim(),
          categoryId: String(payload.categoryId || '').trim(),
          tags: Array.isArray(itemTags(payload.tags)) ? itemTags(payload.tags) : [],
          wantCnt: Number(payload.wantCnt || 0),
          browseCnt: Number(payload.browseCnt || 0),
          autoPolish: platform === 'xianyu',
          autoRestock: true,
          online: payload.online !== false,
          listType: payload.listType || (payload.online === false ? 'drafts' : 'on-sale'),
          specText: String(payload.specText || '默认规格'),
          sales: 0
        };
        state.sales.products.unshift(prod);
        if (prod.kindId) {
          state.kami.consignRules.unshift(buildConsignRuleObject(state, {
            platform,
            name: `${prod.title.slice(0, 12)}自动发`,
            productId: prod.id,
            targetType: 'kind',
            targetId: prod.kindId
          }));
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
        if (payload.online != null) {
          p.online = Boolean(payload.online);
          if (!payload.listType) p.listType = p.online ? 'on-sale' : 'manual-down';
        }
        if (payload.listType != null) {
          p.listType = String(payload.listType);
          p.online = p.listType === 'on-sale' || p.listType === 'auction';
        }
        if (payload.specText != null) p.specText = String(payload.specText).trim();
        if (payload.kindId != null) {
          p.kindId = String(payload.kindId);
          if (p.kindId) {
            let rule = state.kami.consignRules.find(r => r.productId === p.id);
            if (rule) {
              rule.targetType = 'kind';
              rule.contentMode = 'kind';
              rule.targetId = p.kindId;
              rule.enabled = true;
            } else {
              state.kami.consignRules.unshift(buildConsignRuleObject(state, {
                platform: p.platform || 'xianyu',
                name: `${p.title.slice(0, 12)}自动发`,
                productId: p.id,
                targetType: 'kind',
                targetId: p.kindId
              }));
            }
          }
        }
        return { ok: true, product: p };
      }
      case 'product.reply.save': {
        const product = state.sales.products.find(p => p.id === payload.id);
        if (!product || product.platform === 'taobao') return { ok: false, error: '智能回复仅支持闲鱼商品' };
        const bargainTemplateId = String(payload.bargainTemplateId || '');
        const offlineTemplateId = String(payload.offlineTemplateId || '');
        const matchType = payload.matchType ?? product.smartReply?.matchType ?? 'contains';
        if (!['contains', 'any'].includes(matchType)) return { ok: false, error: '请选择有效的回复触发方式' };
        if ([bargainTemplateId, offlineTemplateId].some(id => id && !getReplyTemplate(state, id))) {
          return { ok: false, error: '所选回复模板已停用或不存在，请重新选择' };
        }
        const keywords = [...new Set(String(payload.keywords ?? DEFAULT_BARGAIN_WORDS).split(/[|、，,\n]+/).map(v => v.trim()).filter(Boolean))].join('|');
        if (bargainTemplateId && matchType !== 'any' && !keywords) return { ok: false, error: '请至少填写一个砍价关键词' };
        const offlineMode = payload.offlineMode === 'always' ? 'always' : 'schedule';
        const onlineStart = String(payload.onlineStart ?? '09:00');
        const onlineEnd = String(payload.onlineEnd ?? '18:00');
        if (offlineTemplateId && offlineMode === 'schedule' && (!isClockTime(onlineStart) || !isClockTime(onlineEnd) || onlineStart === onlineEnd)) {
          return { ok: false, error: '请选择不同的在线开始和结束时间' };
        }
        product.smartReply = { bargainTemplateId, offlineTemplateId, keywords, matchType, offlineMode, onlineStart, onlineEnd };
        if ((bargainTemplateId || offlineTemplateId) && payload.enableLive === true) {
          state.common.automation.autoReplyEnabled = true;
        }
        return { ok: true, product };
      }
      case 'product.templates.save': {
        const product = state.sales.products.find(p => p.id === payload.id);
        if (!product) return { ok: false, error: '商品不存在' };
        const descriptionId = String(payload.descriptionId || '');
        const freightId = String(payload.freightId || '');
        const reviewId = String(payload.reviewId || '');
        const available = (id, type) => state.kami.templates.some(t => t.id === id && t.type === type && t.enabled !== false);
        if ((descriptionId && !available(descriptionId, 'description')) || (reviewId && !available(reviewId, 'autorate')) ||
            (freightId && !available(freightId, 'shipping') && !state.sales.freightTemplates.some(t => t.id === freightId))) {
          return { ok: false, error: '有模板已停用或不存在，请重新选择' };
        }
        product.templates = { descriptionId, freightId, reviewId };
        return { ok: true, product };
      }
      case 'product.batchAction': {
        const ids = Array.isArray(payload.ids)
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
          else if (batchType === 'polish') {
            const out = dispatch(state, 'product.polishOne', { id: p.id, confirmation: payload.confirmations?.[p.id] });
            if (out.ok) affected++;
          }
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
        return { ok: batchType !== 'polish' || (targets.length > 0 && affected === targets.length), batchType, affected,
          ...(batchType === 'polish' && affected !== targets.length ? { error: '部分商品擦亮结果尚未获得平台确认' } : {}) };
      }
      case 'product.bindKind': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false, error: '商品不存在' };
        p.kindId = String(payload.kindId || '');
        if (p.kindId) {
          let rule = state.kami.consignRules.find(r => r.productId === p.id);
          if (rule) {
            rule.targetType = 'kind';
            rule.contentMode = 'kind';
            rule.targetId = p.kindId;
            rule.enabled = true;
          } else {
            state.kami.consignRules.unshift(buildConsignRuleObject(state, {
              platform: p.platform || 'xianyu',
              name: `${p.title.slice(0, 12)}自动发`,
              productId: p.id,
              targetType: 'kind',
              targetId: p.kindId
            }));
          }
        }
        return { ok: true, product: p };
      }
      case 'product.polishOne': {
        const p = state.sales.products.find(x => x.id === payload.id);
        if (!p) return { ok: false, error: '商品不存在' };
        const shop = state.sales.shops.find(x => x.id === p.shopId);
        const proof = payload.confirmation;
        if (!getProductPolishState({ ...p, polishConfirmation: proof }, shop).confirmed) {
          return { ok: false, error: '擦亮结果尚未获得平台确认' };
        }
        p.polishConfirmation = { ...proof };
        delete p.lastPolishError;
        if (proof.outcome === 'polished') {
          p.lastPolishedAt = nowIso();
          state.common.automation.lastPolishedAt = p.lastPolishedAt;
        }
        return { ok: true, product: p, lastPolishedAt: p.lastPolishedAt, already: proof.outcome === 'already_polished' };
      }
      case 'product.delete': {
        state.sales.products = state.sales.products.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：订单（闲鱼订单 + 淘宝订单 全生命周期） ---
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
          status: payload.status || 'pending_ship',
          flagColor: payload.flagColor || '',
          sellerRemark: String(payload.sellerRemark || '').trim(),
          deliveredCard: '',
          deliveredMessage: '',
          receiveGiftCard: '',
          receiveGiftMessage: '',
          rateGiftCard: '',
          rateGiftMessage: '',
          latencyMs: 0,
          createdAt: nowIso(),
          shippedAt: ''
        };
        state.sales.orders.unshift(order);

        if (order.status === 'pending_ship' && (!shop || shop.autoDeliver)) {
          const deliveryRes = executeOrderAutoDelivery(state, order.id, platform === 'taobao' ? '淘宝付款自动发' : '闲鱼付款自动发');
          return { ok: true, order, autoDelivery: deliveryRes };
        }
        return { ok: true, order, autoDelivery: { ok: false, reason: '待发货或自动发货未开启' } };
      }

      case 'order.deliverManual': {
        return executeOrderAutoDelivery(state, payload.id, '付款后秒发');
      }

      case 'order.confirmReceive': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        order.status = 'completed';
        order.completedAt = nowIso();
        const giftRes = executeOrderStageGift(state, order, 'receive');
        return { ok: true, order, receiveGift: giftRes };
      }

      case 'order.confirmRate': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        order.status = 'rated';
        order.ratedAt = nowIso();
        order.buyerRate = String(payload.rateText || '买家五星好评').trim();
        if (state.common.automation && state.common.automation.autoRateOnComplete !== false) {
          const reviewId = state.sales.products.find(p => p.shopId === order.shopId && p.id === order.productId)?.templates?.reviewId;
          const rateTpl = state.kami.templates.find(t => t.type === 'autorate' && t.enabled !== false && (reviewId ? t.id === reviewId : true));
          order.sellerRateReply = rateTpl ? rateTpl.content : '感谢老板五星好评支持，祝您生活愉快！';
        }
        const giftRes = executeOrderStageGift(state, order, 'rate');
        return { ok: true, order, rateGift: giftRes };
      }

      case 'order.swapCard': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        if (!['shipped', 'completed', 'rated'].includes(order.status) || (order.buyerConfirmation && !order.buyerConfirmation.confirmedAt)) return { ok: false, reason: '只能为已发货的订单换卡' };
        const oldSold = state.kami.stock.filter(s => s.orderNo === order.orderNo);
        const previousStatus = order.status;
        const previousDelivery = order.remoteDelivery;
        order.status = 'pending_ship';
        delete order.remoteDelivery;
        const reRes = executeOrderAutoDelivery(state, order.id, '换卡重发');
        if (!reRes.ok) {
          order.status = previousStatus;
          if (previousDelivery) order.remoteDelivery = previousDelivery;
          return reRes;
        }
        for (const s of oldSold) {
          const idx = state.kami.stock.findIndex(x => x.id === s.id);
          if (idx !== -1) {
            const [removed] = state.kami.stock.splice(idx, 1);
            state.kami.recycle.unshift({
              id: nextId(state, 'RY'),
              origStockId: removed.id,
              kindId: removed.kindId,
              cardNo: removed.cardNo,
              cardPwd: removed.cardPwd,
              reason: `订单 ${order.orderNo} 换卡重发回收`,
              deletedAt: nowIso()
            });
          }
        }
        return reRes;
      }

      case 'order.virtualShip': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        const product = state.sales.products.find(p => p.shopId === order.shopId &&
          (order.xianyuItemId ? String(p.xianyuItemId || '') === String(order.xianyuItemId) : p.id === order.productId));
        const rule = state.kami.consignRules.find(r => r.enabled && product && r.productId === product.id) ||
          state.kami.consignRules.find(r => r.enabled && !r.productId && (r.platform || 'xianyu') === (order.platform || 'xianyu'));
        if ((order.buyerConfirmation || (rule?.requireBuyerConfirmation && rule.statementEnabled !== false)) && !order.buyerConfirmation?.confirmedAt) {
          return { ok: false, reason: '等待买家确认发货' };
        }
        order.status = 'shipped';
        order.shippedAt = nowIso();
        order.expressCompany = String(payload.expressCompany || '免物流虚拟发货').trim();
        order.expressNo = String(payload.expressNo || 'VIRTUAL-0000').trim();
        order.deliveryModeLabel = payload.expressNo ? `${order.expressCompany}: ${order.expressNo}` : '免物流虚拟发货';
        return { ok: true, order };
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
        if (payload.flagColor != null) order.flagColor = String(payload.flagColor).trim();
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
        const giftRes = executeOrderStageGift(state, order, 'receive');
        return { ok: true, order, receiveGift: giftRes };
      }

      case 'order.cancel': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        order.status = 'closed';
        order.cancelReason = String(payload.reason || '卖家关闭交易').trim();
        return { ok: true, order };
      }

      case 'order.blacklistBuyer': {
        const order = state.sales.orders.find(o => o.id === payload.id || o.orderNo === payload.orderNo);
        if (!order) return { ok: false, error: '订单不存在' };
        const exists = state.common.blacklist.find(b => b.buyerNick === order.buyerNick);
        if (!exists && order.buyerNick) {
          state.common.blacklist.unshift({
            id: nextId(state, 'BK'),
            buyerNick: order.buyerNick,
            reason: String(payload.reason || `订单 ${order.orderNo} 风控拉黑`),
            interceptedCount: 1,
            createdAt: nowIso()
          });
        }
        return { ok: true, buyerNick: order.buyerNick };
      }

      case 'order.delete': {
        state.sales.orders = state.sales.orders.filter(o => o.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：售后与退卡回库 ---
      case 'refund.create': {
        const relatedOrder = state.sales.orders.find(o => o.orderNo === payload.orderNo);
        const rf = {
          id: nextId(state, 'RF'),
          platform: payload.platform || (relatedOrder && relatedOrder.platform) || 'xianyu',
          refundNo: String(payload.refundNo || `RF${Date.now()}`).trim(),
          orderNo: String(payload.orderNo || '').trim(),
          shopId: String(payload.shopId || (relatedOrder && relatedOrder.shopId) || '').trim(),
          buyerNick: String(payload.buyerNick || (relatedOrder && relatedOrder.buyerNick) || '').trim(),
          amount: Number(payload.amount || (relatedOrder && relatedOrder.amount) || 0),
          reason: String(payload.reason || '买家申请退款').trim(),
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

      // --- 卡密仓库：卡种分类与卡种管理 ---
      case 'kami.category.create': {
        const name = String(payload.name || '').trim();
        if (!name) return { ok: false, error: '请输入分类名称' };
        if (!state.kami.categories.includes(name)) {
          state.kami.categories.push(name);
        }
        return { ok: true, categories: state.kami.categories };
      }
      case 'kami.category.delete': {
        const name = String(payload.name || '').trim();
        state.kami.categories = state.kami.categories.filter(c => c !== name);
        return { ok: true, categories: state.kami.categories };
      }

      case 'kami.kind.create': {
        const category = String(payload.category || '默认分类').trim() || '默认分类';
        if (!state.kami.categories.includes(category)) {
          state.kami.categories.push(category);
        }
        const kind = {
          id: nextId(state, 'KD'),
          name: String(payload.name || '新卡种').trim(),
          alias: String(payload.alias || '').trim(),
          type: payload.type || 'fixed',
          category,
          cost: Number(payload.cost || 0),
          dedup: payload.dedup !== false,
          warnThreshold: Number(payload.warnThreshold != null ? payload.warnThreshold : 5),
          dispatchOrder: payload.dispatchOrder || 'fifo',
          sort: Number(payload.sort || 10),
          cardPrefix: String(payload.cardPrefix != null ? payload.cardPrefix : '卡号：').trim(),
          pwdPrefix: String(payload.pwdPrefix != null ? payload.pwdPrefix : '密码：').trim(),
          delimiter: String(payload.delimiter != null ? payload.delimiter : '{$换行符}【卡密{$数字编号}】{$换行符}').trim(),
          priorityChannel: payload.priorityChannel || 'stock_first',
          remark: String(payload.remark || '').trim(),
          apiUrl: String(payload.apiUrl || '').trim(),
          fixedText: String(payload.fixedText || '').trim(),
          createdAt: nowIso()
        };
        state.kami.kinds.push(kind);
        return { ok: true, kind };
      }
      case 'kami.kind.update': {
        const k = state.kami.kinds.find(x => x.id === payload.id);
        if (!k) return { ok: false, error: '卡种不存在' };
        if (payload.name != null && String(payload.name).trim()) k.name = String(payload.name).trim();
        if (payload.alias != null) k.alias = String(payload.alias).trim();
        if (payload.type != null) k.type = payload.type;
        if (payload.category != null) {
          k.category = String(payload.category).trim() || '默认分类';
          if (!state.kami.categories.includes(k.category)) state.kami.categories.push(k.category);
        }
        if (payload.cost != null) k.cost = Number(payload.cost);
        if (payload.dedup != null) k.dedup = Boolean(payload.dedup);
        if (payload.warnThreshold != null) k.warnThreshold = Number(payload.warnThreshold);
        if (payload.dispatchOrder != null) k.dispatchOrder = payload.dispatchOrder;
        if (payload.sort != null) k.sort = Number(payload.sort);
        if (payload.cardPrefix != null) k.cardPrefix = String(payload.cardPrefix).trim();
        if (payload.pwdPrefix != null) k.pwdPrefix = String(payload.pwdPrefix).trim();
        if (payload.delimiter != null) k.delimiter = String(payload.delimiter).trim();
        if (payload.priorityChannel != null) k.priorityChannel = payload.priorityChannel;
        if (payload.remark != null) k.remark = String(payload.remark).trim();
        if (payload.apiUrl != null) k.apiUrl = String(payload.apiUrl).trim();
        if (payload.fixedText != null) k.fixedText = String(payload.fixedText).trim();
        return { ok: true, kind: k };
      }
      case 'kami.kind.delete': {
        state.kami.kinds = state.kami.kinds.filter(k => k.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：库存与批量导卡 ---
      case 'kami.stock.import': {
        const kindId = payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id) || 'KD-01';
        const kindObj = state.kami.kinds.find(k => k.id === kindId);
        const allowDup = payload.allowDuplicates != null
          ? Boolean(payload.allowDuplicates)
          : (kindObj ? kindObj.dedup === false : false);
        const parsed = parseBatchCards(payload.rawText, kindId, state.kami.stock, allowDup);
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
        state.kami.stock.push(...inserted);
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
          platform: 'manual',
          orderNo: takeOrderNo,
          buyerNick,
          productTitle: String(payload.remark || '手动提卡出库'),
          kindName: res.kindName,
          cardSummary: res.cards.map(c => `${c.cardNo} / ${c.cardPwd}`).join(' ＋ '),
          stage: 'manual',
          trigger: '手动提卡',
          latencyMs: 1,
          status: 'delivered',
          createdAt: nowIso()
        };
        state.kami.records.unshift(rec);
        return { ok: true, cards: res.cards, text: cardSummary, record: rec };
      }
      case 'kami.stock.copyToKind': {
        const sourceKindId = payload.sourceKindId;
        const targetKindId = payload.targetKindId;
        if (!sourceKindId || !targetKindId || sourceKindId === targetKindId) {
          return { ok: false, error: '请选择不同的源卡种与目标卡种' };
        }
        const unsoldList = state.kami.stock.filter(s => s.kindId === sourceKindId && s.status === 'unsold');
        const rawText = unsoldList.map(s => `${s.cardNo} ${s.cardPwd}`.trim()).join('\n');
        return dispatch(state, 'kami.stock.import', { kindId: targetKindId, rawText });
      }
      case 'kami.stock.clearSold': {
        const kindId = payload.kindId || 'ALL';
        const toRecycle = state.kami.stock.filter(s => s.status === 'sold' && (kindId === 'ALL' || s.kindId === kindId));
        for (const item of toRecycle) {
          dispatch(state, 'kami.stock.recycle', { id: item.id, reason: '清理已售卡密' });
        }
        return { ok: true, count: toRecycle.length };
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

      // --- 卡密仓库：发货设置（闲鱼发货设置 + 淘宝发货设置 + 付款后发货/收货后赠送/好评后赠送 + 发货声明） ---
      case 'kami.consign.create': {
        const rule = buildConsignRuleObject(state, payload, null);
        state.kami.consignRules.unshift(rule);
        return { ok: true, rule };
      }
      case 'kami.consign.update': {
        const idx = state.kami.consignRules.findIndex(x => x.id === payload.id);
        if (idx === -1) return { ok: false, error: '发货规则不存在' };
        const updated = buildConsignRuleObject(state, payload, state.kami.consignRules[idx]);
        state.kami.consignRules[idx] = updated;
        return { ok: true, rule: updated };
      }
      case 'kami.consign.saveForProduct': {
        const existing = state.kami.consignRules.find(x => x.productId === payload.productId);
        if (existing) {
          return dispatch(state, 'kami.consign.update', { ...payload, id: existing.id });
        }
        return dispatch(state, 'kami.consign.create', payload);
      }
      case 'kami.consign.copy': {
        const src = state.kami.consignRules.find(x => x.id === payload.id);
        if (!src) return { ok: false, error: '源发货设置不存在' };
        const copyRule = buildConsignRuleObject(state, {
          ...src,
          name: `${src.name}-副本`,
          productId: payload.productId || src.productId
        }, null);
        state.kami.consignRules.unshift(copyRule);
        return { ok: true, rule: copyRule };
      }
      case 'kami.consign.syncPostscript': {
        const postscript = String(payload.postscript || '').trim();
        const platform = payload.platform || 'ALL';
        let count = 0;
        for (const r of state.kami.consignRules) {
          if (platform === 'ALL' || (r.platform || 'xianyu') === platform) {
            r.postscript = postscript;
            count++;
          }
        }
        return { ok: true, updatedCount: count };
      }
      case 'kami.consign.toggle': {
        const r = state.kami.consignRules.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        if (payload.stage === 'paid') {
          r.paidEnabled = !(r.paidEnabled !== false);
        } else if (payload.stage === 'receive') {
          r.receiveGiftEnabled = !r.receiveGiftEnabled;
        } else if (payload.stage === 'rate') {
          r.rateGiftEnabled = !r.rateGiftEnabled;
        } else {
          r.enabled = !r.enabled;
        }
        return { ok: true, rule: r };
      }
      case 'kami.consign.delete': {
        state.kami.consignRules = state.kami.consignRules.filter(x => x.id !== payload.id);
        return { ok: true };
      }
      case 'kami.consign.batchSave': {
        const platform = payload.platform || 'xianyu';
        const productIds = Array.isArray(payload.productIds) && payload.productIds.length
          ? payload.productIds
          : state.sales.products.filter(p => (p.platform || 'xianyu') === platform).map(p => p.id);
        let affected = 0;
        for (const pid of productIds) {
          dispatch(state, 'kami.consign.saveForProduct', { ...payload, productId: pid, platform });
          affected++;
        }
        return { ok: true, affected };
      }

      case 'kami.statement.save': {
        const plat = payload.platform === 'taobao' ? 'taobao' : 'xianyu';
        if (!state.kami.statements[plat]) {
          state.kami.statements[plat] = { enabled: true, effectType: 'all', position: 'bottom', title: plat === 'taobao' ? '淘宝发货声明' : '闲鱼发货声明', content: '' };
        }
        if (payload.enabled != null) state.kami.statements[plat].enabled = Boolean(payload.enabled);
        if (payload.effectType != null) state.kami.statements[plat].effectType = payload.effectType;
        if (payload.position != null) state.kami.statements[plat].position = payload.position;
        if (payload.title != null && String(payload.title).trim()) state.kami.statements[plat].title = String(payload.title).trim();
        if (payload.content != null) state.kami.statements[plat].content = String(payload.content).trim();
        return { ok: true, statement: state.kami.statements[plat] };
      }
      case 'kami.statement.create': {
        const plat = ['all', 'taobao'].includes(payload.platform) ? payload.platform : 'xianyu';
        const title = String(payload.title || '新增发货声明').trim() || '新增发货声明';
        const content = String(payload.content || '').trim();
        if (!content) return { ok: false, error: '请输入发货声明内容' };
        const isDefault = plat !== 'all' && Boolean(payload.isDefault);
        if (isDefault) {
          state.kami.statementList.forEach(s => {
            if (s.platform === plat) s.isDefault = false;
          });
        }
        const item = {
          id: nextId(state, 'STMT'),
          platform: plat,
          title,
          content,
          effectType: payload.effectType || 'all',
          position: payload.position || 'bottom',
          isDefault,
          enabled: payload.enabled !== false,
          updatedAt: nowIso()
        };
        state.kami.statementList.unshift(item);
        if (plat !== 'all' && (isDefault || payload.syncGlobal !== false)) {
          dispatch(state, 'kami.statement.save', {
            platform: plat,
            title,
            content,
            effectType: item.effectType,
            position: item.position,
            enabled: item.enabled
          });
        }
        return { ok: true, statement: item };
      }
      case 'kami.statement.update': {
        const item = state.kami.statementList.find(s => s.id === payload.id);
        if (!item) return { ok: false, error: '发货声明不存在' };
        if (payload.platform && payload.platform !== item.platform) {
          item.platform = ['all', 'taobao'].includes(payload.platform) ? payload.platform : 'xianyu';
          item.isDefault = false;
        }
        if (payload.title != null && String(payload.title).trim()) item.title = String(payload.title).trim();
        if (payload.content != null) item.content = String(payload.content).trim();
        if (payload.effectType != null) item.effectType = payload.effectType;
        if (payload.position != null) item.position = payload.position;
        if (payload.enabled != null) item.enabled = Boolean(payload.enabled);
        item.updatedAt = nowIso();
        if (item.isDefault) {
          dispatch(state, 'kami.statement.save', {
            platform: item.platform,
            title: item.title,
            content: item.content,
            effectType: item.effectType,
            position: item.position,
            enabled: item.enabled
          });
        }
        return { ok: true, statement: item };
      }
      case 'kami.statement.setDefault': {
        const item = state.kami.statementList.find(s => s.id === payload.id);
        if (!item) return { ok: false, error: '发货声明不存在' };
        if (item.platform === 'all') return { ok: false, error: '请到对应平台的全局发货声明中选择这条通用模板' };
        state.kami.statementList.forEach(s => {
          if (s.platform === item.platform) s.isDefault = (s.id === item.id);
        });
        dispatch(state, 'kami.statement.save', {
          platform: item.platform,
          title: item.title,
          content: item.content,
          effectType: item.effectType,
          position: item.position,
          enabled: true
        });
        return { ok: true, statement: item };
      }
      case 'kami.statement.toggle': {
        const item = state.kami.statementList.find(s => s.id === payload.id);
        if (!item) return { ok: false };
        item.enabled = !item.enabled;
        return { ok: true, statement: item };
      }
      case 'kami.statement.delete': {
        state.kami.statementList = state.kami.statementList.filter(s => s.id !== payload.id);
        return { ok: true };
      }

      // --- 卡密仓库：组合卡种 ---
      case 'kami.group.create': {
        const grp = {
          id: nextId(state, 'GP'),
          name: String(payload.name || '新组合卡种').trim(),
          groupType: payload.groupType || 'normal',
          remark: String(payload.remark || '').trim(),
          items: Array.isArray(payload.items) && payload.items.length
            ? payload.items.filter(it => it && it.kindId).map(it => ({ kindId: it.kindId, count: Math.max(1, Number(it.count || 1)), buyQty: Number(it.buyQty || 1) }))
            : state.kami.kinds.slice(0, 2).map(k => ({ kindId: k.id, count: 1 })),
          dispatchedCount: 0,
          enabled: true,
          createdAt: nowIso(),
          updatedAt: nowIso()
        };
        state.kami.groups.push(grp);
        return { ok: true, group: grp };
      }
      case 'kami.group.update': {
        const g = state.kami.groups.find(x => x.id === payload.id);
        if (!g) return { ok: false, error: '组合卡种不存在' };
        if (payload.name != null) g.name = String(payload.name).trim() || g.name;
        if (payload.groupType != null) g.groupType = payload.groupType;
        if (payload.remark != null) g.remark = String(payload.remark).trim();
        if (Array.isArray(payload.items) && payload.items.length) {
          g.items = payload.items.filter(it => it && it.kindId).map(it => ({ kindId: it.kindId, count: Math.max(1, Number(it.count || 1)), buyQty: Number(it.buyQty || 1) }));
        }
        g.updatedAt = nowIso();
        return { ok: true, group: g };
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

      // --- 卡密仓库：卡密模板与通用模板 ---
      case 'kami.template.create': {
        const tplType = payload.type || 'message';
        if (tplType === 'reply' && (!String(payload.name || '').trim() || !String(payload.content || '').trim())) {
          return { ok: false, error: '请填写回复模板名称和回复内容' };
        }
        if (payload.isDefault) {
          state.kami.templates.forEach(t => {
            if ((t.type || 'message') === tplType) t.isDefault = false;
          });
        }
        const tpl = {
          id: nextId(state, 'TP'),
          type: tplType,
          scene: payload.scene || 'paid',
          name: String(payload.name || '新消息模板').trim(),
          content: String(payload.content || '订单 {order_no}｜卡号：{card_no}｜卡密：{card_pwd}').trim(),
          joinRandom: ['message', 'direct'].includes(tplType) && (payload.joinRandom != null ? Boolean(payload.joinRandom) : true),
          isDefault: Boolean(payload.isDefault),
          enabled: true,
          updatedAt: nowIso()
        };
        state.kami.templates.push(tpl);
        return { ok: true, template: tpl };
      }
      case 'kami.template.update': {
        const t = state.kami.templates.find(x => x.id === payload.id);
        if (!t) return { ok: false, error: '模板不存在' };
        if ((payload.type || t.type) === 'reply' && payload.content != null && !String(payload.content).trim()) return { ok: false, error: '请填写回复内容' };
        if (payload.name != null) t.name = String(payload.name).trim() || t.name;
        if (payload.type != null) t.type = payload.type;
        if (payload.scene != null) t.scene = payload.scene;
        if (payload.content != null) t.content = String(payload.content).trim();
        if (payload.joinRandom != null) t.joinRandom = Boolean(payload.joinRandom);
        if (payload.isDefault) {
          const tType = t.type || 'message';
          state.kami.templates.forEach(x => {
            if ((x.type || 'message') === tType) x.isDefault = (x.id === t.id);
          });
        }
        t.updatedAt = nowIso();
        return { ok: true, template: t };
      }
      case 'kami.template.toggleRandom': {
        const target = state.kami.templates.find(x => x.id === payload.id);
        if (!target) return { ok: false };
        target.joinRandom = !target.joinRandom;
        return { ok: true, template: target };
      }
      case 'kami.template.importPresets': {
        const presets = [
          { type: 'message', scene: 'paid', name: '尊享多变量自动发卡模板', content: '🎉 感谢购买【{$商品标题}】\n订单编号：{$订单编号}\n实付金额：￥{$实付金额}（数量：{$购买数量}）\n----------------\n您的卡密信息如下：\n{$卡密信息}\n----------------\n温馨提示：{$发货附言}', joinRandom: true },
          { type: 'message', scene: 'paid', name: '网盘链接与提取码交付模板', content: '您好，您购买的【{$商品标题}】已自动发货！\n资源链接与提取码：{card_no} {card_pwd}\n如遇链接失效请随时留言，24小时包补发！', joinRandom: true },
          { type: 'direct', scene: 'paid', name: '直充订单充值成功通知模板', content: '订单 {$订单编号} 直充已完成！充值商品：{$商品标题}，数量：{$购买数量}，请登录对应账号查收权益。', joinRandom: false }
        ];
        let addedCount = 0;
        for (const p of presets) {
          if (!state.kami.templates.some(t => t.name === p.name)) {
            state.kami.templates.push({
              id: nextId(state, 'TP'),
              ...p,
              isDefault: false,
              enabled: true,
              updatedAt: nowIso()
            });
            addedCount++;
          }
        }
        return { ok: true, addedCount };
      }
      case 'kami.template.copy': {
        const src = state.kami.templates.find(x => x.id === payload.id);
        if (!src) return { ok: false };
        const copy = {
          id: nextId(state, 'TP'),
          type: src.type || 'message',
          scene: src.scene || 'paid',
          name: `${src.name}-副本`,
          content: src.content,
          isDefault: false,
          enabled: true
        };
        state.kami.templates.push(copy);
        return { ok: true, template: copy };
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
      case 'kami.template.toggle': {
        const target = state.kami.templates.find(x => x.id === payload.id);
        if (!target) return { ok: false };
        target.enabled = target.enabled === false;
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
      case 'kami.recycle.restoreAll': {
        const count = state.kami.recycle.length;
        const items = [...state.kami.recycle];
        for (const it of items) {
          dispatch(state, 'kami.recycle.restore', { id: it.id });
        }
        return { ok: true, restoredCount: count };
      }
      case 'kami.recycle.clearAll': {
        const count = state.kami.recycle.length;
        state.kami.recycle = [];
        return { ok: true, clearedCount: count };
      }
      case 'kami.record.returnToKind': {
        const rec = state.kami.records.find(r => r.id === payload.id);
        if (!rec) return { ok: false, error: '发卡记录不存在' };
        const targetKindId = payload.kindId || (state.kami.kinds[0] && state.kami.kinds[0].id);
        if (!targetKindId) return { ok: false, error: '请先创建目标卡种' };
        const rawText = String(rec.cardSummary || '').replace(/\s*＋\s*/g, '\n').replace(/\s*\/\s*/g, ' ');
        return dispatch(state, 'kami.stock.import', { kindId: targetKindId, rawText, priority: 1, allowDuplicates: true });
      }

      // --- 常用功能：自动回复 ---
      case 'common.autoreply.create': {
        if (!String(payload.reply || '').trim() || (payload.matchType !== 'any' && !String(payload.keyword || '').split('|').some(v => v.trim()))) return { ok: false, error: '请填写关键词和回复内容，或选择任意消息' };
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
          { scene: 'consult', keyword: '便宜|少点|刀|优惠|最低多少', matchType: 'contains', reply: '亲，小店已是全网底价跑量，支持24小时无人值守秒发，确认收货及好评还有额外赠礼哦~' },
          { scene: 'unpaid', keyword: '拍下未付款|待付款', matchType: 'contains', reply: '亲，看到您已拍下宝贝，付款后系统会自动为您秒发卡密到本聊天窗口哦~' },
          { scene: 'received', keyword: '已收货|赠品|福利', matchType: 'contains', reply: '感谢老板确认收货！收货赠礼已由系统自动发放至聊天窗口，五星好评还能再领一份专属福利哦~' },
          { scene: 'aftersale', keyword: '用不了|失效|报错|退|客服', matchType: 'contains', reply: '亲别着急，请发送一下您的报错截图或具体问题，店主看到后会第一时间为您核实处理或换卡补发！' }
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
      case 'common.autoreply.update': {
        const r = state.common.autoReplies.find(x => x.id === payload.id);
        if (!r) return { ok: false, error: '自动回复规则不存在' };
        if (payload.scene != null) r.scene = payload.scene;
        if (payload.keyword != null) r.keyword = String(payload.keyword).trim();
        if (payload.matchType != null) r.matchType = payload.matchType;
        if (payload.reply != null) r.reply = String(payload.reply).trim();
        if (payload.shopId != null) r.shopId = payload.shopId;
        if (payload.productId != null) r.productId = payload.productId;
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
          name: String(payload.name || '商品防刷限购活动').trim(),
          shopId: payload.shopId || 'ALL',
          productId: payload.productId || (state.sales.products[0] && state.sales.products[0].id),
          periodType: payload.periodType || 'day',
          periodDays: Number(payload.periodDays || 7),
          maxQuantity: Number(payload.maxQuantity || 1),
          startTime: String(payload.startTime || nowIso()).trim(),
          endTime: String(payload.endTime || '2027-12-31 23:59:59').trim(),
          interceptedCount: 0,
          enabled: true
        };
        state.common.buyLimits.unshift(rule);
        return { ok: true, rule };
      }
      case 'common.buylimit.update': {
        const r = state.common.buyLimits.find(x => x.id === payload.id);
        if (!r) return { ok: false, error: '限购活动不存在' };
        if (payload.name != null) r.name = String(payload.name).trim();
        if (payload.shopId != null) r.shopId = payload.shopId;
        if (payload.productId != null) r.productId = payload.productId;
        if (payload.periodType != null) r.periodType = payload.periodType;
        if (payload.periodDays != null) r.periodDays = Number(payload.periodDays);
        if (payload.maxQuantity != null) r.maxQuantity = Math.max(1, Number(payload.maxQuantity));
        if (payload.startTime != null) r.startTime = String(payload.startTime).trim();
        if (payload.endTime != null) r.endTime = String(payload.endTime).trim();
        return { ok: true, rule: r };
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
          shopScope: payload.shopScope || 'ALL',
          handleMode: payload.handleMode || 'close_order',
          notifyBuyer: Boolean(payload.notifyBuyer),
          reason: String(payload.reason || '风控拉黑').trim(),
          interceptedCount: 0,
          createdAt: nowIso()
        };
        state.common.blacklist.unshift(item);
        return { ok: true, item };
      }
      case 'common.blacklist.update': {
        const b = state.common.blacklist.find(x => x.id === payload.id);
        if (!b) return { ok: false, error: '黑名单记录不存在' };
        if (payload.buyerNick != null) b.buyerNick = String(payload.buyerNick).trim();
        if (payload.shopScope != null) b.shopScope = payload.shopScope;
        if (payload.handleMode != null) b.handleMode = payload.handleMode;
        if (payload.notifyBuyer != null) b.notifyBuyer = Boolean(payload.notifyBuyer);
        if (payload.reason != null) b.reason = String(payload.reason).trim();
        return { ok: true, item: b };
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

      // --- 销售管理：商品高级子功能（循环发布 / 自动上下架 / 搬家 / 运费与地址 / 自动售后） ---
      case 'product.republish.save': {
        const rule = {
          id: payload.id || nextId(state, 'RP'),
          productId: payload.productId || (state.sales.products[0] && state.sales.products[0].id) || '',
          shopId: payload.shopId || (state.sales.shops[0] && state.sales.shops[0].id) || '',
          republishType: payload.republishType || 'polish_orig',
          intervalDays: Number(payload.intervalDays || 1),
          intervalHours: Number(payload.intervalHours || 24),
          timeWindow: String(payload.timeWindow || '09:00 - 23:00').trim(),
          deleteOld: payload.deleteOld !== false,
          enabled: payload.enabled !== false,
          platformEnabled: payload.platformEnabled === true,
          executedCount: Number(payload.executedCount || 0),
          updatedAt: nowIso()
        };
        const idx = state.sales.republishRules.findIndex(r => r.id === rule.id);
        if (idx >= 0) state.sales.republishRules[idx] = rule;
        else state.sales.republishRules.unshift(rule);
        return { ok: true, rule };
      }
      case 'product.republish.toggle': {
        const r = state.sales.republishRules.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }
      case 'product.republish.delete': {
        state.sales.republishRules = state.sales.republishRules.filter(x => x.id !== payload.id);
        return { ok: true };
      }
      case 'product.automatic.save': {
        const rule = {
          id: payload.id || nextId(state, 'AT'),
          name: String(payload.name || '定时上下架任务').trim(),
          shopId: payload.shopId || 'ALL',
          productId: payload.productId || 'ALL',
          restockQty: Math.max(1, Number(payload.restockQty || 1)),
          upTime: String(payload.upTime || '08:30').trim(),
          downTime: String(payload.downTime || '01:00').trim(),
          restockOnSoldOut: payload.restockOnSoldOut !== false,
          enabled: payload.enabled !== false,
          platformEnabled: payload.platformEnabled === true,
          updatedAt: nowIso()
        };
        const idx = state.sales.automaticRules.findIndex(r => r.id === rule.id);
        if (idx >= 0) state.sales.automaticRules[idx] = rule;
        else state.sales.automaticRules.unshift(rule);
        return { ok: true, rule };
      }
      case 'product.automatic.toggle': {
        const r = state.sales.automaticRules.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }
      case 'product.automatic.delete': {
        state.sales.automaticRules = state.sales.automaticRules.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：订单扩展（修改地址 / 运费模板 / 地址库 / 批量发货） ---
      case 'order.addressChange.create': {
        const item = {
          id: nextId(state, 'AC'),
          orderNo: String(payload.orderNo || '').trim(),
          buyerNick: String(payload.buyerNick || '').trim(),
          oldAddress: String(payload.oldAddress || '原收货地址').trim(),
          newAddress: String(payload.newAddress || '').trim(),
          status: 'pending',
          createdAt: nowIso()
        };
        state.sales.addressChanges.unshift(item);
        return { ok: true, item };
      }
      case 'order.addressChange.resolve': {
        const item = state.sales.addressChanges.find(x => x.id === payload.id);
        if (!item) return { ok: false };
        item.status = payload.status || 'approved';
        return { ok: true, item };
      }
      case 'order.freight.save': {
        const tpl = {
          id: payload.id || nextId(state, 'FT'),
          name: String(payload.name || '全国包邮模板').trim(),
          type: payload.type || 'free',
          fee: Number(payload.fee || 0),
          remark: String(payload.remark || '0元免运费虚拟/实物通用').trim(),
          updatedAt: nowIso()
        };
        const idx = state.sales.freightTemplates.findIndex(x => x.id === tpl.id);
        if (idx >= 0) state.sales.freightTemplates[idx] = tpl;
        else state.sales.freightTemplates.unshift(tpl);
        return { ok: true, template: tpl };
      }
      case 'order.freight.delete': {
        state.sales.freightTemplates = state.sales.freightTemplates.filter(x => x.id !== payload.id);
        return { ok: true };
      }
      case 'order.address.save': {
        const addr = {
          id: payload.id || nextId(state, 'AD'),
          contact: String(payload.contact || '店主售后仓').trim(),
          phone: String(payload.phone || '13800000000').trim(),
          province: String(payload.province || '浙江省').trim(),
          city: String(payload.city || '杭州市').trim(),
          detail: String(payload.detail || '余杭区电商产业园').trim(),
          isDefault: Boolean(payload.isDefault),
          updatedAt: nowIso()
        };
        if (addr.isDefault) state.sales.addresses.forEach(a => { a.isDefault = false; });
        const idx = state.sales.addresses.findIndex(x => x.id === addr.id);
        if (idx >= 0) state.sales.addresses[idx] = addr;
        else state.sales.addresses.unshift(addr);
        return { ok: true, address: addr };
      }
      case 'order.address.delete': {
        state.sales.addresses = state.sales.addresses.filter(x => x.id !== payload.id);
        return { ok: true };
      }
      case 'order.batchShip': {
        const pendingOrders = state.sales.orders.filter(o => o.status === 'pending_ship' && (!payload.ids || payload.ids.includes(o.id)));
        const deliveries = [];
        let waitingCount = 0;
        for (const o of pendingOrders) {
          const r = executeOrderAutoDelivery(state, o.id, '批量发货');
          if (r?.ok) deliveries.push(r);
          else if (r?.waitingForBuyer) waitingCount++;
        }
        return { ok: true, shippedCount: deliveries.length, waitingCount, deliveries };
      }

      // --- 销售管理：售后自动配置 ---
      case 'refund.autoConfig.save': {
        const rule = {
          id: payload.id || nextId(state, 'AF'),
          name: String(payload.name || '未发货仅退款自动同意').trim(),
          actionType: payload.actionType || 'agree',
          shopId: payload.shopId || 'ALL',
          refundType: payload.refundType || 'wait-deliver',
          delayValue: Number(payload.delayValue || 0),
          delayUnit: payload.delayUnit || 'sec',
          shipStatusLimit: payload.shipStatusLimit || 'unshipped',
          amountLimitEnabled: payload.amountLimitEnabled !== false,
          minAmount: Number(payload.minAmount || 0),
          maxAmount: Number(payload.maxAmount || 100),
          reasonLimitEnabled: Boolean(payload.reasonLimitEnabled),
          reasons: Array.isArray(payload.reasons) ? payload.reasons : ['拍错/多拍/不喜欢', '协商一致退款'],
          rejectReason: String(payload.rejectReason || '虚拟卡密已自动发放，请查看聊天窗口核实使用').trim(),
          returnCardToStock: payload.returnCardToStock !== false,
          enabled: payload.enabled !== false,
          updatedAt: nowIso()
        };
        const idx = state.sales.autoRefundRules.findIndex(x => x.id === rule.id);
        if (idx >= 0) state.sales.autoRefundRules[idx] = rule;
        else state.sales.autoRefundRules.unshift(rule);
        return { ok: true, rule };
      }
      case 'refund.autoConfig.toggle': {
        const r = state.sales.autoRefundRules.find(x => x.id === payload.id);
        if (!r) return { ok: false };
        r.enabled = !r.enabled;
        return { ok: true, rule: r };
      }
      case 'refund.autoConfig.delete': {
        state.sales.autoRefundRules = state.sales.autoRefundRules.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 销售管理：跨平台商品搬家（淘宝 / 拼多多 / 1688 / 文玩） ---
      case 'service.transfer.create': {
        const source = payload.source || {};
        const sourcePlatform = source.platform;
        const sourceItemId = String(source.itemId || '').trim();
        const originalTitle = String(source.title || '').trim();
        const title = String(payload.title || originalTitle).trim();
        const price = Number(payload.price);
        const shop = state.sales.shops.find(s => s.id === payload.shopId && s.platform === 'xianyu');
        const fulfillment = payload.fulfillment || 'manual';
        const kind = state.kami.kinds.find(k => k.id === payload.kindId && ['fixed', 'cycle'].includes(k.type));
        const fixedText = String(payload.fixedText || '').trim();
        if (!['taobao', 'pdd', 'alibaba', 'curio'].includes(sourcePlatform) || !/^\d{5,24}$/.test(sourceItemId) || !originalTitle || !title) {
          return { ok: false, error: '请先采集真实商品资料' };
        }
        if (!shop) return { ok: false, error: '请选择目标闲鱼店铺' };
        if (!Number.isFinite(price) || price <= 0) return { ok: false, error: '请输入有效售价' };
        if (!['manual', 'kind', 'text'].includes(fulfillment) || (fulfillment === 'kind' && !kind) || (fulfillment === 'text' && !fixedText)) {
          return { ok: false, error: fulfillment === 'kind' ? '卡密发货需要选择已有卡种' : '固定文本发货需要填写实际交付内容' };
        }
        const duplicate = state.sales.transfers.find(t => t.targetShopId === shop.id && t.sourcePlatform === sourcePlatform && t.sourceItemId === sourceItemId);
        if (duplicate) return { ok: false, error: '该来源商品已在此店铺的搬家记录中' };
        const prodRes = dispatch(state, 'product.create', {
          shopId: shop.id, platform: 'xianyu', title, price, stock: normalizeStock(payload.stock) ?? 0,
          desc: String(source.description || title).trim(), picUrl: source.picUrl || '',
          online: false, listType: 'drafts', kindId: ''
        });
        if (!prodRes.ok) return prodRes;
        const item = {
          id: nextId(state, 'TF'),
          sourcePlatform,
          sourceItemId, url: String(source.url || ''), originalTitle, title, price,
          targetShopId: shop.id, productId: prodRes.product.id, status: 'draft',
          fulfillment, kindId: fulfillment === 'kind' ? kind.id : '',
          fixedText: fulfillment === 'text' ? fixedText : '',
          requireBuyerConfirmation: fulfillment !== 'manual' && payload.requireBuyerConfirmation === true,
          createdAt: nowIso()
        };
        prodRes.product.transferDraft = item.id;
        state.sales.transfers.unshift(item);
        return { ok: true, transfer: item, product: prodRes.product };
      }
      case 'service.transfer.bindPublished': {
        const transfer = state.sales.transfers.find(t => t.id === payload.id && t.status === 'draft');
        if (!transfer) return { ok: false, error: '搬家草稿不存在或已绑定' };
        const product = state.sales.products.find(p => p.id === payload.productId && p.shopId === transfer.targetShopId &&
          p.platform === 'xianyu' && p.xianyuItemId && p.remoteSyncedAt && p.online && !p.transferDraft);
        if (!product) return { ok: false, error: '请先同步目标闲鱼店铺，并选择该店铺的真实在售商品' };
        if (state.sales.transfers.some(t => t.status === 'published' && t.productId === product.id)) {
          return { ok: false, error: '该闲鱼商品已关联其他搬家记录' };
        }
        if (product.kindId || product.groupId || state.kami.consignRules.some(r => r.productId === product.id)) {
          return { ok: false, error: '目标商品已有发货配置，请先在商品管理确认并解除，避免覆盖' };
        }
        if (transfer.fulfillment === 'kind' && !state.kami.kinds.some(k => k.id === transfer.kindId && ['fixed', 'cycle'].includes(k.type))) {
          return { ok: false, error: '所选卡种已不存在，请重新采集并选择卡种' };
        }
        const manual = transfer.fulfillment === 'manual';
        if (!manual) {
          const rule = dispatch(state, 'kami.consign.saveForProduct', {
            productId: product.id, platform: 'xianyu', name: '搬家商品付款后发货',
            contentMode: transfer.fulfillment, targetId: transfer.kindId, fixedText: transfer.fixedText,
            requireBuyerConfirmation: transfer.requireBuyerConfirmation, statementEnabled: transfer.requireBuyerConfirmation
          });
          if (!rule.ok) return rule;
        }
        const draft = state.sales.products.find(p => p.id === transfer.productId && p.transferDraft === transfer.id);
        if (draft) state.sales.products = state.sales.products.filter(p => p.id !== draft.id);
        product.transferManual = manual;
        delete product.transferAwaitingLink;
        transfer.productId = product.id;
        transfer.targetItemId = product.xianyuItemId;
        transfer.status = 'published';
        transfer.publishedAt = nowIso();
        return { ok: true, transfer, product };
      }
      case 'service.transfer.delete': {
        const draftIds = new Set(state.sales.products.filter(p => p.transferDraft === payload.id).map(p => p.id));
        state.kami.consignRules = state.kami.consignRules.filter(r => !draftIds.has(r.productId));
        state.sales.products = state.sales.products.filter(p => p.transferDraft !== payload.id);
        state.sales.transfers = state.sales.transfers.filter(x => x.id !== payload.id);
        return { ok: true };
      }

      // --- 常用功能：无忧卖 / 报表记录 / 系统账号与配置 ---
      case 'common.worryfree.save': {
        Object.assign(state.common.worryFree, payload || {});
        return { ok: true, worryFree: state.common.worryFree };
      }
      case 'common.worryfree.enrollProduct':
      case 'common.worryfree.exitProduct':
      case 'common.worryfree.batchAction':
        return { ok: false, error: '平台无忧卖报名未接入，请在闲鱼 App 核实' };
      case 'common.forms.record': {
        const rec = {
          id: nextId(state, 'FM'),
          direction: payload.direction || 'export',
          module: String(payload.module || '订单报表').trim(),
          fileName: String(payload.fileName || ('export-' + Date.now() + '.csv')).trim(),
          count: Number(payload.count || 0),
          status: 'completed',
          createdAt: nowIso()
        };
        state.common.forms.unshift(rec);
        return { ok: true, record: rec };
      }
      case 'settings.account.save': {
        const acc = {
          id: payload.id || nextId(state, 'AC'),
          username: String(payload.username || '').trim(),
          role: String(payload.role || '客服专员').trim(),
          shopsScope: payload.shopsScope || 'ALL',
          enabled: payload.enabled !== false,
          createdAt: nowIso()
        };
        const idx = state.common.accounts.findIndex(x => x.id === acc.id);
        if (idx >= 0) state.common.accounts[idx] = acc;
        else state.common.accounts.unshift(acc);
        return { ok: true, account: acc };
      }
      case 'settings.account.delete': {
        state.common.accounts = state.common.accounts.filter(x => x.id !== payload.id);
        return { ok: true };
      }
      case 'settings.sound.save': {
        Object.assign(state.common.soundConfig, payload || {});
        return { ok: true, soundConfig: state.common.soundConfig };
      }
      case 'settings.dispose.save': {
        if (payload.soundConfig) Object.assign(state.common.soundConfig, payload.soundConfig);
        if (payload.securityConfig) Object.assign(state.common.securityConfig, payload.securityConfig);
        if (payload.orderAutoMsgConfig) Object.assign(state.common.orderAutoMsgConfig, payload.orderAutoMsgConfig);
        if (payload.automation) Object.assign(state.common.automation, payload.automation);
        return {
          ok: true,
          soundConfig: state.common.soundConfig,
          securityConfig: state.common.securityConfig,
          orderAutoMsgConfig: state.common.orderAutoMsgConfig
        };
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

  function itemTags(tags) {
    return Array.isArray(tags) ? tags : [];
  }

  function runSelfTest() {
    const testState = createInitialState();
    const kRes = dispatch(testState, 'kami.kind.create', {
      name: '标准固定卡种',
      type: 'fixed',
      category: '默认分类',
      cost: 10
    });
    const giftKindRes = dispatch(testState, 'kami.kind.create', {
      name: '收货与好评福利卡种',
      type: 'fixed',
      category: '赠品福利',
      cost: 1
    });
    const kindId = kRes.kind.id;
    const giftKindId = giftKindRes.kind.id;
    const initialStock = testState.kami.stock.filter(s => s.status === 'unsold').length;

    // 1. Test batch import with deduplication
    const imp = dispatch(testState, 'kami.stock.import', {
      kindId,
      rawText: 'PLUS-NEW-001 PASS-001\nPLUS-NEW-002 PASS-002\nPLUS-NEW-001 PASS-001'
    });
    dispatch(testState, 'kami.stock.import', {
      kindId: giftKindId,
      rawText: 'GIFT-RCV-001 RPASS-001\nGIFT-RATE-001 RTPASS-001'
    });
    const afterImportStock = testState.kami.stock.filter(s => s.kindId === kindId && s.status === 'unsold').length;

    // 2. Create shop, product, 3-stage consign rule (付款后发货 + 收货后赠送 + 好评后赠送), and test order lifecycle
    const xyShopAuth = dispatch(testState, 'shop.authorizeQr', {
      platform: 'xianyu',
      nick: '闲鱼授权店铺',
      memberId: 'xy_auth_01',
      mtopToken: '4eee3e96017eb7d6',
      remoteItems: [{ xianyuItemId: '79800001', title: '闲鱼在售商品', price: 29.9, stock: 10, kindId }]
    });
    const prodId = testState.sales.products[0].id;
    dispatch(testState, 'kami.consign.saveForProduct', {
      productId: prodId,
      name: '闲鱼三段式自动发货与赠礼',
      contentMode: 'kind',
      targetId: kindId,
      deliveryMode: 'virtual_and_im',
      quantityMode: 'match_buy',
      postscript: '请在24小时内激活',
      statement: '虚拟商品发出不退不换',
      receiveGiftEnabled: true,
      receiveGiftType: 'kind',
      receiveGiftTargetId: giftKindId,
      receiveGiftPostscript: '感谢确认收货赠礼',
      rateGiftEnabled: true,
      rateGiftType: 'kind',
      rateGiftTargetId: giftKindId,
      rateGiftPostscript: '感谢五星好评返礼'
    });

    const ord = dispatch(testState, 'order.create', {
      productId: prodId,
      buyerNick: 'buyer_01'
    });
    const ordInitialStatus = ord.order.status;
    const rcvRes = dispatch(testState, 'order.confirmReceive', { id: ord.order.id });
    const rateRes = dispatch(testState, 'order.confirmRate', { id: ord.order.id, rateText: '发货神速，好评！' });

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
      rcvRes.ok &&
      rcvRes.receiveGift.ok &&
      Boolean(ord.order.receiveGiftCard) &&
      rateRes.ok &&
      rateRes.rateGift.ok &&
      Boolean(ord.order.rateGiftCard) &&
      blk.ok &&
      blk.order.status === 'blocked' &&
      rep.matched === true &&
      ref.ok &&
      ref.returnedCards >= 1 &&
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
        receiveGiftDispatched: Boolean(rcvRes.receiveGift && rcvRes.receiveGift.ok),
        rateGiftDispatched: Boolean(rateRes.rateGift && rateRes.rateGift.ok),
        blacklistIntercepted: blk.order.status === 'blocked',
        autoReplyMatched: rep.matched === true,
        refundCardReturned: ref.returnedCards >= 1 && ord.order.status === 'refunded',
        xianyuShopQrSync: xyShopAuth.ok && xyShopAuth.sync.syncedProducts === 1,
        taobaoShopQrSync: tbShopAuth.ok && tbShopAuth.sync.syncedProducts === 1
      }
    };
  }

  return {
    APP_NAME,
    APP_VERSION,
    normalizeStock,
    polishDay,
    getProductPolishState,
    getShopPolishState,
    getConfirmationServiceStatus,
    fnv1aHex,
    nowIso,
    createInitialState,
    computeKindStats,
    renderTemplate,
    parseBatchCards,
    matchAutoReply,
    matchProductReply,
    getReplyTemplate,
    isDeliveryTemplate,
    DEFAULT_BARGAIN_WORDS,
    getOverviewMetrics,
    getShopIdentity,
    getShopDisplayName,
    migrateShopIdentity,
    resolveStatementText,
    dispatch,
    runSelfTest
  };
});
