(function () {
  'use strict';

  const Engine = window.XianBaoEngine;
  const Platform = window.XianBaoPlatform;
  const STORAGE_KEY = 'xianbao_prod_v2_0';

  function loadState() {
    try {
      localStorage.removeItem('xianbao_state_v1');
      localStorage.removeItem('xianbao_state_v1_1');
      localStorage.removeItem('xianbao_prod_v1_2');
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.sales && parsed.kami && parsed.common) {
          parsed.meta = parsed.meta || {};
          parsed.meta.version = Engine.APP_VERSION;
          parsed.meta.theme = 'light';
          for (const shop of parsed.sales.shops || []) Engine.migrateShopIdentity(shop);
          if (['accounts', 'portability'].includes(parsed.meta.activeView)) {
            Object.assign(parsed.meta, { activeSection: 'common', activeView: 'settings', activeSubView: 'general' });
          }
          if (parsed.meta.activeView === 'templates') {
            parsed.meta.activeSection = 'library';
            if (parsed.meta.activeSubView === 'all') parsed.meta.activeSubView = 'message';
          }
          if (!['ALL', 'xianyu', 'taobao'].includes(parsed.meta.platformScope)) parsed.meta.platformScope = 'ALL';
          if (!parsed.meta.activeSubView || (parsed.meta.activeView === 'overview' && parsed.meta.activeSubView === 'all')) parsed.meta.activeSubView = 'dashboard';
          if (parsed.common.automation) {
            parsed.common.automation.currentVersion = Engine.APP_VERSION;
            if (parsed.common.automation.autoReplyCooldownSec == null) parsed.common.automation.autoReplyCooldownSec = 3;
          }
          const initTpl = Engine.createInitialState();
          if (!parsed.kami.categories) parsed.kami.categories = initTpl.kami.categories;
          if (!parsed.kami.statements) parsed.kami.statements = initTpl.kami.statements;
          if (!Array.isArray(parsed.kami.statementList) || parsed.kami.statementList.length === 0) {
            parsed.kami.statementList = initTpl.kami.statementList;
          }
          if (!parsed.sales.republishRules) parsed.sales.republishRules = [];
          if (!parsed.sales.automaticRules) parsed.sales.automaticRules = [];
          if (!parsed.sales.addressChanges) parsed.sales.addressChanges = [];
          if (!parsed.sales.freightTemplates) parsed.sales.freightTemplates = [];
          if (!parsed.sales.addresses) parsed.sales.addresses = [];
          if (!parsed.sales.autoRefundRules) parsed.sales.autoRefundRules = [];
          if (!parsed.sales.transfers) parsed.sales.transfers = [];
          for (const record of parsed.sales.transfers) {
            if (record.status !== 'success' || record.targetItemId) continue;
            const product = parsed.sales.products.find(p => p.id === record.productId && !p.xianyuItemId);
            if (product) Object.assign(product, { transferDraft: record.id, online: false, listType: 'drafts' });
            record.status = 'legacy';
          }
          for (const product of parsed.sales.products) {
            const source = !product.xianyuItemId && /^(TAOBAO|PDD|ALIBABA|CURIO)采集商品-\d{4}$/.exec(product.title);
            if (!source || product.transferDraft) continue;
            const record = parsed.sales.transfers.find(t => t.productId === product.id) || {
              id: 'legacy-transfer-' + product.id, productId: product.id, title: product.title,
              sourcePlatform: source[1].toLowerCase(), targetShopId: product.shopId, status: 'legacy'
            };
            if (!parsed.sales.transfers.includes(record)) parsed.sales.transfers.push(record);
            Object.assign(product, { transferDraft: record.id, online: false, listType: 'drafts' });
          }
          if (!parsed.common.worryFree) parsed.common.worryFree = initTpl.common.worryFree;
          if (!parsed.common.forms) parsed.common.forms = [];
          if (!parsed.common.accounts) parsed.common.accounts = [];
          if (!parsed.common.soundConfig) parsed.common.soundConfig = initTpl.common.soundConfig;
          if (!parsed.common.securityConfig) parsed.common.securityConfig = initTpl.common.securityConfig;
          if (!parsed.common.orderAutoMsgConfig) parsed.common.orderAutoMsgConfig = initTpl.common.orderAutoMsgConfig;
          for (const tpl of initTpl.kami.templates) {
            if (!parsed.kami.templates.some(t => t.id === tpl.id)) {
              parsed.kami.templates.push(tpl);
            }
          }
          return parsed;
        }
      }
    } catch (_) {}
    return Engine.createInitialState();
  }

  let state = loadState();
  const automation = window.XianBaoAutomation?.createRunner({ Engine, Platform, readState: () => state, persist: saveState });
  const replyStartedAt = Date.now();
  const replyResumePoints = new Map(state.sales.shops.map(shop => [shop.id,
    window.XianBaoAutomation?.replyResumeSince(state.common.automation.replyStatus?.[shop.id]?.checkedAt, replyStartedAt) ?? replyStartedAt]));
  const selectedProducts = new Set();
  let visibleProducts = [];
  let visibleOrders = [];
  let productOperationBusy = false;
  let navigationOpen = false;
  let searchQuery = '';
  let activeModal = null;
  let editingShopId = '';
  let transferDraft = {};
  let transferReading = false;
  let bindingTransferId = '';
  let editingProductId = '';
  let editingKindId = '';
  let editingConsignId = '';
  let editingGroupId = '';
  let editingTemplateId = '';
  let editingFreightId = '';
  let editingOrderId = '';
  let editingStmtId = '';
  let editingAutoReplyId = '';
  let editingBuyLimitId = '';
  let preselectedProductIdForConsign = '';
  let consignDraft = null;
  let showInlineAddTpl = false;
  let showInlineAddKind = false;
  let shopPlatFilter = 'ALL';
  let prodPlatFilter = 'ALL';
  let prodShopFilter = 'ALL';
  let orderPlatFilter = 'ALL';
  let orderShopFilter = 'ALL';
  let refundPlatFilter = 'ALL';
  let kindCategoryFilter = 'ALL';
  let stockStatusFilter = 'ALL';
  let stockKindFilter = 'ALL';
  let autoReplySceneFilter = 'ALL';
  let selectedSpecProductId = '';
  let lastTakenCardsText = '';
  let statusNotice = '';
  const DEFAULT_STMT_TEXT = '订单编号：{$订单编号}\' . "\\n\\n你好，该订单包含的商品为虚拟商品，发货后将不支持退换，如无异议可点击下方链接确认发货。如有异议请勿点击链接，直接申请退款。\\n" . \'{$发货确认链接}';
  let autoReplyTestInput = '';
  let autoReplyTestScene = 'consult';
  let autoReplyTestResult = null;
  let qrPollTimer = null;
  let qrModalState = {
    platform: 'xianyu',
    mode: 'qr',
    shopId: '',
    nick: '',
    memberId: '',
    cookies: '',
    appKey: '',
    appSecret: '',
    statusText: '正在连接认证网关...',
    qrCodeStatus: 'NEW',
    session: null,
    loadingQr: false,
    autoRefreshCount: 0,
    syncing: false
  };

  // 工作区导航
  const WORKSPACE_GROUPS = [
    {
      id: 'sales',
      title: '销售管理',
      items: [
        { section: 'sales', view: 'overview', defaultSub: 'dashboard', label: '经营概览' },
        { section: 'sales', view: 'shops', defaultSub: 'all', label: '授权店铺' },
        { section: 'sales', view: 'products', defaultSub: 'on-sale', label: '商品管理' },
        { section: 'sales', view: 'orders', defaultSub: 'all', label: '订单管理' },
        { section: 'sales', view: 'refunds', defaultSub: 'all', label: '售后管理' },
        { section: 'sales', view: 'transfer', defaultSub: 'taobao', label: '商品搬家' }
      ]
    },
    {
      id: 'common',
      title: '常用功能',
      items: [
        { section: 'common', view: 'buylimit', defaultSub: 'list', label: '限购' },
        { section: 'common', view: 'autoreply', defaultSub: 'list', label: '自动回复' },
        { section: 'common', view: 'worryfree', defaultSub: 'config', label: '无忧卖' },
        { section: 'common', view: 'blacklist', defaultSub: 'list', label: '黑名单' },
        { section: 'common', view: 'forms', defaultSub: 'export', label: '报表' },
        { section: 'common', view: 'automation', defaultSub: 'tasks', label: '自动任务' }
      ]
    },
    {
      id: 'kami',
      title: '虚拟发货管理',
      items: [
        { section: 'kami', view: 'kinds', defaultSub: 'list', label: '卡种管理' },
        { section: 'kami', view: 'stock', defaultSub: 'all', label: '卡密库存' },
        { section: 'kami', view: 'consign', defaultSub: 'xianyu-list', label: '自动发货' },
        { section: 'kami', view: 'groups', defaultSub: 'list', label: '组合卡种' },
        { section: 'kami', view: 'records', defaultSub: 'all', label: '发货记录' },
        { section: 'kami', view: 'recycle', defaultSub: 'all', label: '回收站' }
      ]
    },
    {
      id: 'library',
      title: '素材与模板',
      items: [{ section: 'library', view: 'templates', defaultSub: 'message', label: '模板创建' }]
    },
    {
      id: 'system',
      title: '系统设置',
      items: [
        { section: 'common', view: 'settings', defaultSub: 'general', label: '偏好设置' },
        { section: 'common', view: 'logs', defaultSub: 'all', label: '日志' },
      ]
    }
  ];

  function getSecNavConfig(section, view) {
    const prods = state.sales.products.filter(p => matchPlatformScope(p.platform));
    const ords = state.sales.orders.filter(o => matchPlatformScope(o.platform));
    const rfs = state.sales.refunds.filter(r => matchPlatformScope(r.platform));
    const shops = state.sales.shops || [];

    if (section === 'sales' && view === 'overview') {
      return {
        title: '统计管理',
        items: [
          { id: 'dashboard', label: '销售统计总览' },
          { id: 'shop-rank', label: '店铺营收报表' },
          { id: 'realtime-flow', label: '实时发货监控' }
        ]
      };
    }
    if (section === 'sales' && view === 'shops') {
      return {
        title: '店铺管理',
        items: [
          { id: 'all', label: '全部店铺', badge: shops.filter(s => matchPlatformScope(s.platform)).length },
          { id: 'xianyu', label: '闲鱼店铺', badge: shops.filter(s => (s.platform || 'xianyu') === 'xianyu').length },
          { id: 'taobao', label: '淘宝店铺', badge: shops.filter(s => s.platform === 'taobao').length },
          { id: 'detail', label: '店铺详情配置' }
        ]
      };
    }
    if (section === 'sales' && view === 'products') {
      return {
        title: '闲鱼商品',
        items: [
          { id: 'on-sale', label: '销售中', badge: prods.filter(p => p.online && (p.listType || 'on-sale') === 'on-sale').length },
          { id: 'drafts', label: '草稿箱', badge: prods.filter(p => p.listType === 'drafts').length },
          { id: 'wait-pub', label: '待发布', badge: prods.filter(p => p.listType === 'wait-pub').length },
          { id: 'processing', label: '发布中', badge: prods.filter(p => p.listType === 'processing').length },
          { id: 'auction', label: '拍卖中', badge: prods.filter(p => p.listType === 'auction').length },
          { id: 'manual-down', label: '手动下架', badge: prods.filter(p => !p.online || p.listType === 'manual-down').length },
          { id: 'auto-down', label: '自动下架', badge: prods.filter(p => p.listType === 'auto-down').length },
          { id: 'sold-down', label: '售出下架', badge: prods.filter(p => p.listType === 'sold-down').length },
          { id: 'auction-down', label: '流拍下架', badge: prods.filter(p => p.listType === 'auction-down').length },
          { id: 'restore', label: '恢复列表', badge: prods.filter(p => p.listType === 'restore').length },
          { id: 'retrieve', label: '回收站', badge: prods.filter(p => p.listType === 'retrieve').length },
          { id: 'specs', label: '规格管理' }
        ],
        groups: [
          {
            title: '功能操作',
            children: [
              { id: 'republish', label: '循环发布', badge: (state.sales.republishRules || []).length },
              { id: 'automatic', label: '自动上下架', badge: (state.sales.automaticRules || []).length },
              { id: 'export', label: '导出记录' },
              { id: 'import', label: '导入记录' }
            ]
          }
        ]
      };
    }
    if (section === 'sales' && view === 'orders') {
      return {
        title: '订单管理',
        items: [
          { id: 'all', label: '全部订单', badge: ords.length },
          { id: 'wait-pay', label: '待付款', badge: ords.filter(o => o.status === 'pending_pay' || o.status === 'wait_pay').length },
          { id: 'wait-send', label: '待发货', badge: ords.filter(o => o.status === 'pending_ship').length },
          { id: 'sended', label: '已发货', badge: ords.filter(o => o.status === 'shipped').length },
          { id: 'refunding', label: '退款中', badge: ords.filter(o => o.status === 'refunding' || o.status === 'refunded').length },
          { id: 'success', label: '交易成功', badge: ords.filter(o => o.status === 'completed').length },
          { id: 'rated', label: '已评价', badge: ords.filter(o => o.status === 'rated').length },
          { id: 'closed', label: '交易关闭', badge: ords.filter(o => o.status === 'closed').length },
          { id: 'blocked', label: '风控拦截', badge: ords.filter(o => o.status === 'blocked').length },
          { id: 'xianyu', label: '闲鱼订单', badge: ords.filter(o => (o.platform || 'xianyu') === 'xianyu').length },
          { id: 'taobao', label: '淘宝订单', badge: ords.filter(o => o.platform === 'taobao').length }
        ],
        groups: [
          {
            title: '功能操作',
            children: [
              { id: 'address-change', label: '修改收货地址', badge: (state.sales.addressChanges || []).length },
              { id: 'freight', label: '运费模板', badge: (state.sales.freightTemplates || []).length },
              { id: 'addresses', label: '地址库管理', badge: (state.sales.addresses || []).length },
              { id: 'batch-ship', label: '批量发货' },
              { id: 'export', label: '订单导出记录' }
            ]
          }
        ]
      };
    }
    if (section === 'sales' && view === 'refunds') {
      return {
        title: '售后管理',
        items: [
          { id: 'all', label: '全部售后', badge: rfs.length },
          { id: 'wait-deliver', label: '未发货仅退款', badge: rfs.filter(r => r.cardStatus === 'unsold').length },
          { id: 'already-deliver', label: '已发货仅退款', badge: rfs.filter(r => r.cardStatus !== 'unsold').length },
          { id: 'return', label: '退货退款', badge: rfs.filter(r => /退货/.test(String(r.refundType || r.reason || ''))).length },
          { id: 'compensation', label: '协商赔付', badge: rfs.filter(r => /赔付|补偿/.test(String(r.refundType || r.reason || ''))).length },
          { id: 'dispute', label: '小法庭纠纷', badge: rfs.filter(r => Boolean(r.disputeId) || /小法庭|纠纷|评审/.test(String(r.statusTitle || r.reason || ''))).length },
          { id: 'complaint', label: '消保投诉', badge: rfs.filter(r => /投诉|消保/.test(String(r.statusTitle || r.reason || ''))).length }
        ],
        groups: [
          {
            title: '功能操作',
            children: [
              { id: 'auto-config', label: '自动退款设置', badge: (state.sales.autoRefundRules || []).length },
              { id: 'export', label: '售后导出记录' }
            ]
          }
        ]
      };
    }
    if (section === 'sales' && view === 'transfer') {
      return {
        title: '商品搬家',
        items: [
          { id: 'taobao', label: '淘宝搬家' },
          { id: 'pdd', label: '拼多多搬家' },
          { id: 'alibaba', label: '1688搬家' },
          { id: 'curio', label: '闲鱼商品搬家' }
        ]
      };
    }
    if (section === 'kami' && view === 'kinds') {
      return {
        title: '卡种管理',
        items: [
          { id: 'list', label: '卡种列表', badge: state.kami.kinds.length },
          { id: 'create', label: '创建卡种' },
          { id: 'categories', label: '卡种分类', badge: (state.kami.categories || []).length }
        ]
      };
    }
    if (section === 'kami' && view === 'stock') {
      return {
        title: '卡密库存',
        items: [
          { id: 'all', label: '全部卡密', badge: state.kami.stock.length },
          { id: 'unsold', label: '未售卡密', badge: state.kami.stock.filter(s => s.status === 'unsold').length },
          { id: 'sold', label: '已售卡密', badge: state.kami.stock.filter(s => s.status === 'sold').length },
          { id: 'import', label: '批量导卡' },
          { id: 'take', label: '手动提卡' }
        ]
      };
    }
    if (section === 'kami' && view === 'consign') {
      return {
        title: '自动发货',
        items: [],
        groups: [
          {
            title: '闲鱼发货',
            children: [
              { id: 'xianyu-list', label: '闲鱼发货设置', badge: state.kami.consignRules.filter(r => (r.platform || 'xianyu') === 'xianyu').length },
              { id: 'xianyu-edit', label: '新增三段式规则' },
              { id: 'xianyu-stmt', label: '闲鱼发货声明' }
            ]
          },
          {
            title: '淘宝发货',
            children: [
              { id: 'taobao-list', label: '淘宝发货设置', badge: state.kami.consignRules.filter(r => r.platform === 'taobao').length },
              { id: 'taobao-edit', label: '新增淘宝规则' },
              { id: 'taobao-stmt', label: '淘宝发货声明' }
            ]
          }
        ]
      };
    }
    if (section === 'kami' && view === 'groups') {
      return {
        title: '组合卡种',
        items: [
          { id: 'list', label: '组合列表', badge: state.kami.groups.length },
          { id: 'create', label: '创建组合' }
        ]
      };
    }
    if (view === 'templates') {
      return {
        title: '模板创建',
        items: [
          { id: 'message', label: '发货内容' },
          { id: 'statement', label: '发货声明' },
          { id: 'reply', label: '自动回复' },
          { id: 'description', label: '商品详情' },
          { id: 'shipping', label: '运费模板' },
          { id: 'autorate', label: '自动回评' }
        ]
      };
    }
    if (section === 'kami' && view === 'records') {
      return {
        title: '发货记录',
        items: [
          { id: 'all', label: '全部流水', badge: state.kami.records.length },
          { id: 'paid', label: '付款后发货', badge: state.kami.records.filter(r => r.stage === 'paid').length },
          { id: 'receive_gift', label: '收货后赠送', badge: state.kami.records.filter(r => r.stage === 'receive_gift').length },
          { id: 'rate_gift', label: '好评后赠送', badge: state.kami.records.filter(r => r.stage === 'rate_gift').length },
          { id: 'manual', label: '手动提卡', badge: state.kami.records.filter(r => r.stage === 'manual').length }
        ]
      };
    }
    if (section === 'kami' && view === 'recycle') {
      return {
        title: '卡密回收站',
        items: [
          { id: 'all', label: '回收站列表', badge: state.kami.recycle.length }
        ]
      };
    }
    if (section === 'common' && view === 'buylimit') {
      return {
        title: '商品限购',
        items: [
          { id: 'list', label: '限购列表', badge: state.common.buyLimits.length },
          { id: 'create', label: '新增限购' }
        ]
      };
    }
    if (section === 'common' && view === 'autoreply') {
      return {
        title: '自动回复',
        items: [
          { id: 'list', label: '回复规则列表', badge: state.common.autoReplies.length },
          { id: 'consult', label: '售前咨询词库' },
          { id: 'unpaid', label: '未付款催付' },
          { id: 'received', label: '收货好评关怀' },
          { id: 'aftersale', label: '售后安抚回复' }
        ]
      };
    }
    if (section === 'common' && view === 'worryfree') {
      return {
        title: '闲鱼无忧卖',
        items: [
          { id: 'config', label: '无忧卖托管设置' },
          { id: 'products', label: '托管商品列表', badge: prods.length }
        ]
      };
    }
    if (section === 'common' && view === 'blacklist') {
      return {
        title: '黑名单风控',
        items: [
          { id: 'list', label: '黑名单列表', badge: state.common.blacklist.length },
          { id: 'intercepted', label: '拦截日志' }
        ]
      };
    }
    if (section === 'common' && view === 'forms') {
      return {
        title: '报表中心',
        items: [
          { id: 'export', label: '导出记录', badge: (state.common.forms || []).filter(f => f.direction !== 'import').length },
          { id: 'import', label: '导入记录', badge: (state.common.forms || []).filter(f => f.direction === 'import').length }
        ]
      };
    }
    if (section === 'common' && view === 'automation') {
      return {
        title: '自动化任务',
        items: [
          { id: 'tasks', label: '守护任务总览' },
          { id: 'polish', label: '定时任务设置' }
        ]
      };
    }
    if (section === 'common' && view === 'settings') {
      return {
        title: '系统配置',
        items: [
          { id: 'general', label: '基础参数设置' },
          { id: 'sound', label: '声音提醒配置' },
          { id: 'security', label: '安全密码设置' }
        ]
      };
    }
    if (section === 'common' && view === 'logs') {
      return {
        title: '系统日志',
        items: [
          { id: 'all', label: '业务与安全日志' }
        ]
      };
    }
    return {
      title: '工作台', items: []
    };
  }
  function renderBrandLogo(size = 36) {
    const src = window.__XIANBAO_BRAND_ICON__ || '../../assets/logo.svg';
    return `<img class="brand-logo-svg" src="${esc(src)}" width="${size}" height="${size}" alt="" />`;
  }

  // ==================== 扫码授权与原生 Cookie 同步引擎 ====================
  function stopQrPolling() {
    if (qrPollTimer) {
      clearInterval(qrPollTimer);
      qrPollTimer = null;
    }
  }

  async function initQrSession(platformId, existingShop) {
    stopQrPolling();
    const plat = platformId === 'taobao' ? 'taobao' : 'xianyu';
    qrModalState.platform = plat;
    qrModalState.session = null;
    qrModalState.loadingQr = true;
    if (existingShop) {
      qrModalState.shopId = existingShop.id;
      qrModalState.nick = existingShop.nick || '';
      qrModalState.memberId = existingShop.memberId;
      qrModalState.cookies = existingShop.cookies || '';
      qrModalState.appKey = existingShop.appKey || '';
      qrModalState.appSecret = existingShop.appSecret || '';
    } else if (!qrModalState.shopId) {
      qrModalState.nick = '';
      qrModalState.memberId = '';
      qrModalState.cookies = '';
      qrModalState.appKey = '';
      qrModalState.appSecret = '';
    }
    qrModalState.statusText = `正在生成${plat === 'taobao' ? '手机淘宝' : '闲鱼 APP'}登录二维码...`;
    qrModalState.qrCodeStatus = 'NEW';
    render();

    if (!Platform) return;
    const session = await Platform.generatePlatformQr(plat);
    qrModalState.session = session;
    qrModalState.loadingQr = false;
    qrModalState.statusText = session.live
      ? `请使用${plat === 'taobao' ? '手机淘宝' : '闲鱼 APP'}扫码授权`
      : (session.error || '认证网关连接失败，请切换 Cookie 接入');
    render();

    qrPollTimer = setInterval(async () => {
      if (activeModal !== 'qrLogin' || qrModalState.mode !== 'qr' || !qrModalState.session || qrModalState.syncing) {
        return;
      }
      const pollRes = await Platform.pollPlatformQr(qrModalState.session);
      if (!pollRes || !pollRes.ok) return;
      qrModalState.session.cookies = pollRes.cookies || qrModalState.session.cookies;
      let visualUpdated = false;
      if (pollRes.qrDataUrl && pollRes.qrDataUrl !== qrModalState.session.qrDataUrl) {
        qrModalState.session.qrDataUrl = pollRes.qrDataUrl;
        visualUpdated = true;
      }
      if (pollRes.codeContent && pollRes.codeContent !== qrModalState.session.codeContent) {
        qrModalState.session.codeContent = pollRes.codeContent;
        qrModalState.session.lgToken = pollRes.lgToken || qrModalState.session.lgToken;
        qrModalState.session.qrSvg = pollRes.qrSvg || qrModalState.session.qrSvg;
        visualUpdated = true;
      }
      qrModalState.qrCodeStatus = pollRes.qrCodeStatus || 'NEW';

      if (pollRes.qrCodeStatus === 'SCANED') {
        qrModalState.statusText = '已扫码，请在手机端点击确认授权...';
        render();
      } else if (pollRes.qrCodeStatus === 'CONFIRMED') {
        stopQrPolling();
        qrModalState.autoRefreshCount = 0;
        qrModalState.statusText = '扫码确认成功，正在同步店铺与在售商品...';
        if (pollRes.profile && pollRes.profile.nick) qrModalState.nick = pollRes.profile.nick;
        if (pollRes.profile && pollRes.profile.userId) qrModalState.memberId = pollRes.profile.userId;
        qrModalState.cookies = pollRes.cookies || '';
        render();
        await completeQrAuthorizationAndSync();
      } else if (pollRes.qrCodeStatus === 'EXPIRED' || pollRes.qrCodeStatus === 'CANCELED') {
        stopQrPolling();
        if (qrModalState.autoRefreshCount < 5 && activeModal === 'qrLogin') {
          qrModalState.autoRefreshCount += 1;
          initQrSession(qrModalState.platform);
        } else {
          qrModalState.statusText = '二维码已过期，请点击刷新二维码';
          render();
        }
      } else if (visualUpdated) {
        render();
      }
    }, 1500);
  }

  async function completeQrAuthorizationAndSync() {
    if (qrModalState.syncing) return;
    const nickEl = document.getElementById('qr-shop-nick');
    const memberEl = document.getElementById('qr-shop-member');
    const cookieEl = document.getElementById('qr-shop-cookies');
    const appKeyEl = document.getElementById('qr-shop-appkey');
    const appSecretEl = document.getElementById('qr-shop-appsecret');

    if (nickEl && nickEl.value.trim()) qrModalState.nick = nickEl.value.trim();
    if (memberEl && memberEl.value.trim()) qrModalState.memberId = memberEl.value.trim();
    if (cookieEl && cookieEl.value.trim()) qrModalState.cookies = cookieEl.value.trim();
    if (appKeyEl && appKeyEl.value.trim()) qrModalState.appKey = appKeyEl.value.trim();
    if (appSecretEl && appSecretEl.value.trim()) qrModalState.appSecret = appSecretEl.value.trim();

    if (qrModalState.mode === 'qr' && qrModalState.qrCodeStatus !== 'CONFIRMED') {
      if (Platform && qrModalState.session && qrModalState.session.lgToken) {
        const pollRes = await Platform.pollPlatformQr(qrModalState.session);
        if (pollRes && pollRes.qrCodeStatus === 'CONFIRMED') {
          qrModalState.qrCodeStatus = 'CONFIRMED';
          if (pollRes.profile && pollRes.profile.nick) qrModalState.nick = pollRes.profile.nick;
          if (pollRes.profile && pollRes.profile.userId) qrModalState.memberId = pollRes.profile.userId;
          qrModalState.cookies = pollRes.cookies || qrModalState.cookies;
        } else {
          qrModalState.statusText = '尚未检测到手机端扫码确认，请先完成扫码或切换至 Cookie 接入';
          render();
          return { ok: false, error: qrModalState.statusText };
        }
      } else {
        qrModalState.statusText = '请先在手机端完成扫码确认，或切换至 Cookie 接入';
        render();
        return { ok: false, error: qrModalState.statusText };
      }
    }

    if (qrModalState.mode === 'cookie' && !qrModalState.cookies && !qrModalState.appKey && !qrModalState.nick) {
      return { ok: false, error: '请填写店铺 Cookie 或卖家账号信息' };
    }

    qrModalState.syncing = true;
    if (qrModalState.cookies && Platform) {
      const prof = Platform.extractProfileFromCookies(qrModalState.cookies, qrModalState.platform);
      if (prof.nick && !qrModalState.nick.trim()) qrModalState.nick = prof.nick;
      if (prof.userId) qrModalState.memberId = prof.userId;
    }

    qrModalState.statusText = '正在握手 MTOP 网关并同步店铺、商品与订单...';
    render();

    let remote = { cookies: qrModalState.cookies, remoteProfile: {}, remoteItems: [], remoteOrders: [] };
    if (Platform) {
      try {
        remote = await Platform.fetchShopRemoteData({
          platform: qrModalState.platform,
          nick: qrModalState.nick,
          memberId: qrModalState.memberId,
          appKey: qrModalState.appKey,
          appSecret: qrModalState.appSecret,
          cookies: qrModalState.cookies || (qrModalState.session && qrModalState.session.cookies) || ''
        });
      } catch (_) {}
    }

    stopQrPolling();
    qrModalState.syncing = false;
    activeModal = null;

    const authOut = execDispatch('shop.authorizeQr', {
      shopId: qrModalState.shopId || undefined,
      platform: qrModalState.platform,
      nick: qrModalState.nick,
      memberId: qrModalState.memberId,
      authMode: qrModalState.mode,
      cookies: remote.cookies || qrModalState.cookies,
      appKey: qrModalState.appKey,
      appSecret: qrModalState.appSecret,
      mtopToken: (remote.remoteProfile && remote.remoteProfile.mtopToken) || '',
      remoteProfile: remote.remoteProfile,
      remoteItems: remote.remoteItems, remoteItemsComplete: remote.remoteItemsComplete,
      remoteOrders: remote.remoteOrders,
      remoteRefunds: remote.remoteRefunds
    });

    if (authOut && authOut.ok && authOut.sync) {
      await pushAutoDeliveredOrders(authOut.shop, authOut.sync.autoDeliveredList);
      statusNotice = `已授权并同步 [${Engine.getShopDisplayName(authOut.shop)}] · 商品 ${authOut.sync.syncedProducts || 0} · 订单 ${authOut.sync.syncedOrders || 0}`;
      render();
    } else if (authOut && !authOut.ok) {
      statusNotice = authOut.error || '授权未完成';
      render();
    }
    return authOut;
  }

  async function pushAutoDeliveredOrders(shop, autoDeliveredList) {
    let sent = 0;
    for (const item of autoDeliveredList || []) {
      const order = state.sales.orders.find(o => o.id === item.orderId);
      if (!order || order.shopId !== shop.id || !automation) continue;
      if (await automation.sendDelivery(shop, order, item.messages || order.deliveryMessages)) sent++;
    }
    return sent;
  }

  function healShopAuthenticatedCookies(rem) {
    if (!rem?.authenticatedUserId || !rem.authenticatedCookies) return;
    const authUid = String(rem.authenticatedUserId || '');
    const cMap = Platform && typeof Platform.parseCookieString === 'function'
      ? Platform.parseCookieString(rem.authenticatedCookies)
      : {};
    if (cMap.unb && authUid && String(cMap.unb) !== authUid) return;
    const matchedShop = state.sales.shops.find(sh => sh.platform === 'xianyu' &&
      String(sh.sellerId || sh.memberId || '') === authUid);
    if (matchedShop && (!cMap.unb || !matchedShop.sellerId || String(cMap.unb) === String(matchedShop.sellerId))) {
      matchedShop.cookies = rem.authenticatedCookies;
      matchedShop.online = true;
    }
  }

  async function syncShopWithRemote(shopId) {
    statusNotice = '正在同步平台店铺与在售商品数据...';
    render();
    if (!shopId || shopId === 'ALL') {
      if (state.sales.shops.length === 0) {
        const rec = await autoRecoverNativeSessions();
        if (rec && rec.recovered > 0) {
          return { ok: true, syncedShops: state.sales.shops.length };
        }
      }
      let totalProds = 0;
      let totalOrds = 0;
      for (const s of state.sales.shops) {
        if (Platform) {
          try {
            const rem = await Platform.fetchShopRemoteData(s);
            healShopAuthenticatedCookies(rem);
            const sOut = Engine.dispatch(state, 'shop.sync', {
              id: s.id,
              cookies: (!s.sellerId || !rem.authenticatedUserId || String(s.sellerId) === String(rem.authenticatedUserId)) ? rem.cookies : s.cookies,
              remoteProfile: rem.remoteProfile,
              remoteItems: rem.remoteItems, remoteItemsComplete: rem.remoteItemsComplete,
              remoteOrders: rem.remoteOrders,
              remoteRefunds: rem.remoteRefunds
            });
            totalProds += (sOut.syncedProducts || 0);
            totalOrds += (sOut.syncedOrders || 0);
            await pushAutoDeliveredOrders(s, sOut.autoDeliveredList);
          } catch (_) {
            Engine.dispatch(state, 'shop.sync', { id: s.id });
          }
        } else {
          Engine.dispatch(state, 'shop.sync', { id: s.id });
        }
      }
      statusNotice = `已同步 ${state.sales.shops.length} 家店铺 · 商品 ${totalProds} · 订单 ${totalOrds}`;
      saveState();
      render();
      return { ok: true, syncedShops: state.sales.shops.length };
    }

    const shop = state.sales.shops.find(s => s.id === shopId);
    if (!shop) return { ok: false, error: '店铺不存在' };
    let rem = { cookies: shop.cookies, remoteProfile: {}, remoteItems: [], remoteOrders: [], remoteRefunds: [] };
    if (Platform) {
      try {
        rem = await Platform.fetchShopRemoteData(shop);
        healShopAuthenticatedCookies(rem);
      } catch (_) {}
    }
    const out = execDispatch('shop.sync', {
      id: shop.id,
      cookies: (!shop.sellerId || !rem.authenticatedUserId || String(shop.sellerId) === String(rem.authenticatedUserId)) ? rem.cookies : shop.cookies,
      remoteProfile: rem.remoteProfile,
      remoteItems: rem.remoteItems, remoteItemsComplete: rem.remoteItemsComplete,
      remoteOrders: rem.remoteOrders,
      remoteRefunds: rem.remoteRefunds
    });
    if (out && out.ok) {
      await pushAutoDeliveredOrders(shop, out.autoDeliveredList);
      statusNotice = `已同步 [${Engine.getShopDisplayName(shop)}] · 商品 ${out.syncedProducts || 0} · 订单 ${out.syncedOrders || 0}`;
      render();
    }
    return out;
  }

  async function autoRecoverNativeSessions() {
    if (!Platform || typeof Platform.harvestNativeCookies !== 'function') {
      return { ok: false, recovered: 0 };
    }
    let recovered = 0;
    if (state.sales.shops.length === 0) {
      for (const plat of ['xianyu', 'taobao']) {
        try {
          const harv = await Platform.harvestNativeCookies(plat);
          if (harv && harv.ok && harv.cookies) {
            const uid = (harv.profile && harv.profile.userId) || '';
            const nick = (harv.profile && harv.profile.nick) || '';
            const rem = await Platform.fetchShopRemoteData({
              platform: plat,
              nick,
              memberId: nick || uid,
              sellerId: uid,
              cookies: harv.cookies
            });
            const authOut = Engine.dispatch(state, 'shop.authorizeQr', {
              platform: plat,
              nick: (rem.remoteProfile && rem.remoteProfile.nick) || nick || uid,
              memberId: (rem.remoteProfile && rem.remoteProfile.memberId) || nick || uid,
              sellerId: (rem.remoteProfile && rem.remoteProfile.sellerId) || uid,
              authMode: 'qr',
              cookies: rem.cookies || harv.cookies,
              mtopToken: (rem.remoteProfile && rem.remoteProfile.mtopToken) || '',
              remoteProfile: rem.remoteProfile,
              remoteItems: rem.remoteItems, remoteItemsComplete: rem.remoteItemsComplete,
              remoteOrders: rem.remoteOrders,
              remoteRefunds: rem.remoteRefunds
            });
            if (authOut && authOut.ok) {
              recovered++;
              statusNotice = `已同步店铺 [${Engine.getShopDisplayName(authOut.shop)}] · 在售商品 ${state.sales.products.filter(p => p.shopId === authOut.shop.id).length}`;
            }
          }
        } catch (_) {}
      }
    }
    if (recovered > 0) {
      saveState();
      render();
    } else if (state.sales.shops.length > 0) {
      for (const s of state.sales.shops) {
        if (s.cookies || s.sellerId || s.memberId) {
          try {
            const rem = await Platform.fetchShopRemoteData(s);
            healShopAuthenticatedCookies(rem);
            const sOut = Engine.dispatch(state, 'shop.sync', {
              id: s.id,
              cookies: (!s.sellerId || !rem.authenticatedUserId || String(s.sellerId) === String(rem.authenticatedUserId)) ? (rem.cookies || s.cookies) : s.cookies,
              remoteProfile: rem.remoteProfile,
              remoteItems: rem.remoteItems, remoteItemsComplete: rem.remoteItemsComplete,
              remoteOrders: rem.remoteOrders,
              remoteRefunds: rem.remoteRefunds
            });
            if (sOut && sOut.autoDeliveredList && sOut.autoDeliveredList.length > 0) {
              await pushAutoDeliveredOrders(s, sOut.autoDeliveredList);
            }
            saveState();
            render();
          } catch (_) {}
        }
      }
    }
    return { ok: true, recovered };
  }

  let bgOrderPollBusy = false;
  const replyPollBusy = new Set();
  const replyPollAgain = new Set();
  const replyDueTimers = new Map();
  async function pollRemoteReplies(onlySellerId) {
    if (!automation || !Platform?.fetchShopMessages || qrModalState.syncing) return;
    Platform.pruneImConnections?.(state.sales.shops);
    let changed = false;
    await Promise.allSettled(state.sales.shops.map(async shop => {
      if (shop.platform === 'taobao' || !shop.cookies || (onlySellerId && String(shop.sellerId) !== String(onlySellerId))) return;
      if (replyPollBusy.has(shop.id)) { if (onlySellerId) replyPollAgain.add(shop.id); return; }
      const a = state.common.automation;
      const snapshot = () => {
        const status = a.replyStatus?.[shop.id] || {};
        return JSON.stringify([shop.imConnected, shop.authStatus, status.status, status.detail, status.lastSentAt, status.lastError]);
      };
      const previous = snapshot();
      replyPollBusy.add(shop.id);
      try {
        const remote = await Platform.fetchShopMessages(shop);
        Engine.dispatch(state, 'shop.connection.update', { id: shop.id, ...remote });
        await automation.replies(shop, remote, replyResumePoints.get(shop.id) ?? replyStartedAt);
      } catch (_) {
        shop.imConnected = false;
        await automation.replies(shop, { imConnected: false, reason: '消息检查失败，正在自动重连' }, replyStartedAt);
      } finally {
        replyPollBusy.delete(shop.id); saveState(); changed = changed || previous !== snapshot();
        clearTimeout(replyDueTimers.get(shop.id)); replyDueTimers.delete(shop.id);
        const reply = a.replyStatus?.[shop.id];
        if (['scheduled', 'retrying'].includes(reply?.status) && reply.retryAt > Date.now()) {
          const timer = setTimeout(() => { replyDueTimers.delete(shop.id); pollRemoteReplies(shop.sellerId).catch(() => {}); }, Math.max(20, reply.retryAt - Date.now()));
          timer?.unref?.(); replyDueTimers.set(shop.id, timer);
        }
        if (replyPollAgain.delete(shop.id)) Promise.resolve().then(() => pollRemoteReplies(shop.sellerId)).catch(() => {});
      }
    }));
    if (changed && !activeModal && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render();
  }

  let lastCatalogCheck = 0;
  let catalogSyncBusy = false;
  async function refreshShopCatalogs() {
    if (catalogSyncBusy) return;
    catalogSyncBusy = true;
    const seenShops = new Set();
    try {
      for (const shop of [...state.sales.shops]) {
        if (!shop.cookies) continue;
        const identity = (shop.platform || 'xianyu') + ':' + (shop.sellerId || shop.id);
        if (seenShops.has(identity)) continue;
        seenShops.add(identity);
        try {
          const remote = await Platform.fetchShopRemoteData(shop);
          healShopAuthenticatedCookies(remote);
          const snapshot = () => JSON.stringify([
            state.sales.products.map(p => [p.id, p.title, p.online, p.stock, p.stockSyncError, Boolean(p.stockSyncedAt)]), state.sales.refunds.map(r => [r.id, r.status, r.latestNotice]),
            state.sales.orders.map(o => [o.id, o.status, o.itemTitle, o.buyerConfirmation?.sentAt, o.buyerConfirmation?.confirmedAt, o.remoteDelivery?.status]),
            Engine.getShopIdentity(shop), shop.imConnected, state.common.automation.activity?.[0]?.at
          ]);
          const previous = snapshot();
          const ownerMatches = !shop.sellerId || !remote.authenticatedUserId || String(shop.sellerId) === String(remote.authenticatedUserId);
          shop.imConnected = Boolean(remote.imConnected);
          const synced = Engine.dispatch(state, 'shop.sync', {
            id: shop.id, cookies: ownerMatches ? remote.cookies : shop.cookies,
            remoteProfile: remote.remoteProfile, remoteItems: remote.remoteItems, remoteItemsComplete: remote.remoteItemsComplete,
            remoteOrders: ownerMatches ? remote.remoteOrders : [], remoteRefunds: ownerMatches ? remote.remoteRefunds : []
          });
          if (ownerMatches) {
            await pushAutoDeliveredOrders(shop, synced.autoDeliveredList);
            saveState();
            await automation?.confirmations(shop, remote.remoteOrders);
            await automation?.restock(shop);
          }
          const shopChanged = previous !== snapshot();
          if (shopChanged && !ownerMatches) saveState();
        } catch (_) {}
      }
    } finally {
      catalogSyncBusy = false; saveState();
      if (!activeModal && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render();
    }
  }

  async function pollRemoteOrdersAndAutoDeliver() {
    if (bgOrderPollBusy || !Platform || qrModalState.syncing || state.sales.shops.length === 0) return;
    bgOrderPollBusy = true;
    try {
      let changed = false;
      let deliveredCount = 0;
      const full = Date.now() - lastCatalogCheck >= 5 * 60000;
      if (full) lastCatalogCheck = Date.now();
      await Promise.allSettled([...state.sales.shops].map(async shop => {
        if (!shop.cookies) return;
        try {
          const remote = Platform.fetchShopOrders ? await Platform.fetchShopOrders(shop) : await Platform.fetchShopRemoteData(shop);
          Engine.dispatch(state, 'shop.connection.update', { id: shop.id, ...remote, ...remote.remoteProfile });
          const synced = Engine.dispatch(state, 'shop.sync', { id: shop.id, ...remote });
          deliveredCount += await pushAutoDeliveredOrders(shop, synced.autoDeliveredList);
          await automation?.confirmations(shop, remote.remoteOrders);
          saveState(); changed = changed || Boolean(remote.remoteOrders?.length || remote.remoteRefunds?.length);
        } catch (_) {}
      }));
      if (full) refreshShopCatalogs().catch(() => {});
      if (changed) {
        if (deliveredCount) statusNotice = `平台已接收 ${deliveredCount} 笔自动发货`;
        const tag = document.activeElement?.tagName;
        if (!activeModal && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) render();
      }
    } finally {
      bgOrderPollBusy = false;
    }
  }

  async function runProductOperation(action, ids, options) {
    if (!automation || productOperationBusy || !ids.length) return;
    productOperationBusy = true;
    statusNotice = `正在处理 ${ids.length} 件商品…`;
    render();
    try {
      const result = await automation.products(action, ids, options);
      const reason = result.results.find(r => !r.ok)?.reason;
      statusNotice = action === 'polish'
        ? `擦亮结果：本次擦亮 ${result.succeeded} 件 · 已擦亮 ${result.already || 0} 件 · 失败 ${result.failed} 件${reason ? ' · ' + reason : ''}`
        : `商品操作完成：成功 ${result.succeeded} 件，失败 ${result.failed} 件${reason ? ' · ' + reason : ''}`;
      return result;
    } finally { productOperationBusy = false; render(); }
  }

  function polishScopeShopIds(useProductFilter = true) {
    return state.sales.shops.filter(shop => shop.platform !== 'taobao' && matchPlatformScope(shop.platform) &&
      (!useProductFilter || prodShopFilter === 'ALL' || shop.id === prodShopFilter) &&
      state.sales.products.some(p => p.shopId === shop.id && p.online && p.xianyuItemId && !p.transferDraft)).map(s => s.id);
  }

  async function runShopPolishOperation(ids) {
    if (!automation?.polishShops || productOperationBusy || !ids.length) return;
    productOperationBusy = true; statusNotice = `正在核验并处理 ${ids.length} 家店铺的官方一键擦亮…`; render();
    try {
      const result = await automation.polishShops(ids);
      const reason = result.results.find(r => !r.ok)?.reason;
      statusNotice = `官方一键擦亮：本次完成 ${result.succeeded} 店 · 已完成 ${result.already} 店 · 失败 ${result.failed} 店${reason ? ' · ' + reason : ''}`;
    } finally { productOperationBusy = false; render(); }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
    if (window.__XIANBAO_SERVER_SYNC__) {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state)
      }).catch(() => {});
    }
  }

  function execDispatch(action, payload) {
    const res = Engine.dispatch(state, action, payload);
    const deliveries = ['order.deliverManual', 'order.swapCard'].includes(action) && res.ok ? [res] :
      action === 'order.batchShip' ? (res.deliveries || []) : [];
    for (const delivery of deliveries) {
      const order = delivery.order;
      const shop = state.sales.shops.find(s => s.id === order?.shopId);
      if (automation && shop && (shop.cookies || shop.appKey) && order.sessionId) {
        automation.sendDelivery(shop, order, delivery.deliveryMessages).then(ok => {
          statusNotice = ok ? '平台已接收发货' : '发货未获平台确认，请检查订单';
          render();
        });
      }
    }
    if (res && res.ok === false) statusNotice = res.reason || res.error || '操作未完成';
    saveState();
    render();
    return res;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function matchPlatformScope(itemPlatform) {
    const scope = state.meta.platformScope || 'ALL';
    if (scope === 'ALL') return true;
    return (itemPlatform || 'xianyu') === scope;
  }

  const ICON_PATHS = {
    overview: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 16v-4m4 4V8m4 8v-6"/>',
    shops: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10h18M9 20v-5h6v5"/>',
    products: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10"/>',
    orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6"/>',
    refunds: '<path d="M8 7 3 12l5 5m-5-5h12a5 5 0 1 0 0-10"/>',
    transfer: '<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
    kinds: '<path d="M8 4h10l3 3v10l-5 4-12-12z"/><circle cx="16" cy="8" r="1"/>',
    stock: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/>',
    consign: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
    groups: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    templates: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
    records: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
    recycle: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/>',
    autoreply: '<path d="M20 16H8l-4 4V6a2 2 0 0 1 2-2h14zM8 8h8m-8 4h5"/>',
    buylimit: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
    blacklist: '<circle cx="12" cy="12" r="8"/><path d="m6 18 12-12"/>',
    worryfree: '<path d="m12 3 7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4"/>',
    forms: '<path d="M4 4v16h16M8 16v-4m5 4V8m5 8v-6"/>',
    automation: '<path d="M4 11a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 13a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/>',
    settings: '<path d="M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-7h4"/>',
    accounts: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
    logs: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    portability: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>'
  };

  function icon(name, size = 18) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function renderTopHeader() {
    const scope = state.meta.platformScope || 'ALL';
    const pendingOrders = state.sales.orders.filter(o => o.status === 'pending_ship' && matchPlatformScope(o.platform)).length;
    const pendingRefunds = state.sales.refunds.filter(r => r.status === 'pending' && matchPlatformScope(r.platform)).length;
    return `
      <header class="top-header">
        <div class="header-start">
          <button type="button" class="icon-button nav-toggle" id="btn-toggle-workspace-nav" aria-label="${navigationOpen ? '关闭导航' : '打开导航'}" aria-expanded="${navigationOpen}" aria-controls="workspace-navigation">${icon('menu', 20)}</button>
          <button type="button" class="brand-lockup" data-nav="sales:overview:dashboard">
            ${renderBrandLogo(38)}<span>闲宝自动管家</span>
          </button>
        </div>
        <div class="platform-switcher" role="group" aria-label="平台范围">
          ${[['ALL', '全部平台'], ['xianyu', '闲鱼'], ['taobao', '淘宝']].map(([key, label]) =>
            `<button type="button" class="platform-tab" data-plat-scope="${key}" aria-pressed="${scope === key}">${label}</button>`).join('')}
        </div>
        <div class="header-actions">
          <button type="button" class="icon-button" data-nav="sales:orders:wait-send" aria-label="待发订单 ${pendingOrders}" title="待发订单">${icon('orders')} ${pendingOrders ? `<span class="action-count">${pendingOrders}</span>` : ''}</button>
          <button type="button" class="icon-button" data-nav="sales:refunds:all" aria-label="待处理售后 ${pendingRefunds}" title="待处理售后">${icon('refunds')} ${pendingRefunds ? `<span class="action-count">${pendingRefunds}</span>` : ''}</button>
          <button type="button" class="btn header-sync" id="top-btn-sync-all" title="同步店铺" aria-label="同步店铺">${icon('automation')}<span>同步店铺</span></button>
        </div>
      </header>
    `;
  }

  function renderDeliverySetupAlerts() {
    const shops = state.sales.shops.filter(s => s.autoDeliver && matchPlatformScope(s.platform));
    const expired = shops.filter(s => ['expired', 'mismatch'].includes(s.authStatus));
    const service = Engine.getConfirmationServiceStatus(state);
    const needsConfirmation = shops.some(s => state.kami.consignRules.some(r => r.enabled && r.paidEnabled !== false &&
      r.requireBuyerConfirmation && r.statementEnabled !== false && (r.platform || 'xianyu') === (s.platform || 'xianyu') &&
      (!r.productId || state.sales.products.some(p => p.id === r.productId && p.shopId === s.id))));
    if (!expired.length && (!needsConfirmation || service.ok)) return '';
    return `<aside class="panel" role="alert" aria-label="自动发货需要处理">
      <div class="panel-header"><div class="panel-title">自动发货需要处理</div></div>
      ${expired.map(s => `<div class="filter-group"><span class="field-note">${esc(Engine.getShopDisplayName(s))}：${s.authStatus === 'expired' ? '登录已过期' : '授权账号不匹配'}，新订单、声明及发货暂时无法处理。</span><button class="btn btn-sm" data-action="reauth-shop" data-id="${esc(s.id)}">更新授权</button></div>`).join('')}
      ${needsConfirmation && !service.ok ? `<div class="filter-group"><span class="field-note">${esc(service.reason)}。需要买家确认的商品将继续等待，不会提前发货。</span><button class="btn btn-sm" data-nav="common:settings:general">配置确认服务</button></div>` : ''}
    </aside>`;
  }

  function renderWorkspaceNav(section, view) {
    return `
      <nav class="workspace-nav" id="workspace-navigation" aria-label="工作区">
        ${WORKSPACE_GROUPS.map(group => `
          <section class="nav-group">
            <h2>${esc(group.title)}</h2>
            ${group.items.map(item => {
              const active = section === item.section && view === item.view;
              return `<button type="button" class="workspace-link" data-nav="${item.section}:${item.view}:${item.defaultSub}" ${active ? 'aria-current="page"' : ''}>
                ${icon(item.view)}<span>${esc(item.label)}</span>${active ? '<span class="nav-current-dot"></span>' : ''}
              </button>`;
            }).join('')}
          </section>`).join('')}
        <div class="nav-footer"><span>版本</span><span>v${esc(state.meta.version)}</span></div>
      </nav>
    `;
  }

  function renderPageNav(config, sub) {
    const itemButton = item => `<button type="button" class="view-tab" data-sub-nav="${esc(item.id)}" ${item.id === sub ? 'aria-current="page"' : ''}>
      <span>${esc(item.label)}</span>${item.badge == null ? '' : `<span class="view-count">${item.badge}</span>`}
    </button>`;
    return `
      <nav class="page-nav" aria-label="当前页面功能">
        ${config.items?.length ? `<div class="view-tabs">${config.items.map(itemButton).join('')}</div>` : ''}
        ${(config.groups || []).map(group => `<div class="view-tab-group"><span class="view-group-label">${esc(group.title)}</span><div class="view-tabs">${group.children.map(itemButton).join('')}</div></div>`).join('')}
      </nav>
    `;
  }

  // ==================== 销售管理 1：统计总览 (overview) ====================

  // ==================== 辅助函数：发货设置草稿同步与实时消息预览 ====================
  function getConsignDraft(defaultPlatform) {
    if (consignDraft) return consignDraft;
    const existing = state.kami.consignRules.find(r => r.id === editingConsignId) ||
      (preselectedProductIdForConsign ? state.kami.consignRules.find(r => r.productId === preselectedProductIdForConsign) : null) || {};
    const prodId = existing.productId ?? (preselectedProductIdForConsign ||
      state.sales.products.find(p => (p.platform || 'xianyu') === (defaultPlatform || 'xianyu'))?.id || '');
    const deliveryTemplates = state.kami.templates.filter(t => t.enabled !== false && Engine.isDeliveryTemplate(t));
    const defaultTpl = deliveryTemplates.find(t => t.isDefault) || deliveryTemplates[0] || {};
    const defaultKindId = (state.kami.kinds[0] && state.kami.kinds[0].id) || '';
    const plat = state.sales.products.find(p => p.id === prodId)?.platform || existing.platform || defaultPlatform || 'xianyu';
    consignDraft = {
      id: existing.id || editingConsignId || '',
      platform: plat,
      productId: prodId,
      name: existing.name || '标准三段式自动发货',
      deliveryMode: existing.deliveryMode || 'virtual_and_im',
      paidEnabled: existing.paidEnabled !== false,
      contentMode: existing.contentMode || existing.targetType || 'kind',
      targetId: existing.targetId || defaultKindId,
      fixedText: existing.fixedText || '',
      apiUrl: existing.apiUrl || '',
      quantityMode: existing.quantityMode || 'match_buy',
      sendMultiple: existing.sendMultiple != null ? existing.sendMultiple : 1,
      sendLimitMin: existing.sendLimitMin != null ? existing.sendLimitMin : 1,
      sendLimitMax: existing.sendLimitMax != null ? existing.sendLimitMax : 10,
      againSend: Boolean(existing.againSend),
      isCheckPrice: Boolean(existing.isCheckPrice),
      isFailedRefund: Boolean(existing.isFailedRefund),
      exUrlStatus: Boolean(existing.exUrlStatus),
      exUrlPrefix: existing.exUrlPrefix || 'https://',
      templateId: existing.templateId || defaultTpl.id || 'tpl-default-msg',
      postscript: existing.postscript || '',
      receiveGiftEnabled: Boolean(existing.receiveGiftEnabled),
      receiveGiftType: existing.receiveGiftType || 'kind',
      receiveGiftTargetId: existing.receiveGiftTargetId || defaultKindId,
      receiveGiftText: existing.receiveGiftText || '',
      receiveGiftTemplateId: existing.receiveGiftTemplateId || existing.templateId || defaultTpl.id || 'tpl-default-msg',
      receiveGiftPostscript: existing.receiveGiftPostscript || '感谢确认收货！这是您的收货专属赠礼',
      rateGiftEnabled: Boolean(existing.rateGiftEnabled),
      rateGiftType: existing.rateGiftType || 'kind',
      rateGiftTargetId: existing.rateGiftTargetId || defaultKindId,
      rateGiftText: existing.rateGiftText || '',
      rateGiftTemplateId: existing.rateGiftTemplateId || existing.templateId || defaultTpl.id || 'tpl-default-msg',
      rateGiftPostscript: existing.rateGiftPostscript || '感谢五星好评！这是您的好评专属福利',
      statementEnabled: existing.statementEnabled !== false,
      requireBuyerConfirmation: Boolean(existing.requireBuyerConfirmation),
      statementId: existing.statementId || '',
      statement: existing.statement || '',
      autoRestock: existing.autoRestock !== false,
      autoCancelOrder: Boolean(existing.autoCancelOrder)
    };
    return consignDraft;
  }

  function syncConsignDraftFromDom() {
    if (!document.getElementById('m-cs-name') && !document.getElementById('m-cs-templateId')) return;
    const d = getConsignDraft();
    const val = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    };
    const chk = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? Boolean(el.checked) : fallback;
    };
    d.productId = val('m-cs-productId', d.productId);
    d.name = val('m-cs-name', d.name);
    d.deliveryMode = val('m-cs-deliveryMode', d.deliveryMode);
    d.paidEnabled = chk('m-cs-paidEnabled', d.paidEnabled);
    d.contentMode = val('m-cs-contentMode', d.contentMode);
    d.targetId = val('m-cs-targetId', d.targetId);
    d.fixedText = val('m-cs-fixedText', d.fixedText);
    d.apiUrl = val('m-cs-apiUrl', d.apiUrl);
    d.quantityMode = val('m-cs-quantityMode', d.quantityMode);
    d.sendMultiple = Math.max(1, Number(val('m-cs-sendMultiple', d.sendMultiple)) || 1);
    d.sendLimitMin = Math.max(1, Number(val('m-cs-sendLimitMin', d.sendLimitMin)) || 1);
    d.sendLimitMax = Math.max(1, Number(val('m-cs-sendLimitMax', d.sendLimitMax)) || 10);
    d.againSend = chk('m-cs-againSend', d.againSend);
    d.isCheckPrice = chk('m-cs-isCheckPrice', d.isCheckPrice);
    d.isFailedRefund = chk('m-cs-isFailedRefund', d.isFailedRefund);
    d.exUrlStatus = chk('m-cs-exUrlStatus', d.exUrlStatus);
    d.exUrlPrefix = val('m-cs-exUrlPrefix', d.exUrlPrefix);
    d.templateId = val('m-cs-templateId', d.templateId);
    d.postscript = val('m-cs-postscript', d.postscript);
    d.receiveGiftEnabled = chk('m-cs-receiveGiftEnabled', d.receiveGiftEnabled);
    d.receiveGiftType = val('m-cs-receiveGiftType', d.receiveGiftType);
    d.receiveGiftTargetId = val('m-cs-receiveGiftTargetId', d.receiveGiftTargetId);
    d.receiveGiftText = val('m-cs-receiveGiftText', d.receiveGiftText);
    d.receiveGiftTemplateId = val('m-cs-receiveGiftTemplateId', d.receiveGiftTemplateId);
    d.receiveGiftPostscript = val('m-cs-receiveGiftPostscript', d.receiveGiftPostscript);
    d.rateGiftEnabled = chk('m-cs-rateGiftEnabled', d.rateGiftEnabled);
    d.rateGiftType = val('m-cs-rateGiftType', d.rateGiftType);
    d.rateGiftTargetId = val('m-cs-rateGiftTargetId', d.rateGiftTargetId);
    d.rateGiftText = val('m-cs-rateGiftText', d.rateGiftText);
    d.rateGiftTemplateId = val('m-cs-rateGiftTemplateId', d.rateGiftTemplateId);
    d.rateGiftPostscript = val('m-cs-rateGiftPostscript', d.rateGiftPostscript);
    d.requireBuyerConfirmation = chk('m-cs-statementEnabled', d.requireBuyerConfirmation);
    if (d.requireBuyerConfirmation) d.statementEnabled = true;
    d.statementId = val('m-cs-statementId', d.statementId);
    d.statement = val('m-cs-statement', d.statement);
    const inlinePanel = document.getElementById('inline-add-stmt-panel');
    if (inlinePanel) {
      d.inlineStatement = {
        open: !inlinePanel.hidden,
        title: val('inline-stmt-title', ''),
        position: val('inline-stmt-position', 'bottom'),
        content: val('inline-stmt-content', ''),
        isDefault: chk('inline-stmt-default', true)
      };
    }
    d.autoRestock = chk('m-cs-autoRestock', d.autoRestock);
    d.autoCancelOrder = chk('m-cs-autoCancelOrder', d.autoCancelOrder);
  }

  function renderConsignLivePreview(d) {
    const eligible = state.kami.templates.filter(t => t.enabled !== false && Engine.isDeliveryTemplate(t));
    const fallback = eligible.find(t => t.isDefault) || eligible[0];
    const tpl = d.templateId === 'RANDOM'
      ? (eligible.find(t => t.joinRandom) || fallback)
      : (eligible.find(t => t.id === d.templateId) || fallback);
    const prod = state.sales.products.find(p => p.id === d.productId);
    const sampleOrder = {
      orderNo: 'XY202611098888',
      buyerNick: '买家示例',
      amount: prod ? prod.price : 19.9,
      quantity: 1
    };
    const sampleCard = d.contentMode === 'text' && d.fixedText
      ? { cardNo: d.fixedText, cardPwd: '' }
      : { cardNo: 'VIP-CARD-889900', cardPwd: 'PASS-667788' };
    const mainMsg = Engine.renderTemplate(
      tpl ? tpl.content : '订单 {order_no}｜卡号：{card_no}｜卡密：{card_pwd}',
      sampleOrder,
      prod || { title: '自动发货虚拟商品', specName: '默认规格' },
      sampleCard,
      d.postscript || ''
    );
    const stmtList = state.kami.statementList || [];
    const selectedStmtObj = d.statementId ? stmtList.find(s => s.id === d.statementId) : null;
    const platStmt = (state.kami.statements && state.kami.statements[d.platform || 'xianyu']) || { content: '' };
    const rawStmt = d.statement || (selectedStmtObj && selectedStmtObj.content) || platStmt.content || '';
    const renderedStmt = Engine.renderTemplate(rawStmt, {
      order_no: sampleOrder.orderNo, confirm_url: '［买家确认链接］'
    });

    return `
      <div class="panel" style="background:var(--subtle);border:1px dashed var(--line);margin-top:12px">
        <div class="panel-header" style="margin-bottom:8px;padding-bottom:6px">
          <div class="panel-title" style="font-size:13px">💬 实时发货消息预览（所见即所得）</div>
          <span class="badge blue">模板：${esc(d.templateId === 'RANDOM' ? '随机模板池' : (tpl ? tpl.name : '默认模板'))}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:12.5px">
          ${d.againSend ? `
            <div style="background:#fff9db;border:1px solid #ffe066;padding:8px 12px;border-radius:6px">
              <strong>[气泡1 · 卡密单发（方便买家复制）]：</strong>
              <span class="mono">${esc(sampleCard.cardNo)} ${esc(sampleCard.cardPwd)}</span>
            </div>
          ` : ''}
          <div style="background:#ffffff;border:1px solid var(--line);padding:8px 12px;border-radius:6px;white-space:pre-wrap">
            <strong>[气泡${d.againSend ? '2' : '1'} · 阶段一付款后发货消息]：</strong>
${esc(mainMsg)}
          </div>
          ${d.requireBuyerConfirmation && renderedStmt ? `
            <div style="background:var(--mint);border:1px solid var(--line);padding:8px 12px;border-radius:6px;color:#475569;white-space:pre-wrap">
              <strong>[付款后先发声明（${esc(selectedStmtObj ? selectedStmtObj.title : '全局/单品防骗免责声明')}）]：</strong>
${esc(renderedStmt)}
            </div>
          ` : '<div style="color:#94a3b8;font-size:12px">当前未启用发货声明或声明内容为空</div>'}
        </div>
      </div>
    `;
  }

  function renderInlineStatementEditor(draft = {}) {
    return `
      <div class="panel inline-statement-editor" id="inline-add-stmt-panel" ${draft.open ? '' : 'hidden'}>
        <div class="panel-header">
          <div class="panel-title">🛡️ 在发货设置中直接添加发货声明（保存后自动选中并启用）</div>
          <button type="button" class="btn btn-sm" id="btn-close-inline-stmt">收起</button>
        </div>
        <div class="form-grid-2">
          <div class="form-row">
            <label for="inline-stmt-title">发货声明标题</label>
            <input class="field-input" id="inline-stmt-title" placeholder="例如：虚拟卡密防骗与免责声明" value="${esc(draft.title ?? '虚拟商品防骗与售后免责声明')}" />
          </div>
          <div class="form-row">
            <label>发送位置与默认设置</label>
            <div style="display:flex;gap:10px;align-items:center">
              <select class="field-select" id="inline-stmt-position" style="flex:1">
                <option value="bottom">在发货消息之后发送（底部追加）</option>
                <option value="top" ${draft.position === 'top' ? 'selected' : ''}>在发货消息之前发送（顶部前置）</option>
              </select>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap">
                <input type="checkbox" id="inline-stmt-default" ${draft.isDefault !== false ? 'checked' : ''} />
                <span>设为默认声明</span>
              </label>
            </div>
          </div>
        </div>
        <div class="form-row">
          <label style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px">
            <span>发货声明内容（支持插入订单编号与发货确认链接）</span>
            <span style="display:inline-flex;gap:4px">
              <button type="button" class="btn btn-sm" data-insert-target="inline-stmt-content" data-insert-var="{$订单编号}">+ {$订单编号}</button>
              <button type="button" class="btn btn-sm" data-insert-target="inline-stmt-content" data-insert-var="{$发货确认链接}">+ {$发货确认链接}</button>
            </span>
          </label>
          <textarea class="field-area" id="inline-stmt-content">${esc(draft.content ?? DEFAULT_STMT_TEXT)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-primary" id="btn-inline-save-stmt">保存发货声明并立即选用</button>
        </div>
      </div>
    `;
  }

  function refreshConsignPreview() {
    const preview = document.getElementById('consign-live-preview');
    if (preview) preview.innerHTML = renderConsignLivePreview(getConsignDraft());
  }

  function focusStatementControl(id, reveal = false) {
    const control = document.getElementById(id);
    if (!control) return;
    if (reveal) control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    control.focus({ preventScroll: true });
  }

  function fillDefaultStatement(id) {
    const field = document.getElementById(id);
    if (!field) return;
    field.value = DEFAULT_STMT_TEXT;
    field.setSelectionRange(field.value.length, field.value.length);
    focusStatementControl(id);
  }

  function renderConsignEditorCore(platKey, isModal) {
    const d = getConsignDraft(platKey);
    const templates = state.kami.templates.filter(t => t.enabled !== false && Engine.isDeliveryTemplate(t));
    const stmtList = (state.kami.statementList || []).filter(st => st.enabled !== false && (st.platform === d.platform || st.platform === 'all'));
    const unavailable = id => id && id !== 'RANDOM' && !templates.some(t => t.id === id)
      ? `<option value="${esc(id)}" selected>原模板不可用，将使用默认内容</option>` : '';
    const platName = d.platform === 'taobao' ? '淘宝' : '闲鱼';

    return `
      <div class="consign-editor-wrap">
        <div class="form-grid-2">
          <div class="form-row">
            <label>关联在售商品（留空则作为${platName}店铺通用默认发货规则）</label>
            <select class="field-select" id="m-cs-productId">
              <option value="">-- 作为${platName}全店通用默认发货规则 --</option>
              ${state.sales.products.map(p => `<option value="${p.id}" ${p.id === d.productId ? 'selected' : ''}>[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)} (¥${p.price})</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <label>规则名称与发货方式</label>
            <div style="display:flex;gap:8px">
              <input class="field-input" id="m-cs-name" value="${esc(d.name)}" placeholder="输入发货规则名称" style="flex:1" />
              <select class="field-select" id="m-cs-deliveryMode" style="width:240px">
                <option value="virtual_and_im" ${d.deliveryMode === 'virtual_and_im' ? 'selected' : ''}>自动无需物流发货 + 聊天窗口发卡</option>
                <option value="manual_and_im" ${d.deliveryMode === 'manual_and_im' ? 'selected' : ''}>手动确认无需物流 + 聊天窗口发卡</option>
                <option value="im_only" ${d.deliveryMode === 'im_only' ? 'selected' : ''}>仅聊天窗口发卡（不改订单状态）</option>
                <option value="status_only" ${d.deliveryMode === 'status_only' ? 'selected' : ''}>仅修改发货状态（不发卡密）</option>
              </select>
            </div>
          </div>
        </div>

        <!-- 快捷新建内容模板 / 新建发货声明 / 新建卡种 工具栏 -->
        <div class="toolbar" style="margin:10px 0;padding:10px 14px;background:#f2f8f3;border:1px solid var(--line)">
          <div class="filter-group">
            <strong style="color:var(--accent)">⚡ 发货设置快捷操作栏：</strong>
            <span style="font-size:12px;color:var(--muted)">无需离开当前页面，可直接添加内容模板、发货声明或卡种并立即选中</span>
          </div>
          <div class="filter-group">
            <button type="button" class="btn btn-sm ${showInlineAddTpl ? 'btn-primary' : ''}" id="btn-inline-toggle-add-tpl">+ 添加内容模板</button>
            <button type="button" class="btn btn-sm ${d.inlineStatement?.open ? 'btn-primary' : ''}" id="btn-inline-toggle-add-stmt" aria-controls="inline-add-stmt-panel" aria-expanded="${Boolean(d.inlineStatement?.open)}">+ 添加发货声明</button>
            ${d.contentMode === 'kind' ? `<button type="button" class="btn btn-sm ${showInlineAddKind ? 'btn-primary' : ''}" id="btn-inline-toggle-add-kind">+ 快速新建卡种</button>` : ''}
          </div>
        </div>

        <!-- 页内内联面板 1：快速添加内容模板 -->
        ${showInlineAddTpl ? `
          <div class="panel" id="inline-add-tpl-panel" style="border:1.5px solid #91bca2;background:#f6faf6;margin-bottom:12px">
            <div class="panel-header">
              <div class="panel-title">✨ 在发货设置中直接新建内容模板（保存后自动选中）</div>
              <button type="button" class="btn btn-sm" id="btn-close-inline-tpl">收起</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>新模板名称</label>
                <input class="field-input" id="inline-tpl-name" placeholder="例如：VIP卡密尊享发货模板" value="自定义自动发货模板" />
              </div>
              <div class="form-row">
                <label>模板类型与随机池设置</label>
                <div style="display:flex;gap:10px;align-items:center">
                  <select class="field-select" id="inline-tpl-type" style="flex:1">
                    <option value="message">发货消息模板</option>
                  </select>
                  <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap">
                    <input type="checkbox" id="inline-tpl-random" checked />
                    <span>加入随机模板池</span>
                  </label>
                </div>
              </div>
            </div>
            <div class="form-row">
              <label style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px">
                <span>模板内容（点击右侧按钮一键插入动态变量）</span>
                <span style="display:inline-flex;gap:4px;flex-wrap:wrap">
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$订单编号}">+订单编号</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$商品标题}">+商品标题</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$实付金额}">+实付金额</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$购买数量}">+购买数量</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$卡密信息}">+卡密信息</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$发货附言}">+发货附言</button>
                  <button type="button" class="btn btn-sm" data-insert-target="inline-tpl-content" data-insert-var="{$分段符}">+分段符</button>
                </span>
              </label>
              <textarea class="field-area" id="inline-tpl-content">订单号：{$订单编号}\n商品：{$商品标题}\n您的卡密信息：{$卡密信息}\n{$发货附言}</textarea>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
              <button type="button" class="btn btn-primary" id="btn-inline-save-tpl">保存模板并立即在发货设置中选用</button>
            </div>
          </div>
        ` : ''}

        <!-- 页内内联面板 3：快速新建卡种 -->
        ${showInlineAddKind && d.contentMode === 'kind' ? `
          <div class="panel" id="inline-add-kind-panel" style="border:1.5px solid #206547;background:#f4fbf7;margin-bottom:12px">
            <div class="panel-header">
              <div class="panel-title">📦 在发货设置中快速新建卡种并导入初始卡密</div>
              <button type="button" class="btn btn-sm" id="btn-close-inline-kind">收起</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>新卡种名称</label>
                <input class="field-input" id="inline-kind-name" placeholder="如：会员月卡自动发卡" value="新建自动发卡卡种" />
              </div>
              <div class="form-row">
                <label>卡种类型</label>
                <select class="field-select" id="inline-kind-type">
                  <option value="fixed">固定卡密（一卡一发）</option>
                  <option value="cycle">循环卡密（同一卡密重复发）</option>
                  <option value="text">图文直发（免导卡）</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>初始卡密列表（选填，每行一张「卡号 密码」）</label>
              <textarea class="field-area" id="inline-kind-cards" placeholder="CARD8801 PASS1101&#10;CARD8802 PASS1102"></textarea>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
              <button type="button" class="btn btn-primary" id="btn-inline-save-kind">保存卡种并立即选中</button>
            </div>
          </div>
        ` : ''}

        <div class="stage-grid delivery-stages">
          <!-- 阶段一：付款后发货 -->
          <div class="stage-card ${d.paidEnabled ? 'active-stage' : ''}">
            <div class="stage-card-head">
              <span>阶段一：付款后发货</span>
              <input type="checkbox" id="m-cs-paidEnabled" ${d.paidEnabled ? 'checked' : ''} />
            </div>
            <div class="form-row">
              <label>内容方式</label>
              <select class="field-select" id="m-cs-contentMode">
                <option value="kind" ${d.contentMode === 'kind' ? 'selected' : ''}>卡种发卡（单卡种）</option>
                <option value="group" ${d.contentMode === 'group' ? 'selected' : ''}>组合卡种发卡（多卡种打包）</option>
                <option value="text" ${d.contentMode === 'text' ? 'selected' : ''}>固定文本 / 网盘口令</option>
                <option value="api" ${d.contentMode === 'api' ? 'selected' : ''}>自定义 API 接口取卡</option>
                <option value="none" ${d.contentMode === 'none' ? 'selected' : ''}>无卡密（仅发通知或改状态）</option>
              </select>
            </div>
            ${['kind', 'group'].includes(d.contentMode) ? `<div class="form-row">
              <label style="display:flex;justify-content:space-between;align-items:center">
                <span>${d.contentMode === 'group' ? '选择组合' : '选择卡种'}</span>
                ${d.contentMode === 'kind' ? '<button type="button" class="link-btn" id="btn-stage1-add-kind">+ 新建卡种</button>' : ''}
              </label>
              <select class="field-select" id="m-cs-targetId">
                <option value="">-- 请选择卡种或组合 --</option>
                ${(d.contentMode === 'kind' ? state.kami.kinds : []).map(k => `<option value="${k.id}" ${d.targetId === k.id ? 'selected' : ''}>[卡种] ${esc(k.name)}</option>`).join('')}
                ${(d.contentMode === 'group' ? state.kami.groups : []).map(g => `<option value="${g.id}" ${d.targetId === g.id ? 'selected' : ''}>[组合] ${esc(g.name)}</option>`).join('')}
              </select>
            </div>` : ''}
            ${d.contentMode === 'text' ? `<div class="form-row">
              <label>固定文本或网盘口令（当内容方式选固定文本时生效）</label>
              <textarea class="field-area" id="m-cs-fixedText" placeholder="输入网盘链接、提取码或固定发货文案…">${esc(d.fixedText)}</textarea>
            </div>` : ''}
            <input type="hidden" id="m-cs-apiUrl" value="${esc(d.apiUrl)}" />
            <label class="inline-check"><input type="checkbox" id="m-cs-statementEnabled" ${d.requireBuyerConfirmation ? 'checked' : ''} /> 先发声明，买家确认后发货</label>
            ${d.requireBuyerConfirmation && !Engine.getConfirmationServiceStatus(state).ok ? `<div class="field-note" role="alert">${esc(Engine.getConfirmationServiceStatus(state).reason)}。规则可以保存，连接确认服务后才可发送声明；买家确认前不会发货。</div>` : ''}
            <div class="form-grid-2">
              <div class="form-row">
                <label>发卡数量策略</label>
                <select class="field-select" id="m-cs-quantityMode">
                  <option value="match_buy" ${d.quantityMode !== 'fixed_one' ? 'selected' : ''}>按买家购买数量发卡</option>
                  <option value="fixed_one" ${d.quantityMode === 'fixed_one' ? 'selected' : ''}>固定发放 1 份</option>
                </select>
              </div>
              <div class="form-row">
                <label>单件发卡倍数</label>
                <input class="field-input" id="m-cs-sendMultiple" type="number" min="1" value="${d.sendMultiple || 1}" />
              </div>
            </div>
            <div class="form-row">
              <label style="display:flex;justify-content:space-between;align-items:center">
                <span>选择内容模板</span>
                <button type="button" class="link-btn" id="btn-stage1-add-tpl">+ 添加模板</button>
              </label>
              <select class="field-select" id="m-cs-templateId">
                ${unavailable(d.templateId)}
                <option value="RANDOM" ${d.templateId === 'RANDOM' ? 'selected' : ''}>🎲 随机使用内容模板（从随机池抽取）</option>
                ${templates.map(t => `<option value="${t.id}" ${d.templateId === t.id ? 'selected' : ''}>${t.isDefault ? '[默认] ' : ''}${t.joinRandom ? '[随机池] ' : ''}${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>发货附言（替换模板中的 {$发货附言} 或追加在消息末尾）</label>
              <input class="field-input" id="m-cs-postscript" placeholder="追加在卡密后的附言..." value="${esc(d.postscript)}" />
            </div>
          </div>

          <!-- 阶段二：收货后赠送 -->
          <div class="stage-card ${d.receiveGiftEnabled ? 'active-stage' : ''}">
            <div class="stage-card-head">
              <span>阶段二：收货后赠送</span>
              <input type="checkbox" id="m-cs-receiveGiftEnabled" ${d.receiveGiftEnabled ? 'checked' : ''} />
            </div>
            <div class="form-row">
              <label>赠送内容方式</label>
              <select class="field-select" id="m-cs-receiveGiftType">
                <option value="kind" ${d.receiveGiftType === 'kind' ? 'selected' : ''}>赠送卡种</option>
                <option value="group" ${d.receiveGiftType === 'group' ? 'selected' : ''}>赠送组合卡种</option>
                <option value="text" ${d.receiveGiftType === 'text' ? 'selected' : ''}>固定赠礼文本</option>
                <option value="api" ${d.receiveGiftType === 'api' ? 'selected' : ''}>自定义API接口</option>
              </select>
            </div>
            <div class="form-row">
              <label>选择收货赠品卡种 / 组合</label>
              <select class="field-select" id="m-cs-receiveGiftTargetId">
                <option value="">-- 请选择赠品卡种或组合 --</option>
                ${state.kami.kinds.map(k => `<option value="${k.id}" ${d.receiveGiftTargetId === k.id ? 'selected' : ''}>[卡种] ${esc(k.name)}</option>`).join('')}
                ${state.kami.groups.map(g => `<option value="${g.id}" ${d.receiveGiftTargetId === g.id ? 'selected' : ''}>[组合] ${esc(g.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>固定赠礼文本（选填）</label>
              <input class="field-input" id="m-cs-receiveGiftText" value="${esc(d.receiveGiftText)}" placeholder="如网盘赠品链接..." />
            </div>
            <div class="form-row">
              <label style="display:flex;justify-content:space-between;align-items:center">
                <span>收货赠送内容模板</span>
                <button type="button" class="link-btn" id="btn-stage2-add-tpl">+ 添加模板</button>
              </label>
              <select class="field-select" id="m-cs-receiveGiftTemplateId">
                ${unavailable(d.receiveGiftTemplateId)}
                <option value="RANDOM" ${d.receiveGiftTemplateId === 'RANDOM' ? 'selected' : ''}>🎲 随机使用内容模板</option>
                ${templates.map(t => `<option value="${t.id}" ${d.receiveGiftTemplateId === t.id ? 'selected' : ''}>${t.isDefault ? '[默认] ' : ''}${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>收货赠礼附言</label>
              <input class="field-input" id="m-cs-receiveGiftPostscript" value="${esc(d.receiveGiftPostscript)}" />
            </div>
          </div>

          <!-- 阶段三：好评后赠送 -->
          <div class="stage-card ${d.rateGiftEnabled ? 'active-stage' : ''}">
            <div class="stage-card-head">
              <span>阶段三：好评后赠送</span>
              <input type="checkbox" id="m-cs-rateGiftEnabled" ${d.rateGiftEnabled ? 'checked' : ''} />
            </div>
            <div class="form-row">
              <label>赠送内容方式</label>
              <select class="field-select" id="m-cs-rateGiftType">
                <option value="kind" ${d.rateGiftType === 'kind' ? 'selected' : ''}>赠送卡种</option>
                <option value="group" ${d.rateGiftType === 'group' ? 'selected' : ''}>赠送组合卡种</option>
                <option value="text" ${d.rateGiftType === 'text' ? 'selected' : ''}>固定福利文本</option>
                <option value="api" ${d.rateGiftType === 'api' ? 'selected' : ''}>自定义API接口</option>
              </select>
            </div>
            <div class="form-row">
              <label>选择好评赠品卡种 / 组合</label>
              <select class="field-select" id="m-cs-rateGiftTargetId">
                <option value="">-- 请选择好评赠品卡种或组合 --</option>
                ${state.kami.kinds.map(k => `<option value="${k.id}" ${d.rateGiftTargetId === k.id ? 'selected' : ''}>[卡种] ${esc(k.name)}</option>`).join('')}
                ${state.kami.groups.map(g => `<option value="${g.id}" ${d.rateGiftTargetId === g.id ? 'selected' : ''}>[组合] ${esc(g.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>固定福利文本（选填）</label>
              <input class="field-input" id="m-cs-rateGiftText" value="${esc(d.rateGiftText)}" placeholder="如VIP加赠福利码..." />
            </div>
            <div class="form-row">
              <label style="display:flex;justify-content:space-between;align-items:center">
                <span>好评赠送内容模板</span>
                <button type="button" class="link-btn" id="btn-stage3-add-tpl">+ 添加模板</button>
              </label>
              <select class="field-select" id="m-cs-rateGiftTemplateId">
                ${unavailable(d.rateGiftTemplateId)}
                <option value="RANDOM" ${d.rateGiftTemplateId === 'RANDOM' ? 'selected' : ''}>🎲 随机使用内容模板</option>
                ${templates.map(t => `<option value="${t.id}" ${d.rateGiftTemplateId === t.id ? 'selected' : ''}>${t.isDefault ? '[默认] ' : ''}${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>好评赠礼附言</label>
              <input class="field-input" id="m-cs-rateGiftPostscript" value="${esc(d.rateGiftPostscript)}" />
            </div>
          </div>
        </div>

        <!-- 发货声明选择、添加与自定义模块 -->
        <div class="panel" style="margin-top:12px;background:var(--subtle)">
          <div class="panel-header" style="margin-bottom:10px;padding-bottom:8px">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <strong>发货声明内容</strong>
              <select class="field-select" id="m-cs-statementId" style="width:260px">
                <option value="" ${!d.statementId ? 'selected' : ''}>使用${platName}全局默认发货声明</option>
                ${stmtList.map(st => `<option value="${st.id}" ${d.statementId === st.id ? 'selected' : ''}>${st.isDefault ? '[默认] ' : ''}${esc(st.title)} (${st.position === 'top' ? '前置' : '后置'})</option>`).join('')}
              </select>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-primary" id="btn-stmt-bar-add" aria-controls="inline-add-stmt-panel" aria-expanded="${Boolean(d.inlineStatement?.open)}">+ 添加发货声明</button>
              <button type="button" class="btn btn-sm" id="btn-fill-default-stmt">填入默认声明文案</button>
              <button type="button" class="btn btn-sm" data-insert-target="m-cs-statement" data-insert-var="{$订单编号}">+ {$订单编号}</button>
              <button type="button" class="btn btn-sm" data-insert-target="m-cs-statement" data-insert-var="{$发货确认链接}">+ {$发货确认链接}</button>
            </div>
          </div>
          <div class="form-row" style="margin-bottom:0">
            <label>单品专属/自定义发货声明内容（可直接编辑，留空则自动使用上方所选声明模板或平台全局声明）</label>
            <textarea class="field-area" id="m-cs-statement" style="min-height:68px" placeholder="例如：【防骗与售后声明】订单 {$订单编号} 为自动发货虚拟商品，确认收货链接：{$发货确认链接}">${esc(d.statement)}</textarea>
          </div>
        </div>

        ${renderInlineStatementEditor(d.inlineStatement)}

        <!-- 高级防刷与风控设置 -->
        <div class="panel" style="margin-top:12px;background:var(--subtle)">
          <div class="panel-header" style="margin-bottom:8px;padding-bottom:6px">
            <div class="panel-title" style="font-size:13px">🛡️ 高级发货规则与风控保护</div>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>单笔订单允许自动发货数量区间（超出范围转人工审核）</label>
              <div style="display:flex;align-items:center;gap:8px">
                <span>最少</span>
                <input class="field-input" id="m-cs-sendLimitMin" type="number" min="1" value="${d.sendLimitMin || 1}" style="width:80px" />
                <span>件 ～ 最多</span>
                <input class="field-input" id="m-cs-sendLimitMax" type="number" min="1" value="${d.sendLimitMax || 10}" style="width:80px" />
                <span>件</span>
              </div>
            </div>
            <div class="form-row">
              <label>自助提卡 / 点餐兑换链接设置</label>
              <div style="display:flex;align-items:center;gap:8px">
                <label style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap">
                  <input type="checkbox" id="m-cs-exUrlStatus" ${d.exUrlStatus ? 'checked' : ''} />
                  <span>开启兑换链接</span>
                </label>
                <input class="field-input" id="m-cs-exUrlPrefix" value="${esc(d.exUrlPrefix || 'https://')}" placeholder="链接前缀 https://..." style="flex:1" />
              </div>
            </div>
          </div>
          <div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:6px;font-size:12.5px">
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="m-cs-againSend" ${d.againSend ? 'checked' : ''} />
              <span><strong>卡密单发</strong>（额外独立发送纯卡密消息，方便买家复制）</span>
            </label>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="m-cs-isCheckPrice" ${d.isCheckPrice ? 'checked' : ''} />
              <span><strong>亏损拦截</strong>（实付金额低于卡种成本价时拦截发卡）</span>
            </label>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="m-cs-isFailedRefund" ${d.isFailedRefund ? 'checked' : ''} />
              <span><strong>失败自动关单</strong>（缺货或发卡失败时自动关闭订单）</span>
            </label>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="m-cs-autoRestock" ${d.autoRestock !== false ? 'checked' : ''} />
              <span><strong>退款自动回库</strong>（退单后自动回收卡密并置为优先发卡）</span>
            </label>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="m-cs-autoCancelOrder" ${d.autoCancelOrder ? 'checked' : ''} />
              <span><strong>售后自动撤单</strong>（申请售后时自动阻断后续阶段赠卡）</span>
            </label>
          </div>
        </div>

        <div id="consign-live-preview">${renderConsignLivePreview(d)}</div>

        <div class="modal-foot" style="margin-top:14px">
          ${isModal ? '<button type="button" class="btn" id="modal-close-2">取消</button>' : '<button type="button" class="btn" id="btn-cancel-page-consign">返回发货设置列表</button>'}
          <button type="button" class="btn btn-primary" id="modal-submit-consign">保存三段式发货设置</button>
        </div>
      </div>
    `;
  }


  // ==================== 销售管理 1：统计总览 (overview: dashboard / shop-rank / realtime-flow) ====================
  function renderOverview() {
    const sub = state.meta.activeSubView || 'dashboard';
    const m = Engine.getOverviewMetrics(state, state.meta.platformScope);
    const shops = state.sales.shops.filter(s => matchPlatformScope(s.platform));
    const records = state.kami.records.filter(r => matchPlatformScope(r.platform));
    const recentRecords = records.slice(0, 12);

    const kpiHtml = `
      <div class="overview-grid">
        <section class="revenue-card" aria-label="今日成交额">
          <svg class="revenue-art" viewBox="0 0 280 180" fill="none" aria-hidden="true">
            <circle cx="182" cy="82" r="64" fill="currentColor" opacity=".12"/>
            <circle cx="182" cy="82" r="92" stroke="currentColor" opacity=".27"/>
            <circle cx="182" cy="82" r="122" stroke="currentColor" opacity=".2"/>
            <path d="M20 150h54a22 22 0 0 0 22-22V98a22 22 0 0 1 22-22h37" stroke="currentColor" stroke-width="1.5" opacity=".55"/>
            <rect x="143" y="47" width="94" height="67" rx="16" fill="#f6fbf6" stroke="currentColor" stroke-width="1.5"/>
            <path d="M143 67h94M160 90h22m-22 9h12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
            <circle cx="229" cy="47" r="11" fill="#e7ba55"/>
            <circle cx="70" cy="150" r="5" fill="currentColor"/>
          </svg>
          <div class="revenue-content">
            <span class="metric-label">今日成交额</span>
            <strong class="revenue-value">¥${m.totalRevenue.toFixed(2)}</strong>
            <span class="metric-foot">闲鱼 ${m.xianyuShops} 家 · 淘宝 ${m.taobaoShops} 家</span>
          </div>
        </section>
        ${[
          ['orders', '已发货订单', `${m.deliveredOrders} / ${m.totalOrders}`, `赠礼 ${m.giftDispatchedCount} 次 · 平均耗时 ${m.avgLatency}ms`, 'sales:orders:sended'],
          ['stock', '可用卡密', m.unsoldCards, `已售 ${m.soldCards} 张 · ${state.kami.kinds.length} 个卡种`, 'kami:stock:unsold'],
          ['products', '在售商品', state.sales.products.filter(p => p.online && matchPlatformScope(p.platform)).length, `待处理售后 ${m.pendingRefunds} 笔 · 回复规则 ${state.common.autoReplies.length} 条`, 'sales:products:on-sale']
        ].map(([symbol, label, value, note, target]) => `
          <button type="button" class="metric-card" data-nav="${target}">
            <span class="metric-top"><span class="metric-icon">${icon(symbol)}</span>${icon('chevron', 15)}</span>
            <span class="metric-label">${label}</span>
            <strong class="metric-value">${value}</strong>
            <span class="metric-foot">${note}</span>
          </button>`).join('')}
      </div>
    `;

    if (sub === 'shop-rank') {
      return `
        ${kpiHtml}
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">各授权店铺营收与自动发卡效能报表</div>
            <div class="filter-group">
              <button class="btn btn-sm" data-sub-nav="dashboard">返回总览</button>
              <button class="btn btn-sm btn-primary" id="btn-ov-sync">同步全部店铺数据</button>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr>
                  <th>排名</th>
                  <th>平台</th>
                  <th>店铺名称</th>
                  <th>在售商品数</th>
                  <th>累计订单数</th>
                  <th>已自动发卡单数</th>
                  <th>累计成交额 (GMV)</th>
                  <th>平均客单价</th>
                  <th>售后退款数</th>
                </tr>
              </thead>
              <tbody>
                ${shops.length === 0 ? `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:24px">暂无已授权店铺，请先扫码授权店铺</td></tr>` : shops.map((s, idx) => {
                  const sProds = state.sales.products.filter(p => p.shopId === s.id);
                  const sOrds = state.sales.orders.filter(o => o.shopId === s.id);
                  const sDelivered = sOrds.filter(o => o.deliveredCard);
                  const sRev = sOrds.reduce((acc, o) => acc + Number(o.amount || 0), 0) || Number(s.todayRevenue || 0);
                  const avg = sOrds.length ? (sRev / sOrds.length) : 0;
                  const sRfs = state.sales.refunds.filter(r => sOrds.some(o => o.orderNo === r.orderNo));
                  return `
                    <tr>
                      <td><span class="badge ${idx === 0 ? 'yellow' : 'gray'}">TOP ${idx + 1}</span></td>
                      <td><span class="badge ${s.platform === 'taobao' ? 'orange' : 'yellow'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                      <td><strong>${esc(Engine.getShopDisplayName(s))}</strong></td>
                      <td>${sProds.length} 件</td>
                      <td>${sOrds.length} 单</td>
                      <td><strong style="color:#206547">${sDelivered.length}</strong> 单</td>
                      <td class="price-red">¥${sRev.toFixed(2)}</td>
                      <td class="mono">¥${avg.toFixed(2)}</td>
                      <td>${sRfs.length} 笔</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (sub === 'realtime-flow') {
      const paidCnt = records.filter(r => r.stage === 'paid').length;
      const rcvCnt = records.filter(r => r.stage === 'receive_gift').length;
      const rateCnt = records.filter(r => r.stage === 'rate_gift').length;
      return `
        ${kpiHtml}
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">发货活动 · 付款 ${paidCnt} · 收货 ${rcvCnt} · 好评 ${rateCnt}</div>
            <button class="btn btn-sm btn-primary" data-nav="kami:consign:xianyu-list">配置三段式发货设置</button>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr><th>流水号</th><th>触发阶段</th><th>订单号</th><th>买家昵称</th><th>商品标题</th><th>发卡卡种</th><th>发放卡密摘要</th><th>响应耗时</th><th>时间</th></tr>
              </thead>
              <tbody>
                ${recentRecords.length === 0 ? `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:24px">实时监控就绪，等待新订单触发三段式发卡</td></tr>` : recentRecords.map(r => `
                  <tr>
                    <td class="mono">${esc(r.id)}</td>
                    <td><span class="badge ${r.stage === 'receive_gift' ? 'blue' : r.stage === 'rate_gift' ? 'orange' : 'green'}">${esc(r.trigger || '付款后发货')}</span></td>
                    <td class="mono">${esc(r.orderNo)}</td>
                    <td>${esc(r.buyerNick)}</td>
                    <td>${esc(r.productTitle)}</td>
                    <td>${esc(r.kindName)}</td>
                    <td class="mono" style="font-size:12px">${esc(r.cardSummary)}</td>
                    <td class="mono">${r.latencyMs || 1}ms</td>
                    <td style="font-size:12px;color:var(--muted)">${esc(r.createdAt)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    return `
      ${kpiHtml}
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">店铺动态</div>
          <div class="filter-group">
            <button class="btn btn-primary" id="btn-ov-qr-xianyu">+ 扫码授权闲鱼店铺</button>
            <button class="btn" id="btn-ov-qr-taobao">+ 扫码授权淘宝店铺</button>
            <button class="btn" id="btn-ov-sync">同步全部店铺</button>
          </div>
        </div>
        ${shops.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">暂未绑定闲鱼或淘宝店铺</div>
            <div class="empty-desc">点击上方「+ 扫码授权闲鱼店铺」使用手机闲鱼 APP 扫码即可自动同步店铺名称、在售商品与实时订单。</div>
            <button class="btn btn-primary" id="btn-empty-qr-xianyu">立即扫码登录闲鱼</button>
          </div>
        ` : `
          <div class="overview-shop-list">
            ${shops.map(shop => `
              <article class="overview-shop">
                ${renderShopIdentity(shop)}
                <div class="overview-shop-stats">
                  <span>${countOnlineProducts(shop.id)} 件在售</span>
                  <span>¥${Number(shop.todayRevenue || 0).toFixed(2)} · ${shop.todayOrders || 0} 单</span>
                </div>
                <div class="filter-group">
                  <span class="badge ${shop.autoDeliver ? 'green' : 'gray'}">自动发货${shop.autoDeliver ? '开启' : '暂停'}</span>
                  <span class="badge ${shop.autoPolish ? 'blue' : 'gray'}">自动擦亮${shop.autoPolish ? '开启' : '关闭'}</span>
                </div>
                <div class="overview-shop-actions">
                  <span class="muted">同步于 ${esc(shop.lastSyncAt || '—')}</span>
                  <div class="filter-group">
                    <button class="link-btn" data-action="sync-one-shop" data-id="${esc(shop.id)}">同步商品</button>
                    <button class="link-btn" data-nav="sales:products:on-sale">查看商品</button>
                    <button class="link-btn" data-nav="kami:consign:${shop.platform === 'taobao' ? 'taobao-list' : 'xianyu-list'}">发货设置</button>
                  </div>
                </div>
              </article>`).join('')}
          </div>
        `}
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">最近发货与赠礼</div>
          <button class="btn btn-sm" data-nav="kami:records:all">查看全部记录</button>
        </div>
        ${recentRecords.length === 0 ? `
          <div class="empty-box" style="padding:20px">暂无发货记录</div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr>
                  <th>触发阶段</th>
                  <th>订单号</th>
                  <th>买家昵称</th>
                  <th>商品标题</th>
                  <th>卡种 / 组合</th>
                  <th>发放卡密摘要</th>
                  <th>耗时</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                ${recentRecords.slice(0, 8).map(r => `
                  <tr>
                    <td><span class="badge ${r.stage === 'receive_gift' ? 'blue' : r.stage === 'rate_gift' ? 'orange' : 'green'}">${esc(r.trigger || '付款后发货')}</span></td>
                    <td class="mono">${esc(r.orderNo)}</td>
                    <td>${esc(r.buyerNick)}</td>
                    <td>${esc(r.productTitle)}</td>
                    <td>${esc(r.kindName)}</td>
                    <td class="mono" style="font-size:12px">${esc(r.cardSummary)}</td>
                    <td class="mono">${r.latencyMs || 1}ms</td>
                    <td style="color:var(--muted);font-size:12px">${esc(r.createdAt)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 2：店铺管理 (shops: xianyu / taobao / detail) ====================
  function countOnlineProducts(shopId) {
    return state.sales.products.filter(p => p.shopId === shopId && p.online && (!p.listType || p.listType === 'on-sale')).length;
  }

  function renderProductStock(p) {
    if (p.xianyuItemId && !p.stockSyncedAt) return `<span class="muted" title="${esc(p.stockSyncError || '平台未返回库存')}">待同步</span>${p.stockSyncError?.includes('授权') ? '<div class="cell-meta">请更新店铺授权</div>' : ''}`;
    if (p.stock == null) return '<span class="muted">待同步</span>';
    return `<strong>${esc(p.stock)}</strong> 件${p.stockSyncError ? `<div class="cell-meta" title="${esc(p.stockSyncError)}">上次同步值</div>` : ''}`;
  }

  function renderShopIdentity(shop) {
    const { name, nickname, account } = Engine.getShopIdentity(shop);
    const accountLabel = shop.platform === 'taobao' ? '淘宝会员名' : '闲鱼号';
    return `
      <div class="shop-identity">
        <div class="shop-monogram" aria-hidden="true">${esc(Array.from(name)[0] || '店')}</div>
        <div class="shop-identity-text">
          <strong>${esc(name || '店铺名称待同步')}</strong>
          <span>昵称：${esc(nickname || '待同步')}</span>
          <span>${accountLabel}：${esc(account || '待同步')}</span>
          ${shop.identitySyncError ? `<span role="status">${esc(shop.identitySyncError)}</span>` : ''}
        </div>
      </div>`;
  }

  function renderShops() {
    const sub = state.meta.activeSubView || 'all';
    const detail = sub === 'detail';
    const list = state.sales.shops.filter(s => {
      if (sub === 'xianyu' || sub === 'taobao') return (s.platform || 'xianyu') === sub;
      return matchPlatformScope(s.platform);
    });

    return `
      <div class="toolbar">
        <div class="filter-group"><strong>${detail ? '店铺配置' : '已授权店铺'}</strong><span class="badge gray">${list.length} 家</span></div>
        <div class="filter-group">
          <button class="btn" id="btn-shop-sync-all">${icon('automation', 16)} 同步全部</button>
          <button class="btn ${sub === 'taobao' ? '' : 'btn-primary'}" id="btn-shop-qr-xianyu">${icon('add', 16)} 授权闲鱼</button>
          <button class="btn ${sub === 'taobao' ? 'btn-primary' : ''}" id="btn-shop-qr-taobao">${icon('add', 16)} 授权淘宝</button>
        </div>
      </div>
      ${list.length ? `<div class="shop-grid">${list.map(s => `
        <article class="panel shop-card">
          <div class="shop-card-top">
            ${renderShopIdentity(s)}
            <span class="badge ${['expired', 'mismatch', 'unverified'].includes(s.authStatus) ? 'orange' : s.online ? 'green' : 'gray'}">${s.authStatus === 'expired' ? '登录已过期' : s.authStatus === 'mismatch' ? '需更新授权' : s.authStatus === 'unverified' ? '待核验授权' : s.online ? '已授权在线' : '已离线'}</span>
          </div>
          <dl class="shop-facts">
            ${detail ? `
              <div><dt>店铺编号</dt><dd>${esc(s.id)}</dd></div>
              <div><dt>授权方式</dt><dd>${s.authMode === 'cookie' ? 'Cookie 直连' : '扫码授权'}</dd></div>
              <div><dt>授权凭证</dt><dd>${s.cookies ? '已保存' : '待更新'}</dd></div>
            ` : `<div><dt>在售商品</dt><dd>${countOnlineProducts(s.id)} 件</dd></div>`}
            <div><dt>卖家 UID</dt><dd class="mono">${esc(s.sellerId || s.memberId || '—')}</dd></div>
            <div><dt>最近同步</dt><dd>${esc(s.lastSyncAt || '—')}</dd></div>
          </dl>
          <div class="shop-toggles">
            ${[['autoDeliver', 'shop.toggleAutoDeliver', '自动发货'], ['autoPolish', 'shop.toggleAutoPolish', '自动擦亮']].map(([field, action, label]) =>
              `<button type="button" class="shop-toggle" aria-pressed="${Boolean(s[field])}" data-action="${action}" data-id="${esc(s.id)}"><span>${label}</span><span class="switch-track" aria-hidden="true"></span><span>${s[field] ? '开启' : '关闭'}</span></button>`).join('')}
          </div>
          <div class="shop-card-actions">
            <button class="btn btn-sm" data-action="sync-one-shop" data-id="${esc(s.id)}">${icon('automation', 15)} 同步</button>
            <button class="link-btn" data-action="reauth-shop" data-id="${esc(s.id)}">更新授权</button>
            <button class="link-btn" data-action="edit-shop" data-id="${esc(s.id)}">编辑</button>
            <button class="link-btn danger" data-action="shop.delete" data-id="${esc(s.id)}">解绑</button>
          </div>
        </article>`).join('')}</div>` : `
          <div class="panel empty-box">
            <div class="empty-symbol">${icon('shops', 26)}</div>
            <div class="empty-title">暂无已授权店铺</div>
            <div class="empty-desc">选择上方的授权按钮，连接已有的闲鱼或淘宝账号。</div>
          </div>`}
    `;
  }

  // ==================== 销售管理 3：商品管理 (products, 含 16 个子页面) ====================
  function renderProducts() {
    const sub = state.meta.activeSubView || 'on-sale';

    // 子页面：多规格管理 (specs)
    if (sub === 'specs') {
      const targetProd = state.sales.products.find(p => p.id === selectedSpecProductId) || state.sales.products[0];
      return `
        <div class="toolbar">
          <div class="filter-group">
            <strong>商品多规格 SKU 与独立绑卡管理</strong>
            <select class="field-select" id="spec-prod-select" style="width:260px">
              ${state.sales.products.map(p => `<option value="${p.id}" ${targetProd && targetProd.id === p.id ? 'selected' : ''}>${esc(p.title)} (¥${p.price})</option>`).join('')}
            </select>
          </div>
          <button class="btn" data-sub-nav="on-sale">返回在售商品</button>
        </div>
        <div class="panel">
          <div class="panel-header"><div class="panel-title">新增 / 更新多规格 SKU（支持不同规格对应不同售价、库存与发卡卡种）</div></div>
          <div class="form-grid-2" style="background:var(--subtle);padding:14px;border-radius:8px;margin-bottom:14px">
            <div class="form-row">
              <label>规格名称（如：月卡 / 季卡 / 年卡）</label>
              <input class="field-input" id="sp-sku-name" placeholder="输入规格名称..." value="尊享季卡" />
            </div>
            <div class="form-row">
              <label>规格售价 (元)、库存与关联卡种</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="sp-sku-price" type="number" step="0.1" value="39.9" style="width:90px" />
                <input class="field-input" id="sp-sku-stock" type="number" value="50" style="width:90px" />
                <select class="field-select" id="sp-sku-kindId" style="flex:1">
                  <option value="">-- 默认卡种 --</option>
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
                <button class="btn btn-primary" id="btn-save-prod-spec">+ 添加规格</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>所属商品</th><th>规格名称</th><th>规格售价</th><th>规格库存</th><th>绑定卡种</th></tr></thead>
            <tbody>
              ${!targetProd || !Array.isArray(targetProd.specs) || targetProd.specs.length === 0 ? `
                <tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px">当前商品使用默认单规格，可在上方添加多规格 SKU</td></tr>
              ` : targetProd.specs.map(sp => {
                const k = state.kami.kinds.find(x => x.id === sp.kindId);
                return `
                  <tr>
                    <td><strong>${esc(targetProd.title)}</strong></td>
                    <td><span class="badge blue">${esc(sp.name)}</span></td>
                    <td class="price-red">¥${Number(sp.price || 0).toFixed(2)}</td>
                    <td>${sp.stock} 件</td>
                    <td>${esc(k ? k.name : '跟随商品主卡种')}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    // 功能操作子页面 1：循环发布 (republish)
    if (sub === 'republish') {
      const rules = state.sales.republishRules || [];
      return `
        <div class="toolbar">
          <div class="filter-group">
            <strong>商品循环发布任务（擦亮原商品 / 重发新商品引流）</strong>
          </div>
        </div>
        <div class="panel">
          <div class="form-grid-2" style="margin-bottom:14px;background:var(--subtle);padding:14px;border-radius:8px">
            <div class="form-row">
              <label>选择目标商品与循环方式</label>
              <div style="display:flex;gap:8px">
                <select class="field-select" id="rp-productId" style="flex:1">
                  ${state.sales.products.map(p => `<option value="${p.id}">${esc(p.title)} (¥${p.price})</option>`).join('')}
                </select>
                <select class="field-select" id="rp-mode" style="width:170px">
                  <option value="republish_new">重发新商品并删旧</option>
                  <option value="polish_only">仅擦亮原商品</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>循环间隔 (小时) 与执行时段</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="rp-hours" type="number" value="24" style="width:100px" />
                <input class="field-input" id="rp-window" value="09:00 - 23:00" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-republish">+ 保存循环规则</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr><th>规则ID</th><th>关联商品</th><th>循环周期</th><th>生效时段</th><th>删旧留新</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${rules.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无循环发布规则，可在上方选择商品立即创建</td></tr>` : rules.map(r => {
                  const prod = state.sales.products.find(p => p.id === r.productId);
                  return `
                    <tr>
                      <td class="mono">${esc(r.id)}</td>
                      <td><strong>${esc(prod ? prod.title : '全部在售商品')}</strong></td>
                      <td>每 ${r.intervalHours} 小时</td>
                      <td>${esc(r.timeWindow)}</td>
                      <td><span class="badge green">自动删旧</span></td>
                      <td><span class="badge ${r.enabled ? 'yellow' : 'gray'}">${r.enabled ? '运行中' : '已暂停'}</span></td>
                      <td>
                        <button class="link-btn" data-action="product.republish.toggle" data-id="${r.id}">${r.enabled ? '暂停' : '启用'}</button>
                        <button class="link-btn danger" data-action="product.republish.delete" data-id="${r.id}">删除</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // 功能操作子页面 2：自动上下架 (automatic)
    if (sub === 'automatic') {
      const rules = state.sales.automaticRules || [];
      return `
        <div class="toolbar">
          <div class="filter-group">
            <strong>自动上下架与售罄自动补货规则</strong>
          </div>
        </div>
        <div class="panel">
          <div class="form-grid-2" style="margin-bottom:14px;background:var(--subtle);padding:14px;border-radius:8px">
            <div class="form-row">
              <label>计划名称</label>
              <input class="field-input" id="at-name" value="早晚高峰自动上下架计划" />
              <label for="at-product">计划适用商品</label>
              <select class="field-select" id="at-product">
                <option value="">请选择商品</option>
                ${state.sales.products.filter(p => p.xianyuItemId && matchPlatformScope(p.platform)).map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>每日上架时间 / 下架时间</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="at-up" value="08:30" style="width:110px" />
                <input class="field-input" id="at-down" value="01:30" style="width:110px" />
                <button class="btn btn-primary" id="btn-save-automatic">+ 添加计划</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr><th>计划编号</th><th>计划名称</th><th>定时上架</th><th>定时下架</th><th>售罄自动补货</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${rules.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无定时上下架计划</td></tr>` : rules.map(r => `
                  <tr>
                    <td class="mono">${esc(r.id)}</td>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td class="mono">${esc(r.upTime)}</td>
                    <td class="mono">${esc(r.downTime)}</td>
                    <td><span class="badge gray">${r.restockOnSoldOut ? '开启' : '关闭'}</span></td>
                    <td><span class="badge ${r.enabled ? 'yellow' : 'gray'}">${r.enabled ? '已启用' : '已停用'}</span></td>
                    <td>
                      <button class="link-btn" data-action="product.automatic.toggle" data-id="${r.id}">${r.enabled ? '停用' : '启用'}</button>
                      <button class="link-btn danger" data-action="product.automatic.delete" data-id="${r.id}">删除</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // 商品常规列表与状态子视图
    const subTitleMap = {
      'on-sale': '销售中商品',
      'drafts': '草稿箱商品',
      'wait-pub': '待发布商品',
      'processing': '发布中商品',
      'auction': '拍卖中商品',
      'manual-down': '手动下架商品',
      'auto-down': '自动下架商品',
      'sold-down': '售出下架商品',
      'auction-down': '流拍下架商品',
      'restore': '恢复列表',
      'retrieve': '商品回收站',
      'export': '商品导出记录',
      'import': '商品导入记录'
    };

    const filtered = state.sales.products.filter(p => {
      if (!matchPlatformScope(p.platform)) return false;
      if (prodShopFilter !== 'ALL' && p.shopId !== prodShopFilter) return false;
      if (sub === 'on-sale' || sub === 'all' || sub === 'export' || sub === 'import') {
        if (sub === 'on-sale') return p.online !== false;
        return true;
      }
      if (sub === 'manual-down') return !p.online || p.listType === 'manual-down';
      return p.listType === sub;
    }).filter(p => !searchQuery || p.title.toLowerCase().includes(searchQuery.toLowerCase()) || String(p.xianyuItemId || '').includes(searchQuery));

    visibleProducts = filtered.map(p => p.id);
    const checkedCount = visibleProducts.filter(id => selectedProducts.has(id)).length;
    const busy = productOperationBusy ? 'disabled' : '';
    const noSelection = checkedCount ? busy : 'disabled';
    return `
      <div class="toolbar">
        <div class="filter-group">
          <div class="filter-item">
            <span>所属店铺</span>
            <select class="field-select" id="filter-prod-shop">
              <option value="ALL">全部店铺</option>
              ${state.sales.shops.filter(s => matchPlatformScope(s.platform)).map(s => `<option value="${s.id}" ${prodShopFilter === s.id ? 'selected' : ''}>${esc(Engine.getShopDisplayName(s))}</option>`).join('')}
            </select>
          </div>
          <div class="filter-item">
            <span>商品搜索</span>
            <input class="field-input" id="global-search-input" placeholder="输入商品标题或宝贝ID..." value="${esc(searchQuery)}" style="width:210px" />
          </div>
          <button class="btn btn-primary" id="btn-prod-query">查询</button>
          <button class="btn" id="btn-prod-reset">重置</button>
        </div>

        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-product">+ 发布/登记商品</button>
          <span class="selection-count">已选 ${checkedCount} 件</span>
          <button class="btn" id="btn-open-batch-edit" ${noSelection}>批量改价/改库存</button>
          <button class="btn" id="btn-batch-polish-all" ${busy}>${checkedCount ? '逐件擦亮选中商品' : '店铺一键擦亮'}</button>
          <button class="btn" id="btn-batch-online-all" ${noSelection}>批量上架</button>
          <button class="btn" id="btn-batch-offline-all" ${noSelection}>批量下架</button>
        </div>
        <p class="field-note">未勾选商品时，店铺一键擦亮覆盖当前店铺范围的全部在售商品，并核验官方完成状态；勾选后仅逐件操作选中商品。</p>
        <p class="field-note">${polishScopeShopIds().map(id => { const shop = state.sales.shops.find(s => s.id === id); const official = Engine.getShopPolishState(shop);
          return `${esc(Engine.getShopDisplayName(shop))}：${official.current ? official.completed ? '官方一键已完成' : '官方一键未完成' : '官方一键待核验'}`; }).join(' · ')}</p>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">${esc(subTitleMap[sub] || '商品列表')}（共 ${filtered.length} 件）</div>
          <div style="font-size:12px;color:var(--muted)">支持单品直接绑定卡种并开启「付款后发货 + 收货后赠送 + 好评后赠送」</div>
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前「${esc(subTitleMap[sub] || '商品列表')}」分类下暂无商品</div>
            <div class="empty-desc">扫码绑定闲鱼或淘宝店铺后会自动拉取在售宝贝；您也可以点击右上角「+ 发布/登记商品」手动添加。</div>
          </div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="check-cell"><input type="checkbox" id="product-select-all" aria-label="全选当前列表" ${checkedCount === filtered.length ? 'checked' : ''} /></th><th>平台 / 宝贝ID</th>
                  <th>商品标题</th>
                  <th>所属店铺</th>
                  <th>价格</th>
                  <th>库存 / 销量</th>
                  <th>自动化配置</th>
                  <th>状态</th>
                  <th>最近擦亮</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(p => {
                  const shop = state.sales.shops.find(s => s.id === p.shopId);
                  const rule = state.kami.consignRules.find(r => r.productId === p.id);
                  const kind = state.kami.kinds.find(k => k.id === p.kindId);
                  const polish = Engine.getProductPolishState(p, shop);
                  const officialPolish = Engine.getShopPolishState(shop);
                  return `
                    <tr>
                      <td class="check-cell"><input type="checkbox" data-product-select="${esc(p.id)}" aria-label="选择 ${esc(p.title)}" ${selectedProducts.has(p.id) ? 'checked' : ''} /></td>
                      <td>
                        <span class="badge ${p.platform === 'taobao' ? 'orange' : 'yellow'}">${p.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <div class="mono" style="font-size:11px;color:var(--muted);margin-top:2px">${esc(p.xianyuItemId || p.id)}</div>
                      </td>
                      <td>
                        <div style="font-weight:600;color:#222;max-width:290px">${esc(p.title)}</div>
                        <div style="font-size:11.5px;color:var(--muted);margin-top:2px">分类：${esc(p.category || '虚拟卡券')} · 规格：${esc(p.specName || '默认规格')}</div>
                      </td>
                      <td>${esc(shop ? Engine.getShopDisplayName(shop) : '默认店铺')}</td>
                      <td class="price-red">¥${Number(p.price || 0).toFixed(2)}</td>
                      <td>${renderProductStock(p)}<div class="cell-meta">已售 ${esc(p.sales || 0)}</div></td>
                      <td>
                        ${rule ? `
                          <span class="badge green">三段式已配</span>
                          ${rule.receiveGiftEnabled ? '<span class="badge blue">收货赠</span>' : ''}
                          ${rule.rateGiftEnabled ? '<span class="badge orange">好评赠</span>' : ''}
                        ` : kind ? `
                          <span class="badge blue">卡种：${esc(kind.name)}</span>
                        ` : '<span class="badge gray">未配自动发卡</span>'}
                        ${p.platform !== 'taobao' && (p.smartReply?.bargainTemplateId || p.smartReply?.offlineTemplateId)
                          ? '<div class="cell-meta">已配置智能回复</div>' : ''}
                      </td>
                      <td>
                        <span class="badge ${p.online ? 'green' : 'gray'}">${p.online ? '销售中' : '已下架'}</span>
                      </td>
                      <td style="font-size:12px;color:var(--muted)">
                        ${officialPolish.completedToday ? '<span class="badge green">官方一键已完成</span><div class="cell-meta">店铺状态已核验</div>' : polish.confirmedToday ? '<span class="badge blue">单品已擦亮</span><div class="cell-meta">未据此认定官方一键完成</div>' : esc(p.lastPolishedAt || '—')}
                        ${!officialPolish.completedToday && !polish.confirmedToday && p.lastPolishedAt && !polish.confirmed ? '<div class="cell-meta">历史记录，待平台核验</div>' : ''}
                        ${p.lastPolishError ? `<div class="cell-meta" title="${esc(p.lastPolishError.reason)}">上次擦亮未完成</div>` : ''}
                      </td>
                      <td class="product-configuration">
                        ${p.transferDraft ? `<button class="link-btn" data-nav="sales:transfer:${esc(state.sales.transfers.find(t => t.id === p.transferDraft)?.sourcePlatform || 'taobao')}">查看搬家记录</button>` : `
                        <button class="link-btn" data-action="config-product-consign" data-id="${p.id}">发货设置</button>
                        ${p.platform !== 'taobao' ? `<button class="link-btn" data-action="config-product-reply" data-id="${esc(p.id)}">智能回复</button>` : ''}
                        <button class="link-btn" data-action="config-product-templates" data-id="${esc(p.id)}">其他模板</button>
                        ${p.platform !== 'taobao' && p.online ? `<button class="link-btn" data-action="product.polishOne" data-id="${p.id}" ${polish.confirmedToday || officialPolish.completedToday ? 'disabled title="已获得平台确认，无需重复单品擦亮"' : ''}>${polish.confirmedToday || officialPolish.completedToday ? '单品已擦亮' : '擦亮'}</button>` : ''}
                        <button class="link-btn" data-action="product.remoteOnline" data-id="${p.id}">${p.online ? '下架' : '上架'}</button>
                        `}
                        <button class="link-btn" data-action="edit-product" data-id="${p.id}">编辑</button>
                        <button class="link-btn danger" data-action="product.delete" data-id="${p.id}">删除</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }


  // ==================== 销售管理 4：订单管理 (orders, 含 16 个子页面) ====================
  function orderDeliveryLabel(order) {
    if (order.remoteDelivery?.status === 'failed') return '平台未确认发货';
    if (order.remoteDelivery?.status === 'sending') return '发货请求已发出，待平台确认';
    if (order.remoteDelivery?.status === 'sent' && order.status === 'pending_ship') return '发货内容已发至聊天';
    if (order.status !== 'pending_ship') return '';
    if (!order.buyerConfirmation) return order.autoDeliveryError || '';
    const gate = order.buyerConfirmation;
    if (gate.setupError || gate.serviceError) return gate.setupError || gate.serviceError;
    if (gate.confirmedAt) return gate.deliveryError || '买家已确认，待发货';
    if (gate.sentAt) return '待买家确认发货';
    if (gate.sendError) return `${gate.sendStatus === 'retrying' ? '声明未发送，等待重试：' : ''}${gate.sendError}`;
    if (gate.sendAttemptedAt) return '声明发送结果待核对，系统不会重复发送';
    return Engine.getConfirmationServiceStatus(state).ok ? '待发送发货声明' : Engine.getConfirmationServiceStatus(state).reason;
  }

  function detailCell(value, label = '展开查看') {
    const text = String(value || '');
    if (text.length <= 36 && !text.includes('\n')) return esc(text || '—');
    return `<details class="cell-details"><summary>${label}</summary><div class="cell-details-text">${esc(text)}</div></details>`;
  }

  function renderOrders() {
    const sub = state.meta.activeSubView || 'all';

    // 子页面：修改收货地址审核 (address-change)
    if (sub === 'address-change') {
      const list = state.sales.addressChanges || [];
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">买家修改收货地址申请审核（支持登记与一键同意/拒绝改址）</div>
          </div>
          <div class="form-grid-2" style="margin-bottom:14px;background:var(--subtle);padding:14px;border-radius:8px">
            <div class="form-row">
              <label>关联订单号与买家昵称</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="ac-orderNo" placeholder="订单号" value="${esc((state.sales.orders[0] && state.sales.orders[0].orderNo) || 'XY20261109001')}" />
                <input class="field-input" id="ac-buyerNick" placeholder="买家昵称" value="${esc((state.sales.orders[0] && state.sales.orders[0].buyerNick) || '买家_01')}" />
              </div>
            </div>
            <div class="form-row">
              <label>新收货地址或新接收邮箱/手机号</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="ac-newAddr" placeholder="输入买家申请修改的新地址/接收方式..." value="买家申请改发至备用邮箱" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-addr-change">+ 登记改址申请</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>编号</th><th>订单号</th><th>买家昵称</th><th>新收货地址/接收方式</th><th>审核状态</th><th>申请时间</th><th>操作</th></tr></thead>
            <tbody>
              ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px">暂无改址申请记录</td></tr>` : list.map(item => `
                <tr>
                  <td class="mono">${esc(item.id)}</td>
                  <td class="mono">${esc(item.orderNo)}</td>
                  <td><strong>${esc(item.buyerNick)}</strong></td>
                  <td>${esc(item.newAddress)}</td>
                  <td><span class="badge ${item.status === 'approved' ? 'green' : item.status === 'rejected' ? 'red' : 'yellow'}">${item.status === 'approved' ? '已同意改址' : item.status === 'rejected' ? '已拒绝' : '待审核'}</span></td>
                  <td style="font-size:12px;color:var(--muted)">${esc(item.createdAt)}</td>
                  <td>
                    <button class="link-btn" data-action="order.addressChange.approve" data-id="${item.id}">同意改址</button>
                    <button class="link-btn danger" data-action="order.addressChange.reject" data-id="${item.id}">拒绝</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    // 功能操作：运费模板 (freight)
    if (sub === 'freight') {
      return `<div class="panel">
        <div class="panel-title">运费模板已集中管理</div>
        <p class="field-note">在模板创建中添加运费模板，再从商品设置选择使用。</p>
        <button class="btn btn-primary" data-nav="library:templates:shipping">前往运费模板</button>
      </div>`;
    }

    // 功能操作：地址库管理 (addresses)
    if (sub === 'addresses') {
      const addrs = state.sales.addresses || [];
      return `
        <div class="panel">
          <div class="panel-header"><div class="panel-title">卖家发货/退货地址库管理</div></div>
          <div class="form-grid-2" style="margin-bottom:14px;background:var(--subtle);padding:14px;border-radius:8px">
            <div class="form-row">
              <label>联系人 / 联系电话</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="ad-contact" placeholder="联系人姓名" value="售后仓管" />
                <input class="field-input" id="ad-phone" placeholder="手机号" value="13800008888" />
              </div>
            </div>
            <div class="form-row">
              <label>省市区与详细地址</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="ad-detail" placeholder="详细地址" value="浙江省杭州市余杭区五常大道电商园" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-address">+ 新增地址</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>编号</th><th>联系人</th><th>电话</th><th>详细地址</th><th>默认</th><th>操作</th></tr></thead>
            <tbody>
              ${addrs.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">暂无退货地址记录</td></tr>` : addrs.map(a => `
                <tr>
                  <td class="mono">${esc(a.id)}</td>
                  <td><strong>${esc(a.contact)}</strong></td>
                  <td class="mono">${esc(a.phone)}</td>
                  <td>${esc(a.detail)}</td>
                  <td><span class="badge yellow">默认地址</span></td>
                  <td><button class="link-btn danger" data-action="order.address.delete" data-id="${a.id}">删除</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    const statusMap = {
      'wait-pay': 'pending_pay',
      'wait-send': 'pending_ship',
      'batch-ship': 'pending_ship',
      'sended': 'shipped',
      'refunding': 'refunding',
      'success': 'completed',
      'rated': 'rated',
      'closed': 'closed',
      'blocked': 'blocked'
    };

    const filtered = state.sales.orders.filter(o => {
      if (!matchPlatformScope(o.platform)) return false;
      if (sub === 'xianyu') return (o.platform || 'xianyu') === 'xianyu';
      if (sub === 'taobao') return o.platform === 'taobao';
      if (sub === 'refunding') return o.status === 'refunding' || o.status === 'refunded';
      if (statusMap[sub]) return o.status === statusMap[sub];
      return true;
    }).filter(o => !searchQuery || o.orderNo.toLowerCase().includes(searchQuery.toLowerCase()) || o.buyerNick.toLowerCase().includes(searchQuery.toLowerCase()) || String(o.itemTitle || '').toLowerCase().includes(searchQuery.toLowerCase()));

    visibleOrders = filtered.map(o => o.id);
    const statusBadge = st => {
      const map = {
        pending_pay: ['gray', '待付款'],
        pending_ship: ['orange', '待发货'],
        shipped: ['blue', '已发货'],
        completed: ['green', '交易成功'],
        rated: ['yellow', '已评价'],
        refunding: ['red', '退款/售后中'],
        refunded: ['red', '已退款'],
        blocked: ['red', '风控拦截'],
        closed: ['gray', '交易关闭']
      };
      const [cls, txt] = map[st] || ['gray', st];
      return `<span class="badge ${cls}">${txt}</span>`;
    };

    return `
      <div class="toolbar">
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-create-order">+ 手动登记真实订单</button>
          <button class="btn" id="btn-batch-ship-orders">一键批量发货</button>
          <button class="btn" id="btn-export-orders-csv">导出订单CSV</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">订单列表</div>
          <input class="field-input" id="order-search-input" placeholder="搜索订单号或买家昵称..." value="${esc(searchQuery)}" style="width:220px" />
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前筛选条件下暂无订单记录</div>
            <div class="empty-desc">同步店铺后真实订单会自动进入此列表并触发三段式发卡；也可点击「+ 手动登记真实订单」录入线下/补发订单。</div>
          </div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table orders-table">
              <colgroup><col class="col-identifier"><col class="col-title"><col class="col-amount"><col class="col-state"><col class="col-delivery"><col class="col-note"><col class="col-actions"></colgroup>
              <thead>
                <tr>
                  <th>平台 / 订单号</th>
                  <th>商品 / 买家</th>
                  <th>实付金额</th>
                  <th>订单状态</th>
                  <th>发货与赠礼</th>
                  <th>卖家备注</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(o => {
                  const prod = state.sales.products.find(p => p.id === o.productId);
                  const itemTitleText = o.itemTitle || (prod && prod.title) || '店铺商品';
                  return `
                    <tr>
                      <td>
                        <span class="badge ${o.platform === 'taobao' ? 'orange' : 'yellow'}">${o.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <div class="mono" style="font-size:12px;margin-top:2px">${esc(o.orderNo)}</div>
                        ${o.createdAt ? `<div style="font-size:11px;color:var(--muted)">${esc(o.createdAt)}</div>` : ''}
                      </td>
                      <td><strong>${esc(itemTitleText)}</strong><div class="cell-meta">${esc(o.buyerNick)}</div></td>
                      <td class="price-red">¥${Number(o.amount || 0).toFixed(2)} × ${o.quantity || 1}</td>
                      <td>
                        ${statusBadge(o.status)}
                        ${orderDeliveryLabel(o) ? `<div class="cell-meta">${esc(orderDeliveryLabel(o))}</div>` : ''}
                        ${o.statusName ? `<div style="font-size:11px;color:var(--muted);margin-top:3px">${esc(o.statusName)}</div>` : ''}
                      </td>
                      <td class="delivery-cell">
                        <div><span class="cell-meta">付款</span> ${detailCell(o.deliveredCard || '—', '查看发货内容')}</div>
                        ${o.receiveGiftCard ? `<div><span class="cell-meta">收货</span> ${detailCell(o.receiveGiftCard, '查看赠礼')}</div>` : ''}
                        ${o.rateGiftCard ? `<div><span class="cell-meta">好评</span> ${detailCell(o.rateGiftCard, '查看赠礼')}</div>` : ''}
                      </td>
                      <td>${detailCell(o.sellerRemark)}</td>
                      <td><div class="table-actions">
                        <button class="link-btn" data-action="order.deliverManual" data-id="${o.id}" ${o.status !== 'pending_ship' || o.remoteDelivery || (o.buyerConfirmation && !o.buyerConfirmation.confirmedAt) ? 'disabled' : ''}>发货</button>
                        <button class="link-btn" data-action="order.swapCard" data-id="${o.id}">换卡</button>
                        <button class="link-btn" data-action="order.confirmReceive" data-id="${o.id}">确认收货(赠)</button>
                        <button class="link-btn" data-action="order.confirmRate" data-id="${o.id}">好评(赠)</button>
                        <button class="link-btn" data-action="open-order-remark" data-id="${o.id}">备注/改价</button>
                        <button class="link-btn" data-action="open-order-logistics" data-id="${o.id}">物流</button>
                        <button class="link-btn danger" data-action="order.blacklistBuyer" data-id="${o.id}">拉黑</button>
                      </div></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 5：售后管理 (refunds, 含 9 个子页面) ====================
  function renderRefunds() {
    const sub = state.meta.activeSubView || 'all';

    if (sub === 'auto-config') {
      const rules = state.sales.autoRefundRules || [];
      return `
        <div class="panel">
          <div class="panel-header"><div class="panel-title">自动同意/拒绝退款与退卡回库策略设置</div></div>
          <div class="form-grid-2" style="margin-bottom:14px;background:var(--subtle);padding:14px;border-radius:8px">
            <div class="form-row">
              <label>策略名称与处理动作</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="af-name" value="未发货仅退款自动秒退并回收卡密" style="flex:1" />
                <select class="field-select" id="af-actionType" style="width:160px">
                  <option value="agree">自动同意退款</option>
                  <option value="reject">自动拒绝退款</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>发货状态限制、金额上限 (元) 与自动回库</label>
              <div style="display:flex;gap:8px;align-items:center">
                <select class="field-select" id="af-shipStatus" style="width:140px">
                  <option value="unshipped">仅未发货订单</option>
                  <option value="shipped">已发货订单</option>
                  <option value="all">全部订单状态</option>
                </select>
                <input class="field-input" id="af-max" type="number" value="100" style="width:90px" />
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap">
                  <input type="checkbox" id="af-returnCard" checked />
                  <span>退卡回库</span>
                </label>
                <button class="btn btn-primary" id="btn-save-auto-refund">+ 保存自动售后策略</button>
              </div>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>编号</th><th>策略名称</th><th>处理动作</th><th>适用订单状态</th><th>金额上限</th><th>自动退卡回库</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              ${rules.length === 0 ? `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:20px">已默认开启未发货自动同意退款，可在上方新增自定义规则</td></tr>` : rules.map(r => `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td><strong>${esc(r.name)}</strong></td>
                  <td><span class="badge ${r.actionType === 'reject' ? 'red' : 'green'}">${r.actionType === 'reject' ? '自动拒绝退款' : '自动同意退款'}</span></td>
                  <td>${r.shipStatus === 'shipped' ? '已发货订单' : r.shipStatus === 'all' ? '全部状态' : '仅未发货订单'}</td>
                  <td class="price-red">≤ ¥${r.maxAmount}</td>
                  <td><span class="badge ${r.autoReturnCard !== false ? 'green' : 'gray'}">${r.autoReturnCard !== false ? '自动回库' : '不回库'}</span></td>
                  <td><span class="badge ${r.enabled !== false ? 'yellow' : 'gray'}">${r.enabled !== false ? '已启用' : '已停用'}</span></td>
                  <td>
                    <button class="link-btn" data-action="refund.autoConfig.toggle" data-id="${r.id}">${r.enabled !== false ? '停用' : '启用'}</button>
                    <button class="link-btn danger" data-action="refund.autoConfig.delete" data-id="${r.id}">删除</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    const list = state.sales.refunds.filter(r => {
      if (!matchPlatformScope(r.platform)) return false;
      if (sub === 'wait-deliver') return r.cardStatus === 'unsold';
      if (sub === 'already-deliver') return r.cardStatus !== 'unsold';
      if (sub === 'dispute') return Boolean(r.disputeId) || /小法庭|纠纷|评审/.test(String(r.statusTitle || r.reason || ''));
      if (sub === 'return') return /退货/.test(String(r.refundType || r.reason || ''));
      if (sub === 'compensation') return /赔付|补偿/.test(String(r.refundType || r.reason || ''));
      if (sub === 'complaint') return /投诉|消保/.test(String(r.statusTitle || r.reason || ''));
      return true;
    });

    return `
      <div class="toolbar">
        <div class="filter-group">
          <button class="btn" id="btn-sync-refunds">🔄 同步平台售后消息</button>
          <button class="btn btn-primary" id="btn-new-refund">+ 登记售后退款单</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">售后记录</div>
        </div>
        ${list.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前暂无售后退款工单</div>
            <div class="empty-desc">买家发起退款后将在此展示，点击「同意并退卡回库」可将已发卡密重置为未售状态并提升为优先发卡。</div>
          </div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead>
              <tr><th>售后单号 / 维权单号</th><th>关联订单 / 商品</th><th>买家昵称</th><th>退款金额</th><th>退款原因 / 维权进度</th><th>最新售后消息</th><th>卡密状态</th><th>处理状态</th><th>操作</th></tr>
            </thead>
            <tbody>
              ${list.map(r => `
                <tr>
                  <td class="mono">
                    <div>${esc(r.refundNo)}</div>
                    ${r.disputeId ? `<div style="font-size:11px;color:#e67e22">小法庭: ${esc(r.disputeId)}</div>` : ''}
                    ${r.applyTime ? `<div style="font-size:11px;color:var(--muted)">${esc(r.applyTime)}</div>` : ''}
                  </td>
                  <td>
                    <div class="mono">${esc(r.orderNo)}</div>
                    ${r.itemTitle ? `<div style="font-size:12px;color:var(--text);margin-top:2px">${esc(r.itemTitle)}</div>` : ''}
                  </td>
                  <td><strong>${esc(r.buyerNick)}</strong></td>
                  <td class="price-red">¥${Number(r.amount || 0).toFixed(2)}</td>
                  <td>
                    <div><strong>${esc(r.reason)}</strong></div>
                    ${r.statusTitle ? `<div style="font-size:11.5px;color:#d63031;margin-top:2px">${esc(r.statusTitle)}</div>` : ''}
                    ${r.myClaim ? `<div style="font-size:11px;color:var(--muted);margin-top:2px">卖家主张：${esc(r.myClaim)}</div>` : ''}
                  </td>
                  <td style="font-size:12px;color:var(--text);max-width:180px">${esc(r.latestNotice || '—')}</td>
                  <td><span class="badge ${r.cardStatus === 'returned' ? 'green' : 'orange'}">${r.cardStatus === 'returned' ? '已回库' : '已发卡'}</span></td>
                  <td><span class="badge ${r.status === 'agreed' ? 'green' : r.status === 'rejected' ? 'red' : 'yellow'}">${r.status === 'agreed' ? '已同意退款' : r.status === 'rejected' ? '已拒绝' : '待处理'}</span></td>
                  <td>
                    <button class="link-btn" data-action="refund.agreeAndReturnCard" data-id="${r.id}">同意并退卡回库</button>
                    <button class="link-btn danger" data-action="refund.reject" data-id="${r.id}">拒绝退款</button>
                  </td>
                </tr>
                ${Array.isArray(r.progressNodes) && r.progressNodes.length > 0 ? `
                  <tr>
                    <td colspan="9" style="background:#f5faf6;padding:12px 18px;border-bottom:1px solid #f0e6d2">
                      <div style="font-size:12.5px;font-weight:600;color:#b45309;margin-bottom:8px">📋 双方举证及售后消息明细（共 ${r.progressNodes.length} 条记录）</div>
                      <div style="display:flex;flex-direction:column;gap:8px">
                        ${r.progressNodes.map(nd => `
                          <div style="background:#fff;border:1px solid var(--mint);border-radius:6px;padding:8px 12px;font-size:12px">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                              <strong style="color:${/卖家/.test(nd.text) ? '#305493' : '#d63031'}">${esc(nd.text)}</strong>
                              <span style="color:var(--muted);font-size:11px">${esc(nd.timeStr)}</span>
                            </div>
                            ${Array.isArray(nd.tips) && nd.tips.length > 0 ? nd.tips.map(t => `<div style="color:var(--text);line-height:1.5;white-space:pre-wrap">${esc(t)}</div>`).join('') : ''}
                            ${Array.isArray(nd.proofImages) && nd.proofImages.length > 0 ? `
                              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
                                ${nd.proofImages.map(img => `<a href="${esc(img)}" target="_blank" rel="noreferrer"><img src="${esc(img)}" style="width:52px;height:52px;object-fit:cover;border-radius:4px;border:1px solid #ddd" /></a>`).join('')}
                              </div>
                            ` : ''}
                          </div>
                        `).join('')}
                      </div>
                    </td>
                  </tr>
                ` : ''}
              `).join('')}
            </tbody>
          </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 6：跨平台商品搬家 (transfer: 淘宝/拼多多/1688/文玩) ====================

  const TRANSFER_LABELS = { taobao: '淘宝 / 天猫', pdd: '拼多多', alibaba: '1688', curio: '闲鱼' };

  function renderTransfer() {
    const sub = state.meta.activeSubView || 'taobao';
    const d = transferDraft.platform === sub ? transferDraft : {};
    const catalogPlatform = { taobao: 'taobao', curio: 'xianyu' }[sub];
    const sources = catalogPlatform ? state.sales.products.filter(p => p.platform === catalogPlatform && p.xianyuItemId && p.title) : [];
    const shops = state.sales.shops.filter(s => s.platform === 'xianyu');
    const rows = state.sales.transfers.filter(t => t.sourcePlatform === sub || sub === 'all');
    const kinds = state.kami.kinds.filter(k => ['fixed', 'cycle'].includes(k.type));
    return `
      <div class="panel transfer-panel">
        <div class="panel-header"><div class="panel-title">从${esc(TRANSFER_LABELS[sub] || '来源平台')}搬家到闲鱼</div></div>
        <p class="field-note">① 采集原标题和资料　② 保存搬家草稿并去闲鱼发布　③ 同步目标店铺，绑定实际在售商品。</p>
        ${catalogPlatform ? `<div class="form-row">
          <label for="tf-source-product">从已同步的${esc(TRANSFER_LABELS[sub])}商品选取</label>
          <select class="field-select" id="tf-source-product"><option value="">${sources.length ? '请选择源商品' : '暂无已同步商品'}</option>
          ${sources.map(p => `<option value="${esc(p.id)}" ${d.sourceProductId === p.id ? 'selected' : ''}>${esc(p.remoteTitle || p.title)}</option>`).join('')}</select>
          <button class="link-btn" data-nav="sales:shops:${catalogPlatform}">前往授权店铺与同步商品</button>
        </div>` : ''}
        <div class="form-row">
          <label for="tf-url">${sub === 'pdd' ? '拼多多分享链接或商品编号' : '来源商品详情网址'}</label>
          <div class="transfer-input-actions"><input class="field-input" id="tf-url" value="${esc(d.url || '')}" placeholder="${sub === 'pdd' ? '可粘贴整段分享文字，也可输入数字商品编号' : '粘贴已打开的完整商品详情网址'}" />
            <button type="button" class="btn" id="btn-collect-transfer" ${transferReading ? 'disabled' : ''}>${transferReading ? '正在读取…' : '采集原标题'}</button></div>
          <p class="field-note">${sub === 'pdd' ? '商品编号是地址栏中 goods_id= 后的数字，到下一个 & 为止。分享短链接可直接粘贴；只有小程序口令时，请打开商品后复制网页链接。' : '分享短链接请先在来源平台打开，再复制含商品编号的详情网址。'}</p>
          ${d.error ? `<p class="form-error" role="alert">${esc(d.error)}</p>` : ''}
        </div>
        ${d.manualSource ? `<div class="form-row">
          <label for="tf-manual-title">原商品标题（从详情页复制）</label>
          <div class="transfer-input-actions"><input class="field-input" id="tf-manual-title" value="${esc(d.manualTitle || '')}" />
            <button type="button" class="btn" id="btn-use-manual-transfer">使用手动资料</button></div>
        </div>` : ''}
        ${d.source ? `<div class="transfer-preview">
          <strong>原标题：${esc(d.source.title)}</strong>
          <div class="cell-meta">${d.source.manual ? '手动录入' : '已采集'} · 商品编号 ${esc(d.source.itemId)}</div>
          <div class="form-grid-2">
            <div class="form-row"><label for="tf-title">发布标题</label><input class="field-input" id="tf-title" value="${esc(d.title)}" /></div>
            <div class="form-row"><label for="tf-shopId">目标闲鱼店铺</label><select class="field-select" id="tf-shopId"><option value="">请选择店铺</option>
              ${shops.map(s => `<option value="${esc(s.id)}" ${s.id === d.shopId ? 'selected' : ''}>${esc(Engine.getShopDisplayName(s))}</option>`).join('')}</select></div>
            <div class="form-row"><label for="tf-price">计划售价（元）</label><input class="field-input" id="tf-price" type="number" min="0.01" step="0.01" value="${esc(d.price ?? '')}" /></div>
            <div class="form-row"><label for="tf-stock">计划库存</label><input class="field-input" id="tf-stock" type="number" min="0" step="1" value="${esc(d.stock ?? '')}" placeholder="在闲鱼发布时确认实际库存" /></div>
          </div>
          <div class="form-row"><label for="tf-fulfillment">发布后如何发货</label><select class="field-select" id="tf-fulfillment">
            <option value="manual" ${d.fulfillment === 'manual' ? 'selected' : ''}>人工发货 / 暂不配置</option>
            <option value="kind" ${d.fulfillment === 'kind' ? 'selected' : ''}>付款后自动发卡密</option>
            <option value="text" ${d.fulfillment === 'text' ? 'selected' : ''}>付款后自动发送固定文本 / 网盘口令</option>
          </select></div>
          ${d.fulfillment === 'kind' ? `<div class="form-row"><label for="tf-kindId">关联卡种（卡密发货必选）</label>
            <select class="field-select" id="tf-kindId"><option value="">请选择已有卡种</option>${kinds.map(k =>
              `<option value="${esc(k.id)}" ${k.id === d.kindId ? 'selected' : ''}>${esc(k.name)} · 可用 ${Engine.computeKindStats(state, k.id).unsold}</option>`).join('')}</select></div>` : ''}
          ${d.fulfillment === 'text' ? `<div class="form-row"><label for="tf-fixedText">实际交付内容</label><textarea class="field-area" id="tf-fixedText">${esc(d.fixedText || '')}</textarea></div>` : ''}
          ${d.fulfillment && d.fulfillment !== 'manual' ? `<label class="inline-check"><input type="checkbox" id="tf-confirm" ${d.confirm !== false ? 'checked' : ''} /> 先发声明，买家确认后发货</label>
            <p class="field-note">关联平台商品后规则才生效。卡种需有可用卡密；买家确认需要已连接确认服务。</p>` : ''}
          <button type="button" class="btn btn-primary" id="btn-submit-transfer">保存搬家草稿</button>
        </div>` : ''}
      </div>
      <div class="panel">
        <div class="panel-header"><div class="panel-title">搬家记录</div></div>
        ${rows.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="搬家记录">
          <table class="data-table"><thead><tr><th>来源与原标题</th><th>目标店铺</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>${rows.map(t => `<tr><td><strong>${esc(t.originalTitle || t.title)}</strong><div class="cell-meta">${esc(TRANSFER_LABELS[t.sourcePlatform] || t.sourcePlatform)} · ${esc(t.sourceItemId || '来源未核验')}</div></td>
              <td>${esc(Engine.getShopDisplayName(state.sales.shops.find(s => s.id === t.targetShopId)))}</td>
              <td><span class="badge ${t.status === 'published' ? 'green' : 'gray'}">${t.status === 'published' ? '已绑定平台商品' : t.status === 'draft' ? '待发布 / 绑定' : '旧记录未核验'}</span>
                ${t.targetItemId ? `<div class="cell-meta">${esc(t.targetItemId)}</div>` : ''}</td>
              <td><div class="table-actions">
                ${t.status === 'draft' ? `<button class="link-btn" data-action="copy-transfer" data-id="${esc(t.id)}">复制发布资料</button>
                  <a class="link-btn" href="https://www.goofish.com/publish" target="_blank" rel="noopener noreferrer">去闲鱼发布</a>
                  <button class="link-btn" data-action="bind-transfer" data-id="${esc(t.id)}">绑定已发布商品</button>` : ''}
                ${t.status === 'legacy' ? '<span class="cell-meta">请重新采集后保存</span>' : ''}
                <button class="link-btn danger" data-action="service.transfer.delete" data-id="${esc(t.id)}">删除记录</button>
              </div></td></tr>`).join('')}
            </tbody></table></div>` : '<div class="empty-box"><div class="empty-title">暂无搬家记录</div></div>'}
      </div>
    `;
  }

  // ==================== 卡密仓库 1：卡种管理 (kinds: list / create / categories) ====================
  function renderKinds() {
    const sub = state.meta.activeSubView || 'list';
    const categories = state.kami.categories || ['默认分类'];
    const filtered = state.kami.kinds.filter(k => kindCategoryFilter === 'ALL' || k.category === kindCategoryFilter);

    if (sub === 'create') {
      const k = state.kami.kinds.find(x => x.id === editingKindId) || {};
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">${k.id ? '编辑卡种：' + esc(k.name) : '创建新卡种'}</div>
            <button class="btn btn-sm" data-sub-nav="list">返回卡种列表</button>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>卡种名称（必填）</label>
              <input class="field-input" id="m-kind-name" value="${esc(k.name || '')}" placeholder="如：会员月卡自动发卡" />
            </div>
            <div class="form-row">
              <label>卡种别名 / 所属分类</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="m-kind-alias" value="${esc(k.aliasName || '')}" placeholder="内部备注别名（选填）" style="flex:1" />
                <input class="field-input" id="m-kind-category" value="${esc(k.category || '默认分类')}" style="width:150px" />
              </div>
            </div>
            <div class="form-row">
              <label>卡种类型</label>
              <select class="field-select" id="m-kind-type">
                <option value="fixed" ${k.type === 'fixed' ? 'selected' : ''}>固定卡密（一卡一发）</option>
                <option value="cycle" ${k.type === 'cycle' ? 'selected' : ''}>循环卡密（同一卡密重复发）</option>
                <option value="text" ${k.type === 'text' ? 'selected' : ''}>图文直发（免导卡）</option>
                <option value="api" ${k.type === 'api' ? 'selected' : ''}>自定义API接口取卡</option>
              </select>
            </div>
            <div class="form-row">
              <label>发卡顺序策略</label>
              <select class="field-select" id="m-kind-order">
                <option value="fifo" ${k.dispatchOrder === 'fifo' ? 'selected' : ''}>顺序发卡（先进先出 FIFO）</option>
                <option value="lifo" ${k.dispatchOrder === 'lifo' ? 'selected' : ''}>倒序发卡（后进先出 LIFO）</option>
                <option value="random" ${k.dispatchOrder === 'random' ? 'selected' : ''}>随机发卡</option>
              </select>
            </div>
            <div class="form-row">
              <label>卡号前缀 / 密码前缀 / 分隔符</label>
              <div style="display:flex;gap:6px">
                <input class="field-input" id="m-kind-numPrefix" value="${esc(k.numPrefix || '卡号：')}" placeholder="卡号前缀" />
                <input class="field-input" id="m-kind-pwdPrefix" value="${esc(k.pwdPrefix || '卡密：')}" placeholder="密码前缀" />
                <input class="field-input" id="m-kind-separator" value="${esc(k.separator || '｜')}" placeholder="分隔符" style="width:80px" />
              </div>
            </div>
            <div class="form-row">
              <label>库存预警阈值 / 单张成本价 (元)</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="m-kind-warn" type="number" value="${k.warnThreshold != null ? k.warnThreshold : 5}" />
                <input class="field-input" id="m-kind-cost" type="number" step="0.1" value="${k.cost || 0}" />
              </div>
            </div>
          </div>
          <div class="form-row">
            <label>固定文本或 API 接口地址（图文直发 / API 卡种选填）</label>
            <input class="field-input" id="m-kind-extra" value="${esc(k.fixedText || k.apiUrl || '')}" placeholder="输入固定发货文本或外部取卡 API URL..." />
          </div>
          <div class="modal-foot">
            <button class="btn" data-sub-nav="list">取消</button>
            <button class="btn btn-primary" id="modal-submit-kind">保存卡种</button>
          </div>
        </div>
      `;
    }

    if (sub === 'categories') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">卡种分类管理</div>
            <div style="display:flex;gap:8px">
              <input class="field-input" id="new-cat-name" placeholder="输入新卡种分类名称..." />
              <button class="btn btn-primary" id="btn-add-category">+ 新增分类</button>
            </div>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>分类名称</th><th>关联卡种数量</th><th>操作</th></tr></thead>
            <tbody>
              ${categories.map(c => {
                const count = state.kami.kinds.filter(k => k.category === c).length;
                return `
                  <tr>
                    <td><strong>${esc(c)}</strong></td>
                    <td>${count} 个卡种</td>
                    <td>
                      <button class="link-btn" data-action="filter-kind-cat" data-cat="${esc(c)}">查看该分类卡种</button>
                      ${c !== '默认分类' ? `<button class="link-btn danger" data-action="kami.category.delete" data-name="${esc(c)}">删除分类</button>` : ''}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    return `
      <div class="toolbar">
        <div class="filter-group">
          <span>卡种分类：</span>
          <button class="btn btn-sm ${kindCategoryFilter === 'ALL' ? 'btn-primary' : ''}" data-action="filter-kind-cat" data-cat="ALL">全部 (${state.kami.kinds.length})</button>
          ${categories.map(c => `
            <button class="btn btn-sm ${kindCategoryFilter === c ? 'btn-primary' : ''}" data-action="filter-kind-cat" data-cat="${esc(c)}">${esc(c)}</button>
          `).join('')}
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-kind">+ 创建卡种</button>
          <button class="btn" id="btn-open-import-stock">+ 批量导入卡密</button>
          <button class="btn" id="btn-open-take-cards">手动提卡</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">卡种列表（支持固定卡密 / 循环卡密 / 图文直发 / 自定义API接口）</div>
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">暂未创建卡种</div>
            <div class="empty-desc">点击右上角「+ 创建卡种」设置卡种名称、发卡顺序（顺序FIFO/倒序LIFO/随机）、去重与预警阈值。</div>
          </div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr>
                  <th>卡种编号 / 名称</th>
                  <th>所属分类</th>
                  <th>卡种类型</th>
                  <th>发卡顺序</th>
                  <th>未售可用</th>
                  <th>累计已售</th>
                  <th>预警阈值</th>
                  <th>导卡去重</th>
                  <th>成本价</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(k => {
                  const st = Engine.computeKindStats(state, k.id);
                  const typeMap = { fixed: '固定卡密(一卡一发)', cycle: '循环卡密(重复发放)', text: '图文直发', api: '自定义API接口' };
                  const orderMap = { fifo: '顺序(先进先出)', lifo: '倒序(后进先出)', random: '随机发卡' };
                  return `
                    <tr>
                      <td><strong>${esc(k.name)}</strong><div class="mono" style="font-size:11px;color:var(--muted)">${esc(k.id)}</div></td>
                      <td><span class="badge gray">${esc(k.category || '默认分类')}</span></td>
                      <td><span class="badge blue">${esc(typeMap[k.type] || '固定卡密')}</span></td>
                      <td>${esc(orderMap[k.dispatchOrder || 'fifo'])}</td>
                      <td><strong style="color:${st.lowStock ? '#ff4f24' : '#206547'}">${st.unsold}</strong> 张 ${st.lowStock ? '<span class="badge red">库存预警</span>' : ''}</td>
                      <td>${st.sold} 张</td>
                      <td>≤ ${st.warnThreshold}</td>
                      <td><span class="badge ${k.dedup !== false ? 'green' : 'gray'}">${k.dedup !== false ? '开启去重' : '允许重复'}</span></td>
                      <td class="mono">¥${Number(k.cost || 0).toFixed(2)}</td>
                      <td>
                        <button class="link-btn" data-action="import-for-kind" data-id="${k.id}">导卡</button>
                        <button class="link-btn" data-action="view-kind-stock" data-id="${k.id}">查看卡密</button>
                        <button class="link-btn" data-action="edit-kind" data-id="${k.id}">编辑</button>
                        <button class="link-btn danger" data-action="kami.kind.delete" data-id="${k.id}">删除</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 卡密仓库 2：卡密库存与导卡/提卡 (stock: all / unsold / sold / import / take) ====================
  function renderStock() {
    const sub = state.meta.activeSubView || 'all';

    if (sub === 'import') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">批量导入卡密入库（支持 MD5 自动去重与多种分隔符）</div>
            <button class="btn btn-sm" data-sub-nav="all">返回库存列表</button>
          </div>
          <div class="form-row">
            <label>选择目标卡种</label>
            <select class="field-select" id="m-imp-kindId">
              ${state.kami.kinds.map(k => `<option value="${k.id}" ${editingKindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <label>批量粘贴卡密（每行一张，支持「卡号 密码」或「卡号----密码」）</label>
            <textarea class="field-area" id="m-imp-raw" style="min-height:180px" placeholder="CARD001 PASS001&#10;CARD002----PASS002"></textarea>
          </div>
          <div class="modal-foot">
            <button class="btn" data-sub-nav="all">取消</button>
            <button class="btn btn-primary" id="modal-submit-import">立即导入卡密</button>
          </div>
        </div>
      `;
    }

    if (sub === 'take') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">手动提卡出库（用于线下补发或客服手动发卡）</div>
            <button class="btn btn-sm" data-sub-nav="all">返回库存列表</button>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>选择卡种</label>
              <select class="field-select" id="m-take-kindId">
                ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>提取张数</label>
              <input class="field-input" id="m-take-count" type="number" value="1" />
            </div>
          </div>
          <div class="form-row">
            <label>提取对象 / 备注</label>
            <input class="field-input" id="m-take-buyer" value="客服手动提卡" />
          </div>
          <div class="modal-foot">
            <button class="btn" data-sub-nav="all">取消</button>
            <button class="btn btn-primary" id="modal-submit-take">确认提取卡密</button>
          </div>
        </div>
      `;
    }

    const effStatus = sub === 'unsold' ? 'unsold' : sub === 'sold' ? 'sold' : stockStatusFilter;
    const list = state.kami.stock.filter(s => {
      if (stockKindFilter !== 'ALL' && s.kindId !== stockKindFilter) return false;
      if (effStatus !== 'ALL' && s.status !== effStatus) return false;
      return true;
    });

    return `
      <div class="toolbar">
        <div class="filter-group">
          <div class="filter-item">
            <span>所属卡种</span>
            <select class="field-select" id="filter-stock-kind">
              <option value="ALL">全部卡种</option>
              ${state.kami.kinds.map(k => `<option value="${k.id}" ${stockKindFilter === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
            </select>
          </div>
          <button class="btn ${effStatus === 'ALL' ? 'btn-primary' : ''}" data-sub-nav="all">全部 (${state.kami.stock.length})</button>
          <button class="btn ${effStatus === 'unsold' ? 'btn-primary' : ''}" data-sub-nav="unsold">未售 (${state.kami.stock.filter(s => s.status === 'unsold').length})</button>
          <button class="btn ${effStatus === 'sold' ? 'btn-primary' : ''}" data-sub-nav="sold">已售 (${state.kami.stock.filter(s => s.status === 'sold').length})</button>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-stock-import">+ 批量导入卡密</button>
          <button class="btn" id="btn-stock-take">手动提卡出库</button>
          <button class="btn btn-danger" id="btn-stock-clear-sold">一键清理已售卡密</button>
        </div>
      </div>

      ${lastTakenCardsText ? `
        <div class="panel" style="border:1px solid #91bca2;background:#fffef6">
          <div class="panel-header">
            <div class="panel-title">最近一次手动提卡结果（可直接复制发送给买家）</div>
            <button class="btn btn-sm" id="btn-clear-taken-text">关闭提示</button>
          </div>
          <pre class="mono" style="background:#fff;padding:10px;border-radius:6px;border:1px solid var(--line);white-space:pre-wrap">${esc(lastTakenCardsText)}</pre>
        </div>
      ` : ''}

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">卡密库存明细列表（共 ${list.length} 张）</div>
        </div>
        ${list.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前筛选条件下暂无卡密库存</div>
            <div class="empty-desc">点击「+ 批量导入卡密」支持「卡号 密码」或「卡号----密码」批量粘贴导入并自动执行 MD5 去重。</div>
          </div>
        ` : `
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
            <table class="data-table">
              <thead>
                <tr>
                  <th>卡密编号</th>
                  <th>所属卡种</th>
                  <th>卡号 (Card No)</th>
                  <th>卡密 / 提取码</th>
                  <th>状态</th>
                  <th>优先发卡</th>
                  <th>关联订单 / 买家</th>
                  <th>导入 / 售出时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${list.slice(0, 120).map(s => {
                  const kind = state.kami.kinds.find(k => k.id === s.kindId);
                  return `
                    <tr>
                      <td class="mono">${esc(s.id)}</td>
                      <td><strong>${esc(kind ? kind.name : s.kindId)}</strong></td>
                      <td class="mono">${esc(s.cardNo)}</td>
                      <td class="mono">${esc(s.cardPwd || '—')}</td>
                      <td><span class="badge ${s.status === 'unsold' ? 'green' : 'gray'}">${s.status === 'unsold' ? '未售可用' : '已售出'}</span></td>
                      <td>
                        <button class="btn btn-sm ${s.priority ? 'btn-primary' : ''}" data-action="kami.stock.togglePriority" data-id="${s.id}">
                          ${s.priority ? '优先发卡' : '普通'}
                        </button>
                      </td>
                      <td class="mono" style="font-size:12px">${s.orderNo ? `${esc(s.orderNo)} (${esc(s.buyerNick)})` : '—'}</td>
                      <td style="font-size:12px;color:var(--muted)">${esc(s.soldAt || s.createdAt)}</td>
                      <td>
                        <button class="link-btn" data-action="kami.stock.toggleStatus" data-id="${s.id}">${s.status === 'unsold' ? '标为已售' : '重置未售'}</button>
                        <button class="link-btn danger" data-action="kami.stock.recycle" data-id="${s.id}">移入回收站</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 卡密仓库 3：自动发货设置（闲鱼发货 + 淘宝发货 + 页内三段式编辑 + 发货声明模板库） ====================
  function renderConsign() {
    const sub = state.meta.activeSubView || 'xianyu-list';
    const isTaobao = sub.startsWith('taobao');
    const platKey = isTaobao ? 'taobao' : 'xianyu';

    // 子视图 1：页内新增/编辑三段式规则 (xianyu-edit / taobao-edit)
    if (sub === 'xianyu-edit' || sub === 'taobao-edit') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">${isTaobao ? '淘宝三段式自动发货规则配置' : '闲鱼三段式自动发货规则配置'}</div>
          </div>
          ${renderConsignEditorCore(platKey, false)}
        </div>
      `;
    }

    // 子视图 2：闲鱼发货声明 / 淘宝发货声明（含全局声明设置 + 多声明模板库增删改查）
    if (sub === 'xianyu-stmt' || sub === 'taobao-stmt') {
      const stmt = (state.kami.statements && state.kami.statements[platKey]) || { enabled: true, effectType: 'all', position: 'bottom', title: '', content: '' };
      return `

        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">${isTaobao ? '淘宝全局发货声明设置' : '闲鱼全局发货声明设置'}</div>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-sm" id="btn-restore-default-stmt" data-platform="${platKey}">恢复默认声明文案</button>
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>是否开启全局发货声明</label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin-top:6px">
                <input type="checkbox" id="stmt-enabled" ${stmt.enabled !== false ? 'checked' : ''} />
                <span>自动向买家发送防骗提醒与虚拟商品售后免责声明</span>
              </label>
            </div>
            <div class="form-row">
              <label>生效范围与发送位置</label>
              <div style="display:flex;gap:8px">
                <select class="field-select" id="stmt-effectType" style="flex:1">
                  <option value="all" ${stmt.effectType !== 'selected' ? 'selected' : ''}>全店所有自动发货商品均生效</option>
                  <option value="selected" ${stmt.effectType === 'selected' ? 'selected' : ''}>仅对单独启用发货声明的商品生效</option>
                </select>
                <select class="field-select" id="stmt-position" style="width:170px">
                  <option value="bottom" ${stmt.position !== 'top' ? 'selected' : ''}>在发货消息之后发送</option>
                  <option value="top" ${stmt.position === 'top' ? 'selected' : ''}>在发货消息之前发送</option>
                </select>
              </div>
            </div>
          </div>
          <div class="form-row"><label for="stmt-library-choice">从模板库填入声明</label>
            <select class="field-select" id="stmt-library-choice">
              <option value="">选择模板</option>
              ${state.kami.statementList.filter(st => st.enabled !== false && (st.platform === platKey || st.platform === 'all')).map(st =>
                `<option value="${esc(st.id)}">${esc(st.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span>全局发货声明内容（支持插入动态变量）</span>
              <span style="display:inline-flex;gap:6px">
                <button type="button" class="btn btn-sm" data-insert-target="stmt-content" data-insert-var="{$订单编号}">+ 插入 {$订单编号}</button>
                <button type="button" class="btn btn-sm" data-insert-target="stmt-content" data-insert-var="{$发货确认链接}">+ 插入 {$发货确认链接}</button>
              </span>
            </label>
            <textarea class="field-area" id="stmt-content">${esc(stmt.content)}</textarea>
          </div>
          <div style="margin-top:10px;display:flex;justify-content:flex-end">
            <button class="btn btn-primary" id="btn-save-global-stmt" data-platform="${platKey}">保存${isTaobao ? '淘宝' : '闲鱼'}全局发货声明</button>
          </div>
        </div>

        <div class="toolbar"><span>将可重复使用的声明保存在模板库，再为商品选择。</span>
          <button class="btn" data-nav="library:templates:statement">管理发货声明模板</button></div>
      `;
    }

    const rules = state.kami.consignRules.filter(r => {
      if (sub === 'taobao-list') return r.platform === 'taobao';
      if (sub === 'xianyu-list') return (r.platform || 'xianyu') === 'xianyu';
      return matchPlatformScope(r.platform);
    });

    const contentModeLabel = m => ({ kind: '卡种发卡', group: '组合发卡', text: '固定文本/网盘', api: '自定义API', none: '仅改状态' }[m] || '卡种发卡');
    const deliveryModeLabel = m => ({ virtual_and_im: '自动发货+聊天发卡', manual_and_im: '手动确认+聊天发卡', im_only: '仅聊天窗口发卡', status_only: '仅修改发货状态' }[m] || '自动发货+聊天发卡');

    return `
      <div class="toolbar">
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-consign-rule" data-platform="${platKey}">+ 新增三段式发货设置</button>
          <button class="btn" id="btn-page-edit-consign" data-platform="${platKey}">进入完整页内编辑器</button>
          <button class="btn" id="btn-sync-postscript-all" data-platform="${platKey}">一键同步发货附言</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">${isTaobao ? '淘宝' : '闲鱼'}发货规则</div>
          <span class="badge gray">${rules.length} 条规则</span>
        </div>
        ${rules.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">暂无自动发货设置</div>
            <div class="empty-desc">新增规则后，可分别设置付款发货、收货赠礼和好评赠礼。</div>
          </div>
        ` : `
          <div class="consign-list-frame">
            <table class="data-table consign-table" role="table" aria-label="${isTaobao ? '淘宝' : '闲鱼'}发货规则">
              <colgroup><col><col><col><col><col><col></colgroup>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">规则与商品</th>
                  <th scope="col" role="columnheader">发货方式</th>
                  <th scope="col" role="columnheader">阶段开关</th>
                  <th scope="col" role="columnheader">模板与声明</th>
                  <th scope="col" role="columnheader">触发统计</th>
                  <th scope="col" role="columnheader">操作</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                ${rules.map(r => {
                  const product = state.sales.products.find(p => p.id === r.productId);
                  const mode = r.contentMode || r.targetType;
                  const targetName = (mode === 'group' ? state.kami.groups : state.kami.kinds).find(k => k.id === r.targetId)?.name;
                  const tpl = r.templateId === 'RANDOM' ? '随机模板池' : state.kami.templates.find(t => t.id === r.templateId)?.name || '默认发货模板';
                  const stObj = (state.kami.statementList || []).find(st => st.id === r.statementId && st.enabled !== false);
                  const globalStmt = state.kami.statements?.[r.platform === 'taobao' ? 'taobao' : 'xianyu'];
                  const globalContent = globalStmt?.enabled && (globalStmt.effectType !== 'selected' || r.statementEnabled) ? globalStmt.content : '';
                  const statementContent = r.statementEnabled === false ? '' : r.statement || stObj?.content || globalContent;
                  const statement = !statementContent ? '未启用' : r.statement ? '自定义声明' : stObj?.title || '全局声明';
                  const stages = [
                    ['paid', '付款发货', r.paidEnabled !== false],
                    ['receive', '收货赠礼', Boolean(r.receiveGiftEnabled)],
                    ['rate', '好评赠礼', Boolean(r.rateGiftEnabled)]
                  ];
                  const giftContent = (type, id, text) => text ||
                    (type === 'group' ? state.kami.groups : state.kami.kinds).find(k => k.id === id)?.name || '未指定';
                  const details = [
                    ['发货内容', mode === 'text' ? r.fixedText : ['kind', 'group'].includes(mode) ? targetName : ''],
                    ['收货赠礼', r.receiveGiftEnabled && giftContent(r.receiveGiftType, r.receiveGiftTargetId, r.receiveGiftText)],
                    ['好评赠礼', r.rateGiftEnabled && giftContent(r.rateGiftType, r.rateGiftTargetId, r.rateGiftText)],
                    ['声明正文', statementContent],
                    ['附言', r.postscript]
                  ].filter(([, value]) => Boolean(value));
                  const id = esc(r.id);
                  return `
                    <tr role="row" class="consign-row">
                      <td role="cell" class="consign-identity">
                        <span class="badge ${r.platform === 'taobao' ? 'orange' : 'yellow'}">${r.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <strong class="consign-rule-name">${esc(r.name)}</strong>
                        <div class="cell-meta">${esc(product?.title || (r.productId ? '关联商品不在列表中' : '全店通用规则'))}</div>
                      </td>
                      <td role="cell" class="consign-mode">
                        <span class="consign-mobile-label">发货方式</span>
                        <span class="badge blue">${esc(contentModeLabel(mode))}</span>
                        <div class="cell-meta">${esc(deliveryModeLabel(r.deliveryMode))}</div>
                      </td>
                      <td role="cell" class="consign-stages">
                        <span class="consign-mobile-label">阶段开关</span>
                        <div class="consign-stage-list">
                          ${stages.map(([key, label, enabled]) => `
                            <button type="button" class="consign-stage-button" data-action="consign-stage-toggle" data-id="${id}" data-stage="${key}" aria-label="${label}" aria-pressed="${enabled}">
                              <span>${label}</span><span class="consign-stage-state">${enabled ? '开' : '关'}</span>
                            </button>
                          `).join('')}
                        </div>
                      </td>
                      <td role="cell" class="consign-config">
                        <span class="consign-mobile-label">模板与声明</span>
                        <dl class="consign-config-summary">
                          <div><dt>模板</dt><dd>${esc(tpl)}</dd></div>
                          <div><dt>声明</dt><dd>${esc(statement)}</dd></div>
                        </dl>
                        ${r.requireBuyerConfirmation && statementContent ? '<div class="cell-meta">买家确认后发货</div>' : ''}
                        ${details.length ? `<details class="cell-details consign-content-details" data-consign-details="${id}">
                          <summary>查看配置明细</summary>
                          <dl>${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
                        </details>` : ''}
                      </td>
                      <td role="cell" class="consign-counts">
                        <span class="consign-mobile-label">触发统计</span>
                        <dl>
                          <div><dt>发货</dt><dd>${esc(r.hitCount || 0)}</dd></div>
                          <div><dt>赠礼</dt><dd>${Number(r.receiveGiftCount || 0) + Number(r.rateGiftCount || 0)}</dd></div>
                        </dl>
                      </td>
                      <td role="cell" class="consign-actions">
                        <button type="button" class="btn btn-sm" data-action="edit-consign" data-id="${id}">编辑配置</button>
                        <div class="consign-secondary-actions">
                          <button type="button" class="link-btn" data-action="kami.consign.copy" data-id="${id}">复制</button>
                          <button type="button" class="link-btn danger" data-action="kami.consign.delete" data-id="${id}">删除</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }


  // ==================== 卡密仓库 4：组合卡种 (groups: list / create) ====================
  function renderGroups() {
    const sub = state.meta.activeSubView || 'list';
    const list = state.kami.groups;

    if (sub === 'create') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">创建组合卡种（多卡种 N+M 捆绑自动发货）</div>
            <button class="btn btn-sm" data-sub-nav="list">返回组合列表</button>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>组合名称（必填）</label>
              <input class="field-input" id="m-grp-name" placeholder="例如：主卡种 + 赠品福利包" />
            </div>
            <div class="form-row">
              <label>组合发放模式</label>
              <select class="field-select" id="m-grp-type">
                <option value="normal">按固定配比打包发放全部子卡种</option>
                <option value="by_qty">按买家购买数量阶梯匹配子卡种</option>
              </select>
            </div>
            <div class="form-row">
              <label>子卡种 1 与单次发放张数</label>
              <div style="display:flex;gap:8px">
                <select class="field-select" id="m-grp-k1" style="flex:1">
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
                <input class="field-input" id="m-grp-c1" type="number" min="1" value="1" style="width:90px" />
              </div>
            </div>
            <div class="form-row">
              <label>子卡种 2 与单次发放张数</label>
              <div style="display:flex;gap:8px">
                <select class="field-select" id="m-grp-k2" style="flex:1">
                  ${state.kami.kinds.map((k, idx) => `<option value="${k.id}" ${idx === 1 ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                </select>
                <input class="field-input" id="m-grp-c2" type="number" min="1" value="1" style="width:90px" />
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" data-sub-nav="list">取消</button>
            <button class="btn btn-primary" id="modal-submit-group">保存组合卡种</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="toolbar">
        <div class="filter-group">
          <strong>组合卡种管理（多卡种 N+M 捆绑自动发货）</strong>
        </div>
        <div class="filter-group">
          <button class="btn" data-sub-nav="create">页内创建组合</button>
          <button class="btn btn-primary" id="btn-new-group">+ 创建组合卡种</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>组合编号</th><th>组合名称</th><th>组合模式</th><th>包含子卡种与配比</th><th>累计发放次数</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无组合卡种，点击右上角「+ 创建组合卡种」可将主卡种与赠品卡种打包一次发放</td></tr>` : list.map(g => {
              const desc = (g.items || []).map(it => {
                const k = state.kami.kinds.find(x => x.id === it.kindId);
                return `${k ? k.name : it.kindId} × ${it.count}`;
              }).join(' ＋ ');
              return `
                <tr>
                  <td class="mono">${esc(g.id)}</td>
                  <td><strong>${esc(g.name)}</strong></td>
                  <td><span class="badge blue">${g.groupType === 'by_qty' ? '按数量阶梯' : '固定打包'}</span></td>
                  <td>${esc(desc)}</td>
                  <td class="mono">${g.dispatchedCount || 0} 次</td>
                  <td><span class="badge ${g.enabled ? 'green' : 'gray'}">${g.enabled ? '已启用' : '已停用'}</span></td>
                  <td>
                    <button class="link-btn" data-action="kami.group.toggle" data-id="${g.id}">${g.enabled ? '停用' : '启用'}</button>
                    <button class="link-btn danger" data-action="kami.group.delete" data-id="${g.id}">删除</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  // ==================== 卡密仓库 5：通用模板 (templates) ====================
  function renderStatementLibrary() {
    const stmtList = state.kami.statementList || [];
    const editingStmt = stmtList.find(s => s.id === editingStmtId) || {};
    return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">发货声明模板</div>
          </div>
          <div style="background:var(--subtle);padding:14px;border-radius:8px;margin-bottom:14px;border:1px solid var(--line)">
            <div class="form-grid-2">
              <div class="form-row">
                <label for="lib-stmt-title">${editingStmt.id ? '编辑声明标题' : '新增发货声明标题'}</label>
                <input class="field-input" id="lib-stmt-title" value="${esc(editingStmt.title || '')}" placeholder="例如：游戏点卡防刷单免责声明 / 网盘课程发货声明" />
              </div>
              <div class="form-row">
                <label>适用平台与发送位置</label>
                <div class="template-form-options">
                  <select class="field-select" id="lib-stmt-platform" aria-label="适用平台">
                    <option value="all" ${!editingStmt.platform || editingStmt.platform === 'all' ? 'selected' : ''}>两平台通用</option>
                    <option value="xianyu" ${editingStmt.platform === 'xianyu' ? 'selected' : ''}>闲鱼专属</option>
                    <option value="taobao" ${editingStmt.platform === 'taobao' ? 'selected' : ''}>淘宝专属</option>
                  </select>
                  <select class="field-select" id="lib-stmt-position" aria-label="发送位置">
                    <option value="bottom" ${editingStmt.position !== 'top' ? 'selected' : ''}>在发货消息之后发送</option>
                    <option value="top" ${editingStmt.position === 'top' ? 'selected' : ''}>在发货消息之前发送</option>
                  </select>
                </div>
              </div>
            </div>
            <div class="form-row">
              <div class="template-variable-label">
                <label for="lib-stmt-content">发货声明正文内容</label>
                <span class="template-variable-list">
                  <button type="button" class="btn btn-sm" id="btn-fill-library-default-stmt">填入默认声明文案</button>
                  <button type="button" class="btn btn-sm" data-insert-target="lib-stmt-content" data-insert-var="{$订单编号}">+ {$订单编号}</button>
                  <button type="button" class="btn btn-sm" data-insert-target="lib-stmt-content" data-insert-var="{$发货确认链接}">+ {$发货确认链接}</button>
                </span>
              </div>
              <textarea class="field-area" id="lib-stmt-content" placeholder="输入发货声明文案...">${esc(editingStmt.content || DEFAULT_STMT_TEXT)}</textarea>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              ${editingStmt.id ? '<button type="button" class="btn" id="btn-cancel-edit-stmt">取消编辑</button>' : ''}
              <button type="button" class="btn btn-primary" id="btn-add-stmt-item">${editingStmt.id ? '保存声明修改' : '+ 添加发货声明'}</button>
            </div>
          </div>

          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead>
              <tr>
                <th>编号</th>
                <th>声明标题</th>
                <th>适用平台</th>
                <th>发送位置</th>
                <th>声明内容预览</th>
                <th>默认状态</th>
                <th>启用状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${stmtList.length === 0 ? `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:20px">暂无发货声明模板，可在上方添加</td></tr>` : stmtList.map(st => `
                <tr>
                  <td class="mono">${esc(st.id)}</td>
                  <td><strong>${esc(st.title)}</strong></td>
                  <td><span class="badge ${st.platform === 'taobao' ? 'orange' : st.platform === 'xianyu' ? 'yellow' : 'blue'}">${st.platform === 'taobao' ? '淘宝' : st.platform === 'xianyu' ? '闲鱼' : '通用'}</span></td>
                  <td>${st.position === 'top' ? '发货消息前' : '发货消息后'}</td>
                  <td style="max-width:320px;font-size:12px;color:#555">${esc(st.content)}</td>
                  <td>
                    ${st.platform === 'all' ? '按平台应用' : st.isDefault ? '<span class="badge yellow">默认声明</span>' : `<button class="link-btn" data-action="kami.statement.setDefault" data-id="${st.id}">设为默认</button>`}
                  </td>
                  <td>
                    <span class="badge ${st.enabled !== false ? 'green' : 'gray'}">${st.enabled !== false ? '已启用' : '已停用'}</span>
                  </td>
                  <td>
                    <button class="link-btn" data-action="edit-stmt-item" data-id="${st.id}">编辑</button>
                    <button class="link-btn" data-action="kami.statement.toggle" data-id="${st.id}">${st.enabled !== false ? '停用' : '启用'}</button>
                    <button class="link-btn danger" data-action="kami.statement.delete" data-id="${st.id}">删除</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          </div>
        </div>
    `;
  }


  const TEMPLATE_TYPES = {
    message: ['发货内容模板', '可编排卡密、网盘口令等发货文案，在商品「发货设置」的付款、收货和好评阶段选择。'],
    reply: ['自动回复模板', '保存文案即可复用。在商品「智能回复」中选择模板，再设置触发条件。'],
    description: ['商品详情模板', '保存后，可在商品「其他模板」中生成详情草稿。'],
    shipping: ['运费说明模板', '保存后，可在商品「其他模板」中引用。'],
    autorate: ['自动回评模板', '保存后，可为商品指定本地回评文案。平台自动提交回评暂未接入。']
  };
  const currentTemplateType = () => {
    const sub = state.meta.activeSubView;
    return Object.prototype.hasOwnProperty.call(TEMPLATE_TYPES, sub) ? sub : 'message';
  };

  function renderFreightLibrary() {
    const templates = state.sales.freightTemplates || [];
    const edited = templates.find(t => t.id === editingFreightId);
    return `<div class="panel">
      <div class="panel-header"><div class="panel-title">${edited ? '编辑计费模板' : '新建运费计费模板'}</div></div>
      <p class="field-note">记录工作台中的运费金额和说明。平台商品运费以平台设置为准。</p>
      <form id="freight-form">
        <div class="form-grid-2">
          <div class="form-row"><label for="ft-name">模板名称</label><input class="field-input" id="ft-name" required maxlength="80" value="${esc(edited?.name || '')}"></div>
          <div class="form-row"><label for="ft-fee">运费金额（元）</label><input class="field-input" id="ft-fee" type="number" required min="0" step="0.01" value="${esc(edited?.fee ?? 0)}"></div>
        </div>
        <div class="form-row"><label for="ft-remark">运费说明</label><input class="field-input" id="ft-remark" value="${esc(edited?.remark || '')}"></div>
        <div class="template-form-actions">${edited ? '<button type="button" class="btn" id="btn-cancel-freight">取消编辑</button>' : ''}
          <button type="submit" class="btn btn-primary" id="btn-save-freight">保存运费模板</button>
        </div>
      </form>
    </div>
    ${templates.length ? `<div class="panel"><div class="panel-header"><div class="panel-title">已保存计费模板</div></div>
      <div class="table-wrap" tabindex="0" role="region" aria-label="运费计费模板">
        <table class="data-table"><thead><tr><th>名称</th><th>运费</th><th>说明</th><th>操作</th></tr></thead>
          <tbody>${templates.map(t => `<tr><td><strong>${esc(t.name)}</strong></td><td>¥${Number(t.fee).toFixed(2)}</td><td>${esc(t.remark)}</td>
            <td><button class="link-btn" data-action="edit-freight" data-id="${esc(t.id)}">编辑</button>
              <button class="link-btn danger" data-action="order.freight.delete" data-id="${esc(t.id)}">删除</button></td></tr>`).join('')}</tbody>
        </table>
      </div>
    </div>` : ''}`;
  }

  function renderTemplates() {
    const sub = state.meta.activeSubView;
    if (sub === 'statement') return renderStatementLibrary();
    const type = currentTemplateType();
    const delivery = type === 'message';
    const [title, help] = TEMPLATE_TYPES[type];
    const list = state.kami.templates.filter(t => delivery ? Engine.isDeliveryTemplate(t) : t.type === type);
    const editing = list.find(t => t.id === editingTemplateId);
    const rules = state.common.autoReplies.filter(r => r.reply?.trim());
    const insert = ['订单编号', '商品标题', '实付金额', '购买数量', '卡密信息', '发货附言', '分段符', '换行符'];
    return `
      ${type === 'shipping' ? renderFreightLibrary() : ''}
      <div class="panel">
        <div class="panel-header"><div class="panel-title">${editing ? '编辑' : '新建'}${title}</div>
          ${delivery ? '<button class="btn btn-sm" id="btn-import-preset-templates">导入标准模板</button>' : ''}</div>
        <p class="field-note">${help}</p>
        <form id="template-editor">
          <div class="form-row"><label for="page-tpl-name">模板名称</label>
            <input class="field-input" id="page-tpl-name" required maxlength="80" placeholder="填写便于在商品中查找的名称" value="${esc(editing?.name || '')}"></div>
          ${type === 'reply' && rules.length && !editing ? `<div class="form-row"><label for="page-tpl-reuse">从已有自动回复规则复制</label>
            <select class="field-select" id="page-tpl-reuse"><option value="">直接填写文案</option>
              ${rules.map(r => `<option value="${esc(r.id)}">${esc(r.keyword || '任意消息')}</option>`).join('')}</select></div>` : ''}
          <div class="form-row"><label for="page-tpl-content">模板内容</label>
            ${delivery ? `<div class="template-variable-list">${insert.map(v => `<button type="button" class="btn btn-sm" data-insert-target="page-tpl-content" data-insert-var="{$${v}}">＋${v}</button>`).join('')}</div>` : ''}
            <textarea class="field-area" id="page-tpl-content" required>${esc(editing?.content || '')}</textarea></div>
          ${delivery ? `<label class="inline-check"><input type="checkbox" id="page-tpl-random" ${editing?.joinRandom ? 'checked' : ''}> 加入发货随机模板池</label>` : ''}
          <div class="template-form-actions">
            ${editing ? '<button type="button" class="btn" id="btn-cancel-page-tpl">取消编辑</button>' : ''}
            <button type="submit" class="btn btn-primary" id="btn-save-page-tpl">${editing ? '保存修改' : '保存模板'}</button>
          </div>
        </form>
      </div>
      <div class="panel"><div class="panel-header"><div class="panel-title">已保存 · ${list.length} 个</div></div>
        ${list.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="已保存模板">
          <table class="data-table template-table"><thead><tr><th>模板名称</th><th>内容预览</th><th>状态</th><th>操作</th></tr></thead><tbody>
            ${list.map(t => `<tr>
              <td><strong>${esc(t.name)}</strong>${delivery && t.isDefault ? '<div class="cell-meta">默认模板</div>' : ''}</td>
              <td>${detailCell(t.content, '查看内容')}</td>
              <td><span class="badge ${t.enabled === false ? 'gray' : 'green'}">${t.enabled === false ? '已停用' : '已启用'}</span>
                ${delivery && t.joinRandom ? '<div class="cell-meta">已加入随机池</div>' : ''}</td>
              <td><div class="table-actions">
                <button class="link-btn" data-action="edit-template" data-id="${esc(t.id)}">编辑</button>
                <button class="link-btn" data-action="kami.template.copy" data-id="${esc(t.id)}">复制</button>
                <button class="link-btn" data-action="kami.template.toggle" data-id="${esc(t.id)}">${t.enabled === false ? '启用' : '停用'}</button>
                ${delivery && !t.isDefault ? `<button class="link-btn" data-action="kami.template.setDefault" data-id="${esc(t.id)}">设为默认</button>` : ''}
                <button class="link-btn danger" data-action="kami.template.delete" data-id="${esc(t.id)}">删除</button>
              </div></td>
            </tr>`).join('')}
          </tbody></table></div>` : '<div class="empty-box"><div class="empty-title">还没有模板</div><div class="empty-desc">用上方表单保存第一个模板。</div></div>'}
      </div>
    `;
  }

  // ==================== 卡密仓库 6：发货记录 (records) ====================
  function renderRecords() {
    const sub = state.meta.activeSubView || 'all';
    const list = state.kami.records.filter(r => sub === 'all' || r.stage === sub);
    return `
      <div class="toolbar">
        <button class="btn" id="btn-export-records-csv">导出发货流水CSV</button>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table records-table">
          <colgroup><col class="col-identifier"><col class="col-state"><col class="col-title"><col class="col-delivery"><col class="col-note"><col class="col-actions"></colgroup>
          <thead><tr><th>订单 / 流水</th><th>阶段 / 结果</th><th>商品 / 买家</th><th>发货内容 / 卡种</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">暂无发货记录</td></tr>` : list.map(r => `
              <tr>
                <td><div class="mono">${esc(r.orderNo || '—')}</div><div class="cell-meta">${esc(r.id)}</div></td>
                <td><span class="badge ${r.status === 'failed' ? 'red' : r.status === 'sending' ? 'gray' : 'green'}">${esc(r.trigger || '发货')}</span>
                  ${r.status === 'failed' || r.status === 'sending' ? '<div class="cell-meta">平台未确认</div>' : ''}</td>
                <td><strong>${esc(r.productTitle || '—')}</strong><div class="cell-meta">${esc(r.buyerNick)}</div></td>
                <td>${detailCell(r.cardSummary, '查看发货内容')}<div class="cell-meta">${esc(r.kindName)}</div></td>
                <td><div>${esc(r.createdAt)}</div><div class="cell-meta">${Number(r.latencyMs || 0)} ms</div></td>
                <td>
                  ${r.returnedToStock ? '<span class="badge gray">已退回库</span>' : `<button class="link-btn" data-action="kami.record.returnToKind" data-id="${r.id}">退卡回库</button>`}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  // ==================== 卡密仓库 7：回收站 (recycle) ====================
  function renderRecycle() {
    const list = state.kami.recycle;
    return `
      <div class="toolbar">
        <div class="filter-group">
          <strong>卡密回收站（共 ${list.length} 张可恢复卡密）</strong>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-recycle-restore-all">一键全部还原回库</button>
          <button class="btn btn-danger" id="btn-recycle-clear-all">一键清空回收站</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>编号</th><th>原卡种</th><th>卡号</th><th>卡密</th><th>回收原因</th><th>回收时间</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">回收站为空</td></tr>` : list.map(r => {
              const kind = state.kami.kinds.find(k => k.id === r.kindId);
              return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td>${esc(kind ? kind.name : r.kindId)}</td>
                  <td class="mono">${esc(r.cardNo)}</td>
                  <td class="mono">${esc(r.cardPwd)}</td>
                  <td>${esc(r.reason)}</td>
                  <td style="font-size:12px;color:var(--muted)">${esc(r.deletedAt)}</td>
                  <td>
                    <button class="link-btn" data-action="kami.recycle.restore" data-id="${r.id}">还原回库</button>
                    <button class="link-btn danger" data-action="kami.recycle.deletePermanent" data-id="${r.id}">彻底删除</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  // ==================== 常用功能与系统配置全套视图 ====================
  function renderAutoReply() {
    const sub = state.meta.activeSubView || 'list';
    const effScene = ['consult', 'unpaid', 'received', 'aftersale'].includes(sub) ? sub : autoReplySceneFilter;
    const list = state.common.autoReplies.filter(r => effScene === 'ALL' || (r.scene || 'consult') === effScene);
    const sceneLabel = s => ({ ALL: '所有场景', consult: '售前咨询', unpaid: '拍下未付款催付', received: '确认收货关怀', aftersale: '售后安抚' }[s] || '售前咨询');
    const replyConfigured = state.common.automation.replyLiveConfigured || state.sales.products.some(p =>
      p.platform !== 'taobao' && (p.smartReply?.bargainTemplateId || p.smartReply?.offlineTemplateId));
    const replyEnabled = replyConfigured && state.common.automation.autoReplyEnabled !== false;

    return `
      <div class="toolbar">
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-autoreply">+ 新增自动回复规则</button>
          <button class="btn" id="btn-import-preset-autoreply">一键导入标准客服词库</button>
          <button class="btn" data-nav="library:templates:reply">管理回复模板</button>
          <button class="btn" data-nav="common:automation:tasks">自动回复开关</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">测试回复规则</div>
          <span class="badge ${replyEnabled && state.sales.shops.some(s => s.imConnected) ? 'green' : 'gray'}">${state.common.automation.autoReplyEnabled === false ? '自动回复总开关已关闭' : !replyConfigured ? '尚未配置自动回复' : state.sales.shops.some(s => s.imConnected) ? '闲鱼消息已连接' : '闲鱼消息未连接'}</span>
        </div>
        <div style="display:flex;gap:10px;align-items:center">
          <select class="field-select" id="ar-test-scene" style="width:140px">
            <option value="consult" ${autoReplyTestScene === 'consult' ? 'selected' : ''}>售前咨询场景</option>
            <option value="unpaid" ${autoReplyTestScene === 'unpaid' ? 'selected' : ''}>未付款催付</option>
            <option value="received" ${autoReplyTestScene === 'received' ? 'selected' : ''}>收货关怀</option>
            <option value="aftersale" ${autoReplyTestScene === 'aftersale' ? 'selected' : ''}>售后场景</option>
          </select>
          <input class="field-input" id="ar-test-input" placeholder="输入买家咨询语句（例如：老板在吗，拍下秒发吗？）..." value="${esc(autoReplyTestInput)}" style="flex:1" />
          <button class="btn btn-primary" id="btn-test-autoreply">测试匹配回复</button>
        </div>
        ${autoReplyTestResult ? `
          <div style="margin-top:10px;padding:10px 14px;border-radius:6px;background:${autoReplyTestResult.matched ? '#eafaf1' : '#fff4e5'}">
            ${autoReplyTestResult.matched
              ? `<strong>命中词条 [${esc(autoReplyTestResult.keyword)}]：</strong> ${esc(autoReplyTestResult.reply)}`
              : '未命中任何关键词规则，建议点击「一键导入标准客服词库」补充常用问答。'}
          </div>
        ` : ''}
      </div>

      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>场景</th><th>匹配方式</th><th>触发关键词（|分隔多词）</th><th>自动回复话术内容</th><th>命中次数</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无自动回复规则，点击「一键导入标准客服词库」即可快速启用</td></tr>` : list.map(r => `
              <tr>
                <td><span class="badge blue">${esc(sceneLabel(r.scene))}</span></td>
                <td>${r.matchType === 'any' ? '任意消息' : r.matchType === 'exact' ? '精准匹配' : r.matchType === 'regex' ? '正则匹配' : '包含关键词'}</td>
                <td><strong>${esc(r.keyword)}</strong></td>
                <td style="max-width:340px">${esc(r.reply)}</td>
                <td class="mono">${r.hitCount || 0}</td>
                <td><span class="badge ${r.enabled ? 'green' : 'gray'}">${r.enabled ? '已启用' : '已停用'}</span></td>
                <td>
                  <button class="link-btn" data-action="common.autoreply.toggle" data-id="${r.id}">${r.enabled ? '停用' : '启用'}</button>
                  <button class="link-btn danger" data-action="common.autoreply.delete" data-id="${r.id}">删除</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  function renderBuyLimit() {
    const sub = state.meta.activeSubView || 'list';
    const list = state.common.buyLimits;

    if (sub === 'create') {
      return `
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">新增商品限购防刷规则</div>
            <button class="btn btn-sm" data-sub-nav="list">返回限购列表</button>
          </div>
          <div class="form-grid-2">
            <div class="form-row">
              <label>受保护商品（留空则对全店商品生效）</label>
              <select class="field-select" id="m-bl-productId">
                <option value="">-- 全店全部商品通用限购 --</option>
                ${state.sales.products.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>限购统计维度</label>
              <select class="field-select" id="m-bl-limitType">
                <option value="quantity">按累计购买件数限制</option>
                <option value="times">按累计下单次数限制</option>
              </select>
            </div>
            <div class="form-row">
              <label>统计周期</label>
              <div style="display:flex;gap:8px">
                <input class="field-input" id="m-bl-days" type="number" value="7" style="flex:1" />
                <select class="field-select" id="m-bl-unit" style="width:110px">
                  <option value="day">天内</option>
                  <option value="hour">小时内</option>
                  <option value="minute">分钟内</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>最大允许购买上限</label>
              <input class="field-input" id="m-bl-max" type="number" value="1" />
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" data-sub-nav="list">取消</button>
            <button class="btn btn-primary" id="modal-submit-buylimit">保存限购规则</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="toolbar">
        <div class="filter-group"><strong>恶意拍单限购防刷策略</strong></div>
        <div class="filter-group">
          <button class="btn" data-sub-nav="create">页内新增限购</button>
          <button class="btn btn-primary" id="btn-new-buylimit">+ 新增商品限购规则</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>规则ID</th><th>受保护商品</th><th>统计周期</th><th>最大允许上限</th><th>已拦截恶意单</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无限购规则</td></tr>` : list.map(r => {
              const prod = state.sales.products.find(p => p.id === r.productId);
              const unitTxt = r.periodUnit === 'hour' ? '小时' : r.periodUnit === 'minute' ? '分钟' : '天';
              return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td><strong>${esc(prod ? prod.title : '全店通用商品')}</strong></td>
                  <td>${r.periodValue || r.periodDays || 7} ${unitTxt}内</td>
                  <td>最多 <strong>${r.maxQuantity}</strong> ${r.limitType === 'times' ? '次' : '件'}</td>
                  <td class="mono">${r.interceptedCount || 0} 单</td>
                  <td><span class="badge ${r.enabled ? 'green' : 'gray'}">${r.enabled ? '生效中' : '已暂停'}</span></td>
                  <td>
                    <button class="link-btn" data-action="common.buylimit.toggle" data-id="${r.id}">${r.enabled ? '暂停' : '启用'}</button>
                    <button class="link-btn danger" data-action="common.buylimit.delete" data-id="${r.id}">删除</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  function renderWorryFree() {
    const sub = state.meta.activeSubView || 'config';
    const list = state.sales.products.filter(p => p.platform !== 'taobao' && p.online);
    return `
      <div class="panel">
        <div class="panel-header"><div class="panel-title">闲鱼无忧卖</div><span class="badge gray">平台报名未接入</span></div>
        <p class="field-note">报名、退出和资格以闲鱼 App 的无忧卖页面为准。此处不会把本地设置当作平台报名结果。</p>
        ${sub === 'products' ? `<div class="table-wrap" tabindex="0" role="region" aria-label="闲鱼在售商品">
          <table class="data-table"><thead><tr><th>商品</th><th>平台编号</th><th>无忧卖状态</th></tr></thead><tbody>
          ${list.length ? list.map(p => `<tr><td>${esc(p.title)}</td><td class="mono">${esc(p.xianyuItemId || '—')}</td><td>待平台核实</td></tr>`).join('') : '<tr><td colspan="3">暂无闲鱼在售商品</td></tr>'}</tbody></table></div>` : ''}
      </div>`;
  }

  function renderBlacklist() {
    const sub = state.meta.activeSubView || 'list';
    const list = state.common.blacklist;

    if (sub === 'intercepted') {
      const blockedOrders = state.sales.orders.filter(o => o.status === 'blocked');
      return `
        <div class="panel">
          <div class="panel-header"><div class="panel-title">黑名单与限购实时拦截订单日志</div></div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
          <table class="data-table">
            <thead><tr><th>订单号</th><th>被拦截买家</th><th>商品金额</th><th>拦截原因</th><th>时间</th></tr></thead>
            <tbody>
              ${blockedOrders.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px">暂无风控拦截订单记录</td></tr>` : blockedOrders.map(o => `
                <tr>
                  <td class="mono">${esc(o.orderNo)}</td>
                  <td><strong>${esc(o.buyerNick)}</strong></td>
                  <td class="price-red">¥${Number(o.amount || 0).toFixed(2)}</td>
                  <td><span class="badge red">${esc(o.sellerRemark || '命中风控拦截')}</span></td>
                  <td style="font-size:12px;color:var(--muted)">${esc(o.createdAt)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          </div>
        </div>
      `;
    }

    return `
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-new-blacklist">+ 添加黑名单买家</button>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>编号</th><th>风险买家昵称</th><th>拦截处理方式</th><th>拉黑原因</th><th>累计拦截次数</th><th>添加时间</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">暂无黑名单记录</td></tr>` : list.map(b => `
              <tr>
                <td class="mono">${esc(b.id)}</td>
                <td><strong>${esc(b.buyerNick)}</strong></td>
                <td><span class="badge red">${b.handleMode === 'manual_ship' ? '转手动发货' : b.handleMode === 'warn_only' ? '仅预警' : '自动阻断发卡'}</span></td>
                <td>${esc(b.reason)}</td>
                <td class="mono">${b.interceptedCount || 0} 次</td>
                <td style="font-size:12px;color:var(--muted)">${esc(b.createdAt)}</td>
                <td><button class="link-btn danger" data-action="common.blacklist.delete" data-id="${b.id}">移除黑名单</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  function renderForms() {
    const forms = state.common.forms || [];
    return `
      <div class="toolbar">
        <div class="filter-group"><strong>报表导出与导入中心</strong></div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-export-orders-csv-inline">导出订单报表 (CSV)</button>
          <button class="btn" id="btn-export-records-csv">导出发货流水报表 (CSV)</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>任务编号</th><th>类型</th><th>报表模块</th><th>文件名</th><th>记录条数</th><th>状态</th><th>时间</th></tr></thead>
          <tbody>
            ${forms.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">点击上方导出按钮即可生成 CSV 报表并在此记录历史</td></tr>` : forms.map(f => `
              <tr>
                <td class="mono">${esc(f.id)}</td>
                <td><span class="badge blue">${f.direction === 'import' ? '导入' : '导出'}</span></td>
                <td><strong>${esc(f.module)}</strong></td>
                <td class="mono">${esc(f.fileName)}</td>
                <td>${f.count} 条</td>
                <td><span class="badge green">已完成</span></td>
                <td style="font-size:12px;color:var(--muted)">${esc(f.createdAt)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  function renderAutomation() {
    const a = state.common.automation;
    return `
      <div class="panel">
        <div class="panel-header"><div class="panel-title">运行计划</div><button class="btn" data-action="common.automation.polishNow">立即完成店铺一键擦亮</button></div>
        <div class="form-grid-2">
          <div class="form-row"><label for="auto-polish-time">每日擦亮时间（北京时间）</label><input class="field-input" type="time" id="auto-polish-time" value="${esc(a.autoPolishCron || '09:00')}" /></div>
          <div class="form-row"><label for="auto-reply-cooldown">同一会话回复间隔（秒）</label><input class="field-input" type="number" id="auto-reply-cooldown" min="0" max="3600" value="${Number(a.autoReplyCooldownSec ?? 3)}" /></div>
        </div>
        <div class="task-checks">
          <label class="inline-check"><input type="checkbox" id="auto-polish-enabled" ${a.autoPolishConfigured && a.autoPolishEnabled ? 'checked' : ''}/> 每日定时擦亮</label>
          <label class="inline-check"><input type="checkbox" id="auto-reply-enabled" ${a.autoReplyEnabled !== false ? 'checked' : ''}/> 闲鱼自动回复总开关</label>
          <label class="inline-check"><input type="checkbox" id="shop-reply-rules-enabled" ${a.replyLiveConfigured ? 'checked' : ''}/> 使用店铺级回复规则</label>
          <label class="inline-check"><input type="checkbox" id="auto-restock-enabled" ${a.platformRestockEnabled ? 'checked' : ''}/> 售罄后按可用卡密补货</label>
        </div>
        <p class="field-note">任务在应用打开且店铺授权有效时运行。自动退款、自动回评和重发新商品暂未接入平台。</p>
        <button class="btn btn-primary" id="btn-save-auto-runner">保存运行计划</button>
      </div>
      <div class="panel"><div class="panel-header"><div class="panel-title">最近执行结果</div></div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="任务执行记录"><table class="data-table"><thead><tr><th>任务</th><th>结果</th><th>详情</th><th>时间</th></tr></thead><tbody>
          ${(a.activity || []).length ? a.activity.map(r => `<tr><td>${esc(r.task)}</td><td><span class="badge ${r.ok ? 'green' : 'red'}">${r.ok ? '成功' : '未完成'}</span></td><td>${esc(r.detail)}</td><td>${esc(new Date(r.at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }))}</td></tr>`).join('') : '<tr><td colspan="4">暂无执行记录</td></tr>'}
        </tbody></table></div>
      </div>`;
  }

  function renderSettings() {
    const sub = state.meta.activeSubView || 'general';
    const snd = state.common.soundConfig || {};
    const sec = state.common.securityConfig || {};
    const msgCfg = state.common.orderAutoMsgConfig || {};

    if (sub === 'sound') {
      return `
        <div class="toolbar">
          <button class="btn btn-primary" id="btn-save-sound-settings">保存声音配置</button>
        </div>
        <div class="panel">
          <div class="panel-header"><div class="panel-title">系统通知与语音播报提醒设置</div></div>
          <div class="form-grid-2">
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="snd-im" ${snd.imSound !== false ? 'checked' : ''} />
              <span>买家 IM 新消息声音提醒</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="snd-order" ${snd.orderSound !== false ? 'checked' : ''} />
              <span>新订单拍下付款语音提醒</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="snd-refund" ${snd.refundSound !== false ? 'checked' : ''} />
              <span>买家发起售后退款警报音</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="snd-lowstock" ${snd.lowStockSound !== false ? 'checked' : ''} />
              <span>卡密库存低于预警值提示音</span>
            </label>
          </div>
        </div>
      `;
    }

    if (sub === 'security') {
      return `
        <div class="toolbar">
          <button class="btn btn-primary" id="btn-save-security-settings">保存安全设置</button>
        </div>
        <div class="panel">
          <div class="panel-header"><div class="panel-title">敏感操作安全锁与二级密码保护</div></div>
          <div class="form-grid-2">
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="sec-price" ${sec.verifyOnModifyPrice ? 'checked' : ''} />
              <span>修改订单金额时需验证安全密码</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="sec-refund" ${sec.verifyOnAgreeRefund ? 'checked' : ''} />
              <span>手动同意售后退款时需验证安全密码</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--subtle);border-radius:6px">
              <input type="checkbox" id="sec-viewcard" ${sec.verifyOnViewCard ? 'checked' : ''} />
              <span>批量导出/查看明文卡密时需验证安全密码</span>
            </label>
          </div>
        </div>
      `;
    }

    return `
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-save-general-settings">保存基础设置</button>
      </div>
      <div class="panel">
        <div class="panel-header"><div class="panel-title">买家确认服务</div></div>
        <div class="form-grid-2">
          <div class="form-row"><label for="confirm-relay-url">公开 HTTPS 地址</label><input class="field-input" id="confirm-relay-url" placeholder="https://confirm.example.com" value="${esc(state.common.confirmationRelay?.url || '')}" /></div>
          <div class="form-row"><label for="confirm-relay-secret">服务密钥（留空保留现有密钥）</label><input class="field-input" type="password" id="confirm-relay-secret" autocomplete="off" /></div>
        </div>
        <p class="field-note">启用买家确认的订单需要此服务。未连接时订单保留待发货。</p>
        <button class="btn" id="btn-save-confirm-relay">保存确认服务</button>
        <button class="btn" id="btn-import-confirm-relay">导入确认服务配置</button>
        <input type="file" id="confirm-relay-file" accept="application/json,.json" hidden />
      </div>
      <div class="panel">
        <div class="panel-header"><div class="panel-title">订单全生命周期买家关怀消息配置</div></div>
        <div class="form-grid-2">
          <div class="form-row">
            <label style="display:inline-flex;align-items:center;gap:6px">
              <input type="checkbox" id="msg-afterPay" ${msgCfg.afterPayEnabled ? 'checked' : ''} />
              <span>买家付款后自动发送确认问候语</span>
            </label>
            <input class="field-input" id="msg-afterPayText" value="${esc(msgCfg.afterPayMsg || '亲，已收到您的订单，系统正在为您自动配卡发货~')}" />
          </div>
          <div class="form-row">
            <label style="display:inline-flex;align-items:center;gap:6px">
              <input type="checkbox" id="msg-afterShip" ${msgCfg.afterShipEnabled !== false ? 'checked' : ''} />
              <span>自动发货后引导买家确认收货</span>
            </label>
            <input class="field-input" id="msg-afterShipText" value="${esc(msgCfg.afterShipMsg || '亲，卡密已发出，核对无误后请点击确认收货哦~')}" />
          </div>
          <div class="form-row">
            <label style="display:inline-flex;align-items:center;gap:6px">
              <input type="checkbox" id="msg-afterRcv" ${msgCfg.afterReceiveEnabled ? 'checked' : ''} />
              <span>买家确认收货后自动发送好评返礼提醒</span>
            </label>
            <input class="field-input" id="msg-afterRcvText" value="${esc(msgCfg.afterReceiveMsg || '感谢确认收货！给个五星好评还能触发自动赠礼哦~')}" />
          </div>
          <div class="form-row">
            <label style="display:inline-flex;align-items:center;gap:6px">
              <input type="checkbox" id="msg-afterRefund" ${msgCfg.afterRefundApplyEnabled !== false ? 'checked' : ''} />
              <span>买家申请售后时自动发送安抚话术</span>
            </label>
            <input class="field-input" id="msg-afterRefundText" value="${esc(msgCfg.afterRefundApplyMsg || '亲，请勿着急，客服正在核实您的订单与卡密状态~')}" />
          </div>
        </div>
      </div>
    `;
  }

  function renderLogs() {
    const records = state.kami.records.slice(0, 30);
    return `
      <div class="panel">
        <div class="panel-header"><div class="panel-title">系统实时操作与自动发卡审计日志</div></div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="数据表格">
        <table class="data-table">
          <thead><tr><th>时间</th><th>事件类型</th><th>关联订单</th><th>操作详情</th><th>耗时</th></tr></thead>
          <tbody>
            ${records.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">系统运行正常，暂无异常日志</td></tr>` : records.map(r => `
              <tr>
                <td class="mono" style="font-size:12px">${esc(r.createdAt)}</td>
                <td><span class="badge green">${esc(r.trigger)}</span></td>
                <td class="mono">${esc(r.orderNo)}</td>
                <td>向买家 [${esc(r.buyerNick)}] 发放 [${esc(r.kindName)}]</td>
                <td class="mono">${r.latencyMs || 1}ms</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `;
  }

  function templateOptions(options, current, none) {
    return `<option value="">${esc(none)}</option>
      ${current && !options.some(t => t.id === current) ? `<option value="${esc(current)}" selected>原模板已停用或删除</option>` : ''}
      ${options.map(t => `<option value="${esc(t.id)}" ${t.id === current ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`;
  }

  function renderProductReply() {
    const p = state.sales.products.find(x => x.id === editingProductId);
    if (!p || p.platform === 'taobao') return '';
    const config = p.smartReply || {};
    const options = state.kami.templates.filter(t => t.type === 'reply' && t.enabled !== false && t.content?.trim());
    const rules = state.common.autoReplies.filter(r => r.enabled && r.reply?.trim()).map(r =>
      ({ id: 'rule:' + r.id, name: '已有规则：' + (r.keyword || '任意消息').slice(0, 65) }));
    const selectReply = (id, field, label, help) => `<div class="reply-config-panel">
      <div class="form-row"><label for="${id}">${label}</label>
        <p class="field-note">${help}</p>
        <select class="field-select" id="${id}">${templateOptions([...options, ...rules], config[field], '不启用此回复')}</select>
        <p class="template-preview" id="${id}-preview" hidden></p>
      </div>`;
    const blocked = state.common.automation.autoReplyEnabled === false;
    const replyState = state.common.automation.replyStatus?.[p.shopId];
    return `<div class="modal-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="product-reply-title" class="modal-card">
        <div class="modal-head"><h3 id="product-reply-title">商品智能回复</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
        <p class="field-note">${esc(p.title)} · 仅对这个商品的闲鱼买家文字消息生效。消息回复优先，每条消息最多回复一次，并遵循已有会话回复间隔。</p>
        <form id="product-reply-form">
          <div class="form-grid-2">
            ${selectReply('reply-bargain-template', 'bargainTemplateId', '商品消息回复', '选择文案模板，再设置按关键词触发或任意消息触发。')}
              <div class="form-row"><label for="reply-bargain-mode">回复触发方式</label>
                <select class="field-select" id="reply-bargain-mode">
                  <option value="contains" ${config.matchType !== 'any' ? 'selected' : ''}>砍价关键词匹配</option>
                  <option value="any" ${config.matchType === 'any' ? 'selected' : ''}>任意消息（按模板回复）</option>
                </select>
                <p class="field-note" id="reply-bargain-mode-note">${config.matchType === 'any' ? '不检查消息中的词语，买家发送任何文字内容，都使用上方模板回复。' : '买家消息包含下方任一关键词时，使用上方模板回复。'}</p>
              </div>
              <div class="form-row"><label for="reply-bargain-keywords">砍价关键词</label>
                <textarea class="field-area" id="reply-bargain-keywords" maxlength="500" rows="2" ${config.matchType === 'any' ? 'disabled' : ''}>${esc(config.keywords ?? Engine.DEFAULT_BARGAIN_WORDS)}</textarea>
                <p class="field-note">用竖线、逗号或换行分隔。</p>
              </div>
            </div>
            ${selectReply('reply-offline-template', 'offlineTemplateId', '不在线回复', '按你设置的在线时段判断，不读取闲鱼在线状态。')}
              <div class="form-row"><label for="reply-offline-mode">离线判定</label><select class="field-select" id="reply-offline-mode">
                <option value="schedule" ${config.offlineMode !== 'always' ? 'selected' : ''}>在线时段以外</option>
                <option value="always" ${config.offlineMode === 'always' ? 'selected' : ''}>全天无人值守</option>
              </select></div>
              <div class="form-grid-2" id="reply-hours">
                <div class="form-row"><label for="reply-online-start">在线开始</label><input type="time" class="field-input" id="reply-online-start" value="${esc(config.onlineStart || '09:00')}"></div>
                <div class="form-row"><label for="reply-online-end">在线结束</label><input type="time" class="field-input" id="reply-online-end" value="${esc(config.onlineEnd || '18:00')}"></div>
              </div>
              <p class="field-note">按北京时间计算。开始晚于结束时，在线时段跨午夜。</p>
            </div>
          </div>
          <p class="field-note">保持应用运行并连接闲鱼聊天后，回复才会发送。回复间隔内的新消息会延后处理。${!p.xianyuItemId ? '此商品尚无平台商品编号，需先同步关联商品。' : ''}</p>
          <p class="field-note" role="status">该店铺最近回复状态：${esc(replyState?.detail || '保存设置后开始检查买家新消息')}。${replyState?.lastSentAt ? ` 最近成功：${esc(replyState.lastSentAt)}。` : ''}${Number.isFinite(replyState?.lastReplyLatencyMs) ? ` 最近回复耗时：${(replyState.lastReplyLatencyMs / 1000).toFixed(1)} 秒。` : ''}${replyState?.lastError ? ` 最近错误：${esc(replyState.lastError)}。` : ''}</p>
          ${blocked ? '<label class="inline-check"><input type="checkbox" id="reply-enable-live"> 同时开启闲鱼自动回复总开关</label>' : ''}
          <p class="form-error" id="product-template-error" role="alert" hidden></p>
          <div class="modal-foot">
            <button type="button" class="link-btn" data-nav="library:templates:reply">管理回复模板</button>
            <button type="submit" class="btn btn-primary">保存智能回复</button>
          </div>
        </form>
      </div></div>`;
  }

  function renderProductTemplates() {
    const p = state.sales.products.find(x => x.id === editingProductId);
    if (!p) return '';
    const values = p.templates || {};
    const choices = [
      ['descriptionId', '商品详情模板', '工作台中的商品详情草稿。'],
      ['freightId', '运费模板', '工作台中的运费参考。平台运费以平台设置为准。'],
      ['reviewId', '自动回评模板', '记录本地回评文案。平台自动提交回评暂未接入。']
    ];
    return `<div class="modal-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="product-templates-title" class="modal-card">
        <div class="modal-head"><h3 id="product-templates-title">商品模板设置</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
        <p class="field-note">${esc(p.title)} · 发货内容和声明在「发货设置」中选择。</p>
        <form id="product-templates-form">
          ${choices.map(([field, label, help]) => `<div class="form-row">
            <label for="product-template-${field}">${label}</label><p class="field-note">${help}</p>
            <select class="field-select" id="product-template-${field}">${templateOptions(getProductTemplateOptions(field), values[field], '不指定模板')}</select>
            <p class="template-preview" id="product-template-${field}-preview" hidden></p>
          </div>`).join('')}
          <p class="form-error" id="product-template-error" role="alert" hidden></p>
          <div class="modal-foot">
            <button type="button" class="link-btn" data-nav="library:templates:description">管理模板</button>
            <button type="submit" class="btn btn-primary">保存商品模板</button>
          </div>
        </form>
      </div></div>`;
  }

  function getProductTemplateOptions(field) {
    const type = { descriptionId: 'description', freightId: 'shipping', reviewId: 'autorate' }[field];
    const options = state.kami.templates.filter(t => t.type === type && t.enabled !== false);
    return field === 'freightId' ? [...(state.sales.freightTemplates || []).map(t =>
      ({ ...t, content: `¥${Number(t.fee).toFixed(2)}${t.remark ? ' · ' + t.remark : ''}` })), ...options] : options;
  }

  function renderModal() {
    if (activeModal === 'transferBind') {
      const t = state.sales.transfers.find(row => row.id === bindingTransferId);
      if (!t) return '';
      const shop = state.sales.shops.find(s => s.id === t.targetShopId);
      const choices = state.sales.products.filter(p => p.shopId === t.targetShopId && p.platform === 'xianyu' &&
        p.xianyuItemId && p.remoteSyncedAt && p.online && !p.transferDraft);
      return `<div class="modal-backdrop"><div role="dialog" aria-modal="true" aria-labelledby="transfer-bind-title" class="modal-card">
        <div class="modal-head"><h3 id="transfer-bind-title">绑定已发布的闲鱼商品</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
        <p class="field-note">请在「${esc(Engine.getShopDisplayName(shop))}」发布，再同步该店铺。请核对真实商品编号，绑定后会按草稿的发货方式处理。</p>
        <div class="form-row"><label for="tf-published-product">在售商品</label>
          <select class="field-select" id="tf-published-product"><option value="">请选择已同步商品</option>
            ${choices.map(p => `<option value="${esc(p.id)}">${esc(p.title)} · ${esc(p.xianyuItemId)}</option>`).join('')}
          </select></div>
        <p class="form-error" id="tf-bind-error" role="alert" hidden></p>
        <div class="modal-foot"><button class="btn" id="tf-sync-published" ${shop ? '' : 'disabled'}>同步目标店铺</button>
          <button class="btn btn-primary" id="tf-confirm-bind" ${choices.length ? '' : 'disabled'}>确认绑定</button></div>
      </div></div>`;
    }
    if (activeModal === 'productReply') return renderProductReply();
    if (activeModal === 'productTemplates') return renderProductTemplates();
    if (!activeModal) return '';

    if (activeModal === 'shopName') {
      const shop = state.sales.shops.find(s => s.id === editingShopId);
      if (!shop) return '';
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card" aria-labelledby="shop-name-title">
            <div class="modal-head">
              <h3 id="shop-name-title">编辑店铺显示名称</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label for="m-shop-nick">店铺显示名称（留空时使用平台名称）</label>
              <input class="field-input" id="m-shop-nick" maxlength="80" value="${esc(shop.displayNameOverride || '')}" placeholder="${esc(Engine.getShopDisplayName({ ...shop, displayNameOverride: '' }))}" />
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-save-shop">保存名称</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'qrLogin') {
      const platName = qrModalState.platform === 'taobao' ? '手机淘宝' : '闲鱼 APP';
      const qrVisual = qrModalState.session && qrModalState.session.qrDataUrl
        ? `<img src="${qrModalState.session.qrDataUrl}" alt="登录二维码" />`
        : qrModalState.session && qrModalState.session.qrSvg
          ? qrModalState.session.qrSvg
          : `<div style="color:var(--muted);font-size:12px">正在加载二维码...</div>`;

      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card wide">
            <div class="modal-head">
              <h3>${platName} 店铺授权</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="qr-split">
              <div class="qr-box">
                <div style="font-weight:600;color:var(--text);margin-bottom:6px">${platName} 扫码登录</div>
                <div class="qr-frame">${qrVisual}</div>
                <div style="font-size:12px;color:#e67e22;margin:8px 0">${esc(qrModalState.statusText)}</div>
                <div style="display:flex;gap:6px;justify-content:center">
                  <button class="btn btn-sm btn-primary" id="btn-refresh-qr">刷新二维码</button>
                  <button class="btn btn-sm" id="btn-switch-platform-qr">切换${qrModalState.platform === 'taobao' ? '闲鱼' : '淘宝'}</button>
                </div>
              </div>
              <div>
                <div style="margin-bottom:10px;display:flex;gap:8px">
                  <button class="btn btn-sm ${qrModalState.mode === 'qr' ? 'btn-primary' : ''}" id="tab-qr-mode">扫码免密授权</button>
                  <button class="btn btn-sm ${qrModalState.mode === 'cookie' ? 'btn-primary' : ''}" id="tab-cookie-mode">Cookie / 密钥直连</button>
                </div>
                <div class="form-grid-2">
                  <div class="form-row">
                    <label>店铺名称（选填，扫码后自动识别）</label>
                    <input class="field-input" id="qr-shop-nick" placeholder="扫码后自动同步真实店铺名" value="${esc(qrModalState.nick)}" />
                  </div>
                  <div class="form-row">
                    <label>会员名 / 卖家ID（选填）</label>
                    <input class="field-input" id="qr-shop-member" placeholder="扫码后自动提取 UID" value="${esc(qrModalState.memberId)}" />
                  </div>
                </div>
                <div class="form-row">
                  <label>浏览器 Cookie 凭证（如使用 Cookie 模式可粘贴完整 Cookie）</label>
                  <textarea class="field-area" id="qr-shop-cookies" placeholder="cookie2=...; _m_h5_tk=...; unb=...">${esc(qrModalState.cookies)}</textarea>
                </div>
                <div class="modal-foot">
                  <button class="btn" id="modal-close-2">取消</button>
                  <button class="btn btn-primary" id="modal-submit-qr-auth">完成授权并同步商品</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'consignModal') {
      const platKey = (state.meta.activeSubView || '').startsWith('taobao') ? 'taobao' : 'xianyu';
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card wide" id="consign-modal-card" style="max-width:980px">
            <div class="modal-head">
              <h3>编辑自动发货规则</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            ${renderConsignEditorCore(platKey, true)}
          </div>
        </div>
      `;
    }

    if (activeModal === 'batchEditModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>批量修改在售商品价格与库存</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>修改维度</label>
                <select class="field-select" id="m-be-mode">
                  <option value="price">批量修改价格</option>
                  <option value="stock">批量修改库存</option>
                </select>
              </div>
              <div class="form-row">
                <label>计算方式</label>
                <select class="field-select" id="m-be-op">
                  <option value="set">直接设为指定数值</option>
                  <option value="add">在原数值基础上加减</option>
                  <option value="percent">按百分比调整 (%)</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>目标数值</label>
              <input class="field-input" id="m-be-val" type="number" step="0.1" value="19.9" />
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-batch-edit">立即执行批量修改</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'kindModal') {
      const k = state.kami.kinds.find(x => x.id === editingKindId) || {};
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>${k.id ? '编辑卡种' : '创建新卡种'}</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>卡种名称</label>
                <input class="field-input" id="m-kind-name" value="${esc(k.name || '')}" placeholder="如：黑胶VIP月卡" />
              </div>
              <div class="form-row">
                <label>所属分类</label>
                <input class="field-input" id="m-kind-category" value="${esc(k.category || '默认分类')}" />
              </div>
              <div class="form-row">
                <label>卡种类型</label>
                <select class="field-select" id="m-kind-type">
                  <option value="fixed" ${k.type === 'fixed' ? 'selected' : ''}>固定卡密（一卡一发）</option>
                  <option value="cycle" ${k.type === 'cycle' ? 'selected' : ''}>循环卡密（同一卡密重复发）</option>
                  <option value="text" ${k.type === 'text' ? 'selected' : ''}>图文直发（免导卡）</option>
                  <option value="api" ${k.type === 'api' ? 'selected' : ''}>自定义API接口取卡</option>
                </select>
              </div>
              <div class="form-row">
                <label>发卡顺序策略</label>
                <select class="field-select" id="m-kind-order">
                  <option value="fifo" ${k.dispatchOrder === 'fifo' ? 'selected' : ''}>顺序发卡（先进先出 FIFO）</option>
                  <option value="lifo" ${k.dispatchOrder === 'lifo' ? 'selected' : ''}>倒序发卡（后进先出 LIFO）</option>
                  <option value="random" ${k.dispatchOrder === 'random' ? 'selected' : ''}>随机发卡</option>
                </select>
              </div>
              <div class="form-row">
                <label>库存预警阈值</label>
                <input class="field-input" id="m-kind-warn" type="number" value="${k.warnThreshold != null ? k.warnThreshold : 5}" />
              </div>
              <div class="form-row">
                <label>单张成本价 (元)</label>
                <input class="field-input" id="m-kind-cost" type="number" step="0.1" value="${k.cost || 0}" />
              </div>
            </div>
            <div class="form-row">
              <label>固定文本或 API 接口地址（图文/API卡种选填）</label>
              <input class="field-input" id="m-kind-extra" value="${esc(k.fixedText || k.apiUrl || '')}" />
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-kind">保存卡种</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'importStockModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>批量导入卡密入库（支持自动去重）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>选择目标卡种</label>
              <select class="field-select" id="m-imp-kindId">
                ${state.kami.kinds.map(k => `<option value="${k.id}" ${editingKindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>批量粘贴卡密（每行一张，支持「卡号 密码」或「卡号----密码」）</label>
              <textarea class="field-area" id="m-imp-raw" style="min-height:150px" placeholder="CARD001 PASS001&#10;CARD002----PASS002"></textarea>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-import">立即导入卡密</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'takeCardModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>手动提卡出库</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>选择卡种</label>
                <select class="field-select" id="m-take-kindId">
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>提取张数</label>
                <input class="field-input" id="m-take-count" type="number" value="1" />
              </div>
            </div>
            <div class="form-row">
              <label>提取对象 / 备注</label>
              <input class="field-input" id="m-take-buyer" value="客服手动提卡" />
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-take">确认提取卡密</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'productModal') {
      const p = state.sales.products.find(x => x.id === editingProductId) || {};
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>${p.id ? '编辑商品信息' : '发布 / 登记在售商品'}</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>所属店铺</label>
                <select class="field-select" id="m-prod-shopId">
                  ${state.sales.shops.map(s => `<option value="${s.id}" ${p.shopId === s.id ? 'selected' : ''}>${esc(Engine.getShopDisplayName(s))}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>关联发卡卡种</label>
                <select class="field-select" id="m-prod-kindId">
                  <option value="">-- 暂不绑定 --</option>
                  ${state.kami.kinds.map(k => `<option value="${k.id}" ${p.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>商品标题</label>
                <input class="field-input" id="m-prod-title" value="${esc(p.title || '')}" />
              </div>
              <div class="form-row">
                <label>售价 (元) 与库存</label>
                <div style="display:flex;gap:8px">
                  <input class="field-input" id="m-prod-price" type="number" step="0.1" value="${p.price || 19.9}" />
                  <input class="field-input" id="m-prod-stock" type="number" value="${p.xianyuItemId && !p.stockSyncedAt ? '' : p.stock ?? (p.id ? '' : 50)}"
                    ${p.xianyuItemId ? 'readonly placeholder="平台库存待同步" title="请使用商品列表的批量改库存操作更新平台库存"' : ''} />
                </div>
              </div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-product">保存商品</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'orderModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>手动登记真实订单并触发自动发货</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>选择购买商品</label>
              <select class="field-select" id="m-ord-productId">
                ${state.sales.products.map(p => `<option value="${p.id}">[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)} (¥${p.price})</option>`).join('')}
              </select>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>买家昵称</label>
                <input class="field-input" id="m-ord-buyer" placeholder="输入真实买家昵称" />
              </div>
              <div class="form-row">
                <label>购买数量</label>
                <input class="field-input" id="m-ord-qty" type="number" value="1" />
              </div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-order">创建订单并执行发卡</button>
            </div>
          </div>
        </div>
      `;
    }


    if (activeModal === 'groupModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head">
              <h3>创建组合卡种（主卡+赠卡打包发放）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>组合名称</label>
              <input class="field-input" id="m-grp-name" placeholder="例如：主卡种 + 赠品福利包" />
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>子卡种 1</label>
                <select class="field-select" id="m-grp-k1">
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>子卡种 2</label>
                <select class="field-select" id="m-grp-k2">
                  ${state.kami.kinds.map((k, idx) => `<option value="${k.id}" ${idx === 1 ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-group">保存组合</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'autoReplyModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>新增智能自动回复规则</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>触发场景</label>
                <select class="field-select" id="m-ar-scene">
                  <option value="ALL">所有场景</option>
                  <option value="consult">售前咨询</option>
                  <option value="unpaid">未付款催付</option>
                  <option value="received">确认收货关怀</option>
                  <option value="aftersale">售后安抚</option>
                </select>
              </div>
              <div class="form-row">
                <label for="m-ar-mode">触发条件</label>
                <select class="field-select" id="m-ar-mode"><option value="contains">命中任意一个关键词</option><option value="any">任意买家文字消息</option></select>
                <input class="field-input" id="m-ar-kw" aria-label="关键词" placeholder="在吗 | 秒发吗 | 怎么发" />
              </div>
            </div>
            <div class="form-row">
              <label>自动回复话术</label>
              <textarea class="field-area" id="m-ar-reply">亲，本店24小时自动秒发，拍下付款后系统1秒内自动发卡至聊天窗口~</textarea>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-autoreply">保存规则</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'buyLimitModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>新增商品限购防刷规则</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-row">
              <label>受保护商品</label>
              <select class="field-select" id="m-bl-productId">
                ${state.sales.products.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-grid-2">
              <div class="form-row"><label>周期天数</label><input class="field-input" id="m-bl-days" type="number" value="7" /></div>
              <div class="form-row"><label>最大购买件数</label><input class="field-input" id="m-bl-max" type="number" value="1" /></div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-buylimit">保存限购</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'blacklistModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>添加风控黑名单买家</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-row"><label>买家昵称</label><input class="field-input" id="m-bk-nick" /></div>
            <div class="form-row">
              <label>拦截处理方式</label>
              <select class="field-select" id="m-bk-mode">
                <option value="close_order">拍下自动阻断发卡并标记拦截</option>
                <option value="manual_ship">转为人工审核发货</option>
                <option value="warn_only">仅标记风控预警</option>
              </select>
            </div>
            <div class="form-row"><label>拉黑原因</label><input class="field-input" id="m-bk-reason" value="恶意仅退款/同行刷单" /></div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-blacklist">确认拉黑</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'orderRemarkModal') {
      const ord = state.sales.orders.find(o => o.id === editingOrderId) || {};
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>修改订单备注与实付金额 (${esc(ord.orderNo)})</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>实付金额 (元)</label><input class="field-input" id="m-rm-amount" type="number" step="0.01" value="${ord.amount || 0}" /></div>
              <div class="form-row"><label>旗标颜色</label><input class="field-input" id="m-rm-flag" value="${esc(ord.flagColor || 'gold')}" /></div>
            </div>
            <div class="form-row"><label>卖家备注</label><input class="field-input" id="m-rm-text" value="${esc(ord.sellerRemark || '')}" /></div>
            <div class="modal-foot">
              <button class="btn btn-danger" id="modal-cancel-order">关闭交易</button>
              <button class="btn btn-primary" id="modal-submit-order-remark">保存修改</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'orderLogisticsModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>订单免物流 / 快递单号发货</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>发货方式 / 物流公司</label><input class="field-input" id="m-ship-company" value="免物流虚拟发货" /></div>
              <div class="form-row"><label>运单号</label><input class="field-input" id="m-ship-no" value="VIRTUAL-AUTO" /></div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-logistics">确认发货</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'refundModal') {
      return `
        <div class="modal-backdrop">
          <div role="dialog" aria-modal="true" class="modal-card">
            <div class="modal-head"><h3>登记售后退款工单</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>关联订单号</label><input class="field-input" id="m-rf-orderNo" value="${esc((state.sales.orders[0] && state.sales.orders[0].orderNo) || '')}" /></div>
              <div class="form-row"><label>买家昵称</label><input class="field-input" id="m-rf-buyerNick" value="${esc((state.sales.orders[0] && state.sales.orders[0].buyerNick) || '')}" /></div>
              <div class="form-row"><label>退款金额</label><input class="field-input" id="m-rf-amount" type="number" step="0.1" value="19.9" /></div>
              <div class="form-row"><label>退款原因</label><input class="field-input" id="m-rf-reason" value="买家协商退单退卡" /></div>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-refund">提交售后单</button>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  // ==================== 主视图路由与整体渲染 ====================
  function renderActiveWorkspace() {
    const sec = state.meta.activeSection || 'sales';
    const vw = state.meta.activeView || 'overview';
    if (vw === 'templates') return renderTemplates();

    if (sec === 'sales') {
      if (vw === 'shops') return renderShops();
      if (vw === 'products') return renderProducts();
      if (vw === 'orders') return renderOrders();
      if (vw === 'refunds') return renderRefunds();
      if (vw === 'transfer') return renderTransfer();
      return renderOverview();
    }
    if (sec === 'kami') {
      if (vw === 'kinds') return renderKinds();
      if (vw === 'stock') return renderStock();
      if (vw === 'consign') return renderConsign();
      if (vw === 'groups') return renderGroups();
      if (vw === 'records') return renderRecords();
      if (vw === 'recycle') return renderRecycle();
      return renderKinds();
    }
    if (vw === 'autoreply') return renderAutoReply();
    if (vw === 'buylimit') return renderBuyLimit();
    if (vw === 'worryfree') return renderWorryFree();
    if (vw === 'blacklist') return renderBlacklist();
    if (vw === 'forms') return renderForms();
    if (vw === 'automation') return renderAutomation();
    if (vw === 'settings') return renderSettings();
    if (vw === 'logs') return renderLogs();
    return renderOverview();
  }

  function render() {
    const root = document.getElementById('app');
    if (!root) return;
    const section = state.meta.activeSection || 'sales';
    const view = state.meta.activeView || 'overview';
    const sub = state.meta.activeSubView || 'all';
    const group = WORKSPACE_GROUPS.find(g => g.items.some(i => i.section === section && i.view === view));
    const item = group?.items.find(i => i.section === section && i.view === view);
    const config = getSecNavConfig(section, view);
    const activePage = [...(config.items || []), ...(config.groups || []).flatMap(g => g.children)].find(i => i.id === sub);

    const previous = root.querySelector?.('.workspace-content');
    const samePage = previous?.dataset.workspaceView === view && previous?.dataset.workspaceSub === sub;
    const mainScroll = samePage ? document.getElementById('workspace-main')?.scrollTop || 0 : 0;
    const oldConsignModal = samePage && activeModal === 'consignModal' ? document.getElementById('consign-modal-card') : null;
    const consignScroll = oldConsignModal?.scrollTop;
    const backdropScroll = oldConsignModal?.parentElement?.scrollTop;
    const navScroll = document.getElementById('workspace-navigation')?.scrollTop || 0;
    const openRuleDetails = samePage && view === 'consign'
      ? new Set(Array.from(previous.querySelectorAll('[data-consign-details][open]'), el => el.dataset.consignDetails))
      : null;

    root.innerHTML = `
      <div class="app-shell ${navigationOpen ? 'navigation-open' : ''}">
        ${renderTopHeader()}
        <div class="workspace-layout">
          <button type="button" class="nav-scrim" id="btn-close-workspace-nav" aria-label="关闭导航"></button>
          ${renderWorkspaceNav(section, view)}
          <main class="workspace-main" id="workspace-main">
            <div class="workspace-content" data-workspace-view="${esc(view)}" data-workspace-sub="${esc(sub)}">
              <div class="page-heading">
                <div>
                  <div class="page-kicker">${esc(group?.title || '工作台')}${activePage ? ` <span aria-hidden="true">/</span> ${esc(activePage.label)}` : ''}</div>
                  <h1>${esc(item?.label || config.title)}</h1>
                </div>
                ${statusNotice ? `<div class="workspace-status" role="status">${esc(statusNotice)}</div>` : ''}
              </div>
              ${renderDeliverySetupAlerts()}
              ${renderPageNav(config, sub)}
              <div class="page-content">${renderActiveWorkspace()}</div>
            </div>
          </main>
        </div>
        ${renderModal()}
      </div>
    `;

    const main = document.getElementById('workspace-main');
    if (openRuleDetails?.size) {
      for (const el of root.querySelectorAll('[data-consign-details]')) el.open = openRuleDetails.has(el.dataset.consignDetails);
    }
    if (main) main.scrollTop = mainScroll;
    const newConsignModal = consignScroll == null ? null : document.getElementById('consign-modal-card');
    if (newConsignModal) {
      newConsignModal.parentElement.scrollTop = backdropScroll;
      newConsignModal.scrollTop = consignScroll;
    }
    const nav = document.getElementById('workspace-navigation');
    if (nav) nav.scrollTop = navScroll;
    bindEvents();
  }

  // ==================== 全局事件绑定 ====================
  function openQrModal(platform, existingShop) {
    activeModal = 'qrLogin';
    qrModalState.mode = 'qr';
    qrModalState.shopId = existingShop ? existingShop.id : '';
    initQrSession(platform || 'xianyu', existingShop);
  }

  function bindEvents() {
    const qAll = sel => Array.from(document.querySelectorAll(sel) || []);
    const bindClick = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onclick = fn;
    };

    qAll('[data-nav]').forEach(el => {
      el.onclick = () => {
        const [section, view, subView] = el.getAttribute('data-nav').split(':');
        activeModal = null;
        editingTemplateId = editingStmtId = editingFreightId = '';
        consignDraft = null;
        navigationOpen = false;
        statusNotice = '';
        execDispatch('nav.set', { section, view, subView: subView || 'all' });
      };
    });

    qAll('[data-sub-nav]').forEach(el => {
      el.onclick = () => {
        const subView = el.getAttribute('data-sub-nav');
        statusNotice = '';
        if (state.meta.activeView === 'templates') editingTemplateId = editingStmtId = editingFreightId = '';
        if (state.meta.activeView === 'consign' && (subView === 'xianyu-edit' || subView === 'taobao-edit')) {
          editingConsignId = '';
          preselectedProductIdForConsign = '';
          consignDraft = null;
        }
        execDispatch('nav.set', {
          section: state.meta.activeSection,
          view: state.meta.activeView,
          subView,
          platformScope: state.meta.platformScope !== 'ALL' && ['shops', 'orders'].includes(state.meta.activeView) &&
            ['xianyu', 'taobao'].includes(subView) ? subView : undefined
        });
      };
    });

    qAll('[data-plat-scope]').forEach(el => {
      el.onclick = () => {
        const scope = el.getAttribute('data-plat-scope');
        if (scope !== state.meta.platformScope) {
          prodShopFilter = 'ALL';
          selectedProducts.clear();
        }
        statusNotice = '';
        execDispatch('meta.setPlatformScope', { platformScope: scope });
      };
    });

    // 变量快捷插入按钮
    qAll('[data-insert-target]').forEach(el => {
      el.onclick = event => {
        event.preventDefault();
        const targetId = el.getAttribute('data-insert-target');
        const varText = el.getAttribute('data-insert-var') || '';
        const input = document.getElementById(targetId);
        if (input) {
          input.setRangeText(varText, input.selectionStart, input.selectionEnd, 'end');
          input.focus({ preventScroll: true });
          if (targetId === 'm-cs-statement') {
            syncConsignDraftFromDom();
            refreshConsignPreview();
          }
        }
      };
    });

    const nav = document.getElementById('workspace-navigation');
    const shell = document.getElementById('app');
    const setNavigation = (open) => {
      navigationOpen = open;
      const frame = shell?.querySelector?.('.app-shell');
      frame?.classList.toggle('navigation-open', open);
      document.getElementById('btn-toggle-workspace-nav')?.setAttribute('aria-expanded', String(open));
      if (open) nav?.querySelector('[aria-current="page"]')?.focus();
      else document.getElementById('btn-toggle-workspace-nav')?.focus();
    };
    bindClick('btn-toggle-workspace-nav', () => setNavigation(!navigationOpen));
    bindClick('btn-close-workspace-nav', () => setNavigation(false));
    if (nav) nav.onkeydown = event => {
      if (event.key === 'Escape' && navigationOpen) setNavigation(false);
    };

    bindClick('top-btn-sync-all', () => syncShopWithRemote('ALL'));
    bindClick('btn-ov-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-ov-qr-taobao', () => openQrModal('taobao'));
    bindClick('btn-empty-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-ov-sync', () => syncShopWithRemote('ALL'));
    bindClick('btn-shop-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-shop-qr-taobao', () => openQrModal('taobao'));
    bindClick('btn-shop-sync-all', () => syncShopWithRemote('ALL'));
    bindClick('btn-sync-refunds', () => syncShopWithRemote('ALL'));

    // 扫码弹窗事件
    bindClick('modal-close', () => { stopQrPolling(); activeModal = null; consignDraft = null; render(); });
    bindClick('modal-close-2', () => { stopQrPolling(); activeModal = null; consignDraft = null; render(); });
    bindClick('modal-save-shop', () => {
      const input = document.getElementById('m-shop-nick');
      if (!input) return;
      const id = editingShopId;
      activeModal = null;
      editingShopId = '';
      statusNotice = '店铺显示名称已保存';
      execDispatch('shop.update', { id, displayNameOverride: input.value });
    });
    bindClick('btn-refresh-qr', () => initQrSession(qrModalState.platform));
    bindClick('btn-switch-platform-qr', () => initQrSession(qrModalState.platform === 'taobao' ? 'xianyu' : 'taobao'));
    bindClick('tab-qr-mode', () => { qrModalState.mode = 'qr'; render(); });
    bindClick('tab-cookie-mode', () => { qrModalState.mode = 'cookie'; render(); });
    bindClick('modal-submit-qr-auth', () => completeQrAuthorizationAndSync());

    // 商品筛选与批量操作
    const prodShopSel = document.getElementById('filter-prod-shop');
    if (prodShopSel) prodShopSel.onchange = () => { prodShopFilter = prodShopSel.value; render(); };

    const specProdSel = document.getElementById('spec-prod-select');
    if (specProdSel) specProdSel.onchange = () => { selectedSpecProductId = specProdSel.value; render(); };

    bindClick('btn-save-prod-spec', () => {
      const prodSel = document.getElementById('spec-prod-select');
      const productId = (prodSel && prodSel.value) || (state.sales.products[0] && state.sales.products[0].id);
      const name = (document.getElementById('sp-sku-name') || {}).value;
      const price = (document.getElementById('sp-sku-price') || {}).value;
      const stock = (document.getElementById('sp-sku-stock') || {}).value;
      const kindId = (document.getElementById('sp-sku-kindId') || {}).value;
      if (productId && name) {
        execDispatch('product.spec.save', { productId, name, price, stock, kindId });
      }
    });

    bindClick('btn-prod-query', () => {
      const inp = document.getElementById('global-search-input');
      searchQuery = inp ? inp.value.trim() : '';
      render();
    });
    bindClick('btn-prod-reset', () => {
      searchQuery = '';
      prodShopFilter = 'ALL';
      render();
    });

    const ordSearchInp = document.getElementById('order-search-input');
    if (ordSearchInp) {
      ordSearchInp.onchange = () => { searchQuery = ordSearchInp.value.trim(); render(); };
    }

    bindClick('btn-new-product', () => { editingProductId = ''; activeModal = 'productModal'; render(); });
    const selectedVisible = () => visibleProducts.filter(id => selectedProducts.has(id));
    qAll('[data-product-select]').forEach(el => { el.onchange = () => {
      const id = el.getAttribute('data-product-select');
      if (el.checked) selectedProducts.add(id); else selectedProducts.delete(id);
      render();
    }; });
    const selectAll = document.getElementById('product-select-all');
    if (selectAll) {
      selectAll.indeterminate = selectedVisible().length > 0 && selectedVisible().length < visibleProducts.length;
      selectAll.onchange = () => {
        for (const id of visibleProducts) if (selectAll.checked) selectedProducts.add(id); else selectedProducts.delete(id);
        render();
      };
    }
    bindClick('btn-open-batch-edit', () => { if (selectedVisible().length) { activeModal = 'batchEditModal'; render(); } });
    bindClick('modal-submit-batch-edit', () => {
      const mode = document.getElementById('m-be-mode')?.value;
      const operator = document.getElementById('m-be-op')?.value;
      const value = document.getElementById('m-be-val')?.value;
      activeModal = null;
      return runProductOperation('edit', selectedVisible(), { mode, operator, value });
    });
    bindClick('btn-batch-polish-all', () => selectedVisible().length
      ? runProductOperation('polish', selectedVisible()) : runShopPolishOperation(polishScopeShopIds()));
    bindClick('btn-batch-online-all', () => runProductOperation('online', selectedVisible()));
    bindClick('btn-batch-offline-all', () => runProductOperation('offline', selectedVisible()));

    // 循环发布 / 自动上下架 / 运费模板 / 地址库 / 自动退款 / 搬家
    bindClick('btn-save-republish', () => {
      const productId = (document.getElementById('rp-productId') || {}).value;
      const intervalHours = (document.getElementById('rp-hours') || {}).value;
      const timeWindow = (document.getElementById('rp-window') || {}).value;
      const mode = document.getElementById('rp-mode')?.value;
      if (mode !== 'polish_only') { statusNotice = '重发新商品暂未接入平台'; render(); return; }
      execDispatch('product.republish.save', { productId, intervalHours, timeWindow, republishType: 'polish_orig', deleteOld: false, platformEnabled: true });
    });
    bindClick('btn-save-automatic', () => {
      const name = (document.getElementById('at-name') || {}).value;
      const upTime = (document.getElementById('at-up') || {}).value;
      const downTime = (document.getElementById('at-down') || {}).value;
      const productId = document.getElementById('at-product')?.value;
      if (!productId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(upTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(downTime) || upTime === downTime) {
        statusNotice = '请选择商品，并填写不同的上架、下架时间'; render(); return;
      }
      execDispatch('product.automatic.save', { name, upTime, downTime, productId, platformEnabled: true, restockOnSoldOut: false });
    });
    bindClick('btn-save-addr-change', () => {
      const orderNo = (document.getElementById('ac-orderNo') || {}).value;
      const buyerNick = (document.getElementById('ac-buyerNick') || {}).value;
      const newAddress = (document.getElementById('ac-newAddr') || {}).value;
      execDispatch('order.addressChange.create', { orderNo, buyerNick, newAddress });
    });
    const freightForm = document.getElementById('freight-form');
    if (freightForm) freightForm.onsubmit = event => {
      event.preventDefault();
      const name = (document.getElementById('ft-name') || {}).value;
      const fee = (document.getElementById('ft-fee') || {}).value;
      const remark = (document.getElementById('ft-remark') || {}).value;
      const id = editingFreightId || undefined;
      editingFreightId = '';
      statusNotice = '已保存运费模板';
      execDispatch('order.freight.save', { id, name, fee, remark, type: Number(fee) ? 'fixed' : 'free' });
    };
    bindClick('btn-cancel-freight', () => { editingFreightId = ''; render(); });
    bindClick('btn-save-address', () => {
      const contact = (document.getElementById('ad-contact') || {}).value;
      const phone = (document.getElementById('ad-phone') || {}).value;
      const detail = (document.getElementById('ad-detail') || {}).value;
      execDispatch('order.address.save', { contact, phone, detail, isDefault: true });
    });
    bindClick('btn-save-auto-refund', () => {
      const name = (document.getElementById('af-name') || {}).value;
      const actionType = (document.getElementById('af-actionType') || {}).value;
      const shipStatus = (document.getElementById('af-shipStatus') || {}).value;
      const maxAmount = (document.getElementById('af-max') || {}).value;
      const autoReturnCard = Boolean((document.getElementById('af-returnCard') || {}).checked);
      execDispatch('refund.autoConfig.save', { name, actionType, shipStatus, maxAmount, autoReturnCard });
    });
    const currentTransfer = () => {
      const platform = state.meta.activeSubView;
      if (transferDraft.platform !== platform) transferDraft = { platform };
      return transferDraft;
    };
    const setTransferSource = (draft, source) => {
      Object.assign(draft, { source, url: source.url, title: source.title, price: source.price ?? '',
        stock: source.stock ?? '', fulfillment: draft.fulfillment || 'manual', error: '', manualSource: null });
      render();
    };
    const transferUrl = document.getElementById('tf-url');
    if (transferUrl) transferUrl.oninput = () => {
      const draft = currentTransfer();
      draft.url = transferUrl.value;
      draft.sourceProductId = '';
      draft.manualSource = null;
    };
    for (const [id, field] of [['tf-title', 'title'], ['tf-shopId', 'shopId'], ['tf-price', 'price'], ['tf-stock', 'stock'],
      ['tf-kindId', 'kindId'], ['tf-fixedText', 'fixedText'], ['tf-manual-title', 'manualTitle']]) {
      const input = document.getElementById(id);
      if (input) input.oninput = () => { currentTransfer()[field] = input.value; };
    }
    const tfFulfillment = document.getElementById('tf-fulfillment');
    if (tfFulfillment) tfFulfillment.onchange = () => { currentTransfer().fulfillment = tfFulfillment.value; render(); };
    const tfConfirm = document.getElementById('tf-confirm');
    if (tfConfirm) tfConfirm.onchange = () => { currentTransfer().confirm = tfConfirm.checked; };
    const tfSourceProduct = document.getElementById('tf-source-product');
    const sourceFromCatalog = (platform, p) => {
      const root = platform === 'taobao' ? 'https://item.taobao.com/item.htm?id=' : 'https://www.goofish.com/item?id=';
      const source = p && Platform?.transferSource(platform, root + p.xianyuItemId);
      return source ? { ...source, title: p.remoteTitle || p.title, description: p.desc, picUrl: p.picUrl, price: p.price } : null;
    };
    if (tfSourceProduct) tfSourceProduct.onchange = () => {
      const draft = currentTransfer();
      const p = state.sales.products.find(p => p.id === tfSourceProduct.value);
      const source = sourceFromCatalog(draft.platform, p);
      if (!source) return;
      draft.sourceProductId = p.id;
      setTransferSource(draft, source);
    };
    bindClick('btn-collect-transfer', async () => {
      const draft = currentTransfer();
      const input = draft.url;
      const source = Platform?.transferSource(draft.platform, input);
      if (!source && draft.platform !== 'pdd') {
        Object.assign(draft, { error: '请复制来源平台的完整商品详情网址，网址需含商品编号。', source: null, manualSource: null });
        return render();
      }
      const catalogPlatform = { taobao: 'taobao', curio: 'xianyu' }[draft.platform];
      const local = source && state.sales.products.find(p => p.platform === catalogPlatform && String(p.xianyuItemId) === source.itemId);
      if (local?.title) return setTransferSource(draft, { ...sourceFromCatalog(draft.platform, local), url: source.url });
      draft.error = '';
      transferReading = true;
      render();
      try {
        const result = await Platform.collectTransferSource(draft.platform, input);
        if (transferDraft !== draft || draft.url !== input) return;
        if (result.ok) setTransferSource(draft, result.source);
        else {
          const manualSource = result.source || source;
          Object.assign(draft, { source: null, manualSource, error: result.error });
          if (manualSource) draft.url = manualSource.url;
        }
      } catch (_) {
        if (transferDraft === draft && draft.url === input) Object.assign(draft, { source: null, manualSource: source, error: '暂时无法读取来源平台，请稍后重试或从原商品页复制资料。' });
      } finally {
        transferReading = false;
        render();
      }
    });
    bindClick('btn-use-manual-transfer', () => {
      const draft = currentTransfer();
      const title = String(draft.manualTitle || '').trim();
      if (!draft.manualSource || Platform?.transferSource(draft.platform, draft.url)?.itemId !== draft.manualSource.itemId) {
        draft.error = '链接已修改，请重新采集商品编号'; return render();
      }
      if (!title) { draft.error = '请填写从原详情页复制的商品标题'; return render(); }
      setTransferSource(draft, { ...draft.manualSource, title, manual: true });
    });
    bindClick('btn-submit-transfer', () => {
      const draft = currentTransfer();
      if (!draft.source || Platform?.transferSource(draft.platform, draft.url)?.itemId !== draft.source.itemId) {
        draft.error = '来源链接已修改，请重新采集'; return render();
      }
      const result = Engine.dispatch(state, 'service.transfer.create', { source: draft.source, title: draft.title, shopId: draft.shopId,
        price: draft.price, stock: draft.stock, fulfillment: draft.fulfillment, kindId: draft.kindId,
        fixedText: draft.fixedText, requireBuyerConfirmation: draft.confirm !== false });
      if (!result.ok) { draft.error = result.error; return render(); }
      statusNotice = '已保存搬家草稿。请去闲鱼发布，随后同步并绑定实际商品。';
      transferDraft = {};
      saveState();
      render();
    });
    bindClick('tf-sync-published', () => {
      const t = state.sales.transfers.find(t => t.id === bindingTransferId);
      if (t) return syncShopWithRemote(t.targetShopId);
    });
    bindClick('tf-confirm-bind', () => {
      const productId = document.getElementById('tf-published-product').value;
      const result = Engine.dispatch(state, 'service.transfer.bindPublished', { id: bindingTransferId, productId });
      if (!result.ok) {
        const message = document.getElementById('tf-bind-error');
        message.textContent = result.error;
        message.hidden = false;
        return;
      }
      activeModal = null;
      statusNotice = '已绑定真实闲鱼商品';
      saveState();
      render();
    });
    // 订单操作
    bindClick('btn-create-order', () => { activeModal = 'orderModal'; render(); });
    bindClick('btn-batch-ship-orders', () => execDispatch('order.batchShip', { ids: visibleOrders }));
    bindClick('btn-new-refund', () => { activeModal = 'refundModal'; render(); });

    // 卡种与库存操作
    bindClick('btn-new-kind', () => { editingKindId = ''; activeModal = 'kindModal'; render(); });
    bindClick('btn-open-import-stock', () => { activeModal = 'importStockModal'; render(); });
    bindClick('btn-stock-import', () => { activeModal = 'importStockModal'; render(); });
    bindClick('btn-open-take-cards', () => { activeModal = 'takeCardModal'; render(); });
    bindClick('btn-stock-take', () => { activeModal = 'takeCardModal'; render(); });
    bindClick('btn-clear-taken-text', () => { lastTakenCardsText = ''; render(); });
    bindClick('btn-stock-clear-sold', () => execDispatch('kami.stock.clearSold', { kindId: stockKindFilter }));
    bindClick('btn-add-category', () => {
      const name = (document.getElementById('new-cat-name') || {}).value;
      if (name) execDispatch('kami.category.create', { name });
    });
    bindClick('btn-recycle-restore-all', () => execDispatch('kami.recycle.restoreAll', {}));
    bindClick('btn-recycle-clear-all', () => execDispatch('kami.recycle.clearAll', {}));

    const stockKindSel = document.getElementById('filter-stock-kind');
    if (stockKindSel) stockKindSel.onchange = () => { stockKindFilter = stockKindSel.value; render(); };

    // ==================== 发货设置：模板选择与新建、发货声明选择与新建、卡种新建 ====================
    bindClick('btn-new-consign-rule', () => {
      editingConsignId = '';
      preselectedProductIdForConsign = '';
      consignDraft = null;
      activeModal = 'consignModal';
      render();
    });
    bindClick('btn-page-edit-consign', () => {
      const btn = document.getElementById('btn-page-edit-consign');
      const plat = btn ? btn.getAttribute('data-platform') : 'xianyu';
      editingConsignId = '';
      preselectedProductIdForConsign = '';
      consignDraft = null;
      execDispatch('nav.set', { section: 'kami', view: 'consign', subView: plat === 'taobao' ? 'taobao-edit' : 'xianyu-edit' });
    });
    bindClick('btn-cancel-page-consign', () => {
      const isTb = (state.meta.activeSubView || '').startsWith('taobao');
      consignDraft = null;
      execDispatch('nav.set', { section: 'kami', view: 'consign', subView: isTb ? 'taobao-list' : 'xianyu-list' });
    });
    bindClick('btn-sync-postscript-all', () => {
      statusNotice = '已将默认发货附言同步至当前平台全部发货规则';
      render();
    });

    // 切换内联「+ 添加内容模板」面板
    const toggleInlineTplFn = () => {
      syncConsignDraftFromDom();
      showInlineAddTpl = !showInlineAddTpl;
      render();
    };
    bindClick('btn-inline-toggle-add-tpl', toggleInlineTplFn);
    for (const [stage, key] of [['1', 'templateId'], ['2', 'receiveGiftTemplateId'], ['3', 'rateGiftTemplateId']]) {
      bindClick('btn-stage' + stage + '-add-tpl', () => {
        syncConsignDraftFromDom();
        getConsignDraft().inlineTemplateField = key;
        showInlineAddTpl = true;
        render();
      });
    }
    bindClick('btn-close-inline-tpl', () => { syncConsignDraftFromDom(); showInlineAddTpl = false; render(); });

    bindClick('btn-inline-save-tpl', () => {
      syncConsignDraftFromDom();
      const name = ((document.getElementById('inline-tpl-name') || {}).value || '').trim() || '自定义发货模板';
      const type = (document.getElementById('inline-tpl-type') || {}).value || 'message';
      const content = ((document.getElementById('inline-tpl-content') || {}).value || '').trim();
      const joinRandom = Boolean((document.getElementById('inline-tpl-random') || {}).checked);
      const res = Engine.dispatch(state, 'kami.template.create', { name, type, content, joinRandom });
      if (res && res.ok && res.template) {
        const d = getConsignDraft();
        d[d.inlineTemplateField || 'templateId'] = res.template.id;
        delete d.inlineTemplateField;
        showInlineAddTpl = false;
        statusNotice = '已新建内容模板 [' + res.template.name + '] 并在当前发货设置中自动选中';
        saveState();
        render();
      }
    });

    // 切换内联「+ 添加发货声明」面板
    const toggleInlineStatement = open => {
      const panel = document.getElementById('inline-add-stmt-panel');
      if (!panel) return;
      const expanded = open ?? panel.hidden;
      panel.hidden = !expanded;
      for (const id of ['btn-inline-toggle-add-stmt', 'btn-stmt-bar-add']) {
        document.getElementById(id)?.setAttribute('aria-expanded', String(expanded));
      }
      document.getElementById('btn-inline-toggle-add-stmt')?.classList.toggle('btn-primary', expanded);
      syncConsignDraftFromDom();
      focusStatementControl(expanded ? 'inline-stmt-title' : 'btn-stmt-bar-add', true);
    };
    bindClick('btn-inline-toggle-add-stmt', () => toggleInlineStatement());
    bindClick('btn-stmt-bar-add', () => toggleInlineStatement());
    bindClick('btn-close-inline-stmt', () => toggleInlineStatement(false));

    bindClick('btn-inline-save-stmt', () => {
      syncConsignDraftFromDom();
      const d = getConsignDraft();
      const title = ((document.getElementById('inline-stmt-title') || {}).value || '').trim() || '自定义防骗与售后免责声明';
      const position = (document.getElementById('inline-stmt-position') || {}).value || 'bottom';
      const content = ((document.getElementById('inline-stmt-content') || {}).value || '').trim();
      const isDefault = Boolean((document.getElementById('inline-stmt-default') || {}).checked);
      const res = Engine.dispatch(state, 'kami.statement.create', {
        title,
        platform: d.platform || 'all',
        position,
        content,
        isDefault,
        enabled: true,
        syncGlobal: false
      });
      if (res && res.ok && res.statement) {
        d.statementEnabled = true;
        d.requireBuyerConfirmation = true;
        d.statementId = res.statement.id;
        d.statement = '';
        delete d.inlineStatement;
        statusNotice = '已添加发货声明 [' + res.statement.title + '] 并在当前发货设置中选中';
        saveState();
        render();
        focusStatementControl('m-cs-statementId', true);
      } else {
        const field = document.getElementById('inline-stmt-content');
        field.setCustomValidity(res?.error || '未能保存发货声明');
        field.reportValidity();
        field.setCustomValidity('');
      }
    });

    // 切换内联「+ 快速新建卡种」面板
    bindClick('btn-inline-toggle-add-kind', () => { syncConsignDraftFromDom(); showInlineAddKind = !showInlineAddKind; render(); });
    bindClick('btn-stage1-add-kind', () => { syncConsignDraftFromDom(); showInlineAddKind = true; render(); });
    bindClick('btn-close-inline-kind', () => { syncConsignDraftFromDom(); showInlineAddKind = false; render(); });

    bindClick('btn-inline-save-kind', () => {
      syncConsignDraftFromDom();
      const name = ((document.getElementById('inline-kind-name') || {}).value || '').trim() || '新建自动发卡卡种';
      const type = (document.getElementById('inline-kind-type') || {}).value || 'fixed';
      const rawCards = ((document.getElementById('inline-kind-cards') || {}).value || '').trim();
      const res = Engine.dispatch(state, 'kami.kind.create', {
        name,
        type,
        fixedText: type === 'text' ? rawCards : ''
      });
      if (res && res.ok && res.kind) {
        if (rawCards && type !== 'text') {
          Engine.dispatch(state, 'kami.stock.import', { kindId: res.kind.id, rawText: rawCards });
        }
        const d = getConsignDraft();
        d.targetId = res.kind.id;
        showInlineAddKind = false;
        statusNotice = '已新建卡种 [' + res.kind.name + '] 并绑定到当前发货规则';
        saveState();
        render();
      }
    });

    // 发货设置下拉框联动实时预览
    const csContent = document.getElementById('m-cs-contentMode');
    if (csContent) csContent.onchange = () => { syncConsignDraftFromDom(); render(); };
    const csProduct = document.getElementById('m-cs-productId');
    if (csProduct) csProduct.onchange = () => {
      syncConsignDraftFromDom();
      const draft = getConsignDraft();
      const product = state.sales.products.find(p => p.id === draft.productId);
      if (product && product.platform !== draft.platform) {
        draft.platform = product.platform || 'xianyu';
        const statement = state.kami.statementList.find(st => st.id === draft.statementId);
        if (statement && statement.platform !== draft.platform && statement.platform !== 'all') draft.statementId = '';
      }
      render();
    };
    const csTplSel = document.getElementById('m-cs-templateId');
    if (csTplSel) {
      csTplSel.onchange = () => {
        syncConsignDraftFromDom();
        render();
      };
    }
    const csStmtSel = document.getElementById('m-cs-statementId');
    const csStmtBody = document.getElementById('m-cs-statement');
    if (csStmtBody) csStmtBody.oninput = () => {
      getConsignDraft().statement = csStmtBody.value;
      refreshConsignPreview();
    };
    if (csStmtSel) {
      csStmtSel.onchange = () => {
        csStmtBody.value = '';
        syncConsignDraftFromDom();
        refreshConsignPreview();
      };
    }
    const csStmtChk = document.getElementById('m-cs-statementEnabled');
    if (csStmtChk) {
      csStmtChk.onchange = () => {
        syncConsignDraftFromDom();
        render();
        focusStatementControl('m-cs-statementEnabled');
      };
    }
    const csAgainChk = document.getElementById('m-cs-againSend');
    if (csAgainChk) {
      csAgainChk.onchange = () => {
        syncConsignDraftFromDom();
        render();
      };
    }

    bindClick('btn-fill-default-stmt', () => {
      fillDefaultStatement('m-cs-statement');
      syncConsignDraftFromDom();
      getConsignDraft().statementEnabled = true;
      refreshConsignPreview();
    });

    // 全局发货声明与声明模板库操作
    bindClick('btn-save-global-stmt', () => {
      const btn = document.getElementById('btn-save-global-stmt');
      const platform = btn ? btn.getAttribute('data-platform') : 'xianyu';
      const enabled = Boolean((document.getElementById('stmt-enabled') || {}).checked);
      const effectType = (document.getElementById('stmt-effectType') || {}).value || 'all';
      const position = (document.getElementById('stmt-position') || {}).value || 'bottom';
      const content = (document.getElementById('stmt-content') || {}).value;
      statusNotice = '已保存全局发货声明配置';
      execDispatch('kami.statement.save', { platform, enabled, effectType, position, content });
      focusStatementControl('btn-save-global-stmt');
    });

    bindClick('btn-restore-default-stmt', () => fillDefaultStatement('stmt-content'));
    bindClick('btn-fill-library-default-stmt', () => fillDefaultStatement('lib-stmt-content'));
    const globalStatement = document.getElementById('stmt-library-choice');
    if (globalStatement) globalStatement.onchange = () => {
      const item = state.kami.statementList.find(st => st.id === globalStatement.value);
      if (!item) return;
      document.getElementById('stmt-content').value = item.content;
      document.getElementById('stmt-position').value = item.position;
    };

    bindClick('btn-add-stmt-item', () => {
      const title = ((document.getElementById('lib-stmt-title') || {}).value || '').trim();
      const platform = (document.getElementById('lib-stmt-platform') || {}).value || 'all';
      const position = (document.getElementById('lib-stmt-position') || {}).value || 'bottom';
      const content = ((document.getElementById('lib-stmt-content') || {}).value || '').trim();
      if (!title || !content) {
        const field = document.getElementById(!title ? 'lib-stmt-title' : 'lib-stmt-content');
        field?.setCustomValidity(!title ? '请输入声明标题' : '请输入发货声明内容');
        field?.reportValidity();
        field?.setCustomValidity('');
        return;
      }
      statusNotice = '已保存发货声明至模板库';
      if (editingStmtId) {
        const id = editingStmtId;
        editingStmtId = '';
        execDispatch('kami.statement.update', { id, title, platform, position, content });
      } else {
        execDispatch('kami.statement.create', { title, platform, position, content, syncGlobal: false });
      }
      focusStatementControl('btn-add-stmt-item');
    });

    bindClick('btn-cancel-edit-stmt', () => {
      editingStmtId = '';
      render();
    });

    // 组合 / 模板 / 自动回复 / 限购 / 黑名单 / 无忧卖 / 系统设置
    bindClick('btn-new-group', () => { activeModal = 'groupModal'; render(); });
    bindClick('btn-import-preset-templates', () => {
      execDispatch('kami.template.importPresets', {});
      statusNotice = '已从标准模板库导入预设模板';
      render();
    });
    const tplReuse = document.getElementById('page-tpl-reuse');
    if (tplReuse) tplReuse.onchange = () => {
      const rule = state.common.autoReplies.find(r => r.id === tplReuse.value);
      if (rule) document.getElementById('page-tpl-content').value = rule.reply;
    };
    const templateForm = document.getElementById('template-editor');
    if (templateForm) templateForm.onsubmit = event => {
      event.preventDefault();
      const id = editingTemplateId;
      const name = document.getElementById('page-tpl-name').value.trim();
      const content = document.getElementById('page-tpl-content').value.trim();
      if (!name || !content) {
        const field = document.getElementById(!name ? 'page-tpl-name' : 'page-tpl-content');
        field.setCustomValidity(!name ? '请填写模板名称' : '请填写模板内容');
        field.reportValidity();
        field.setCustomValidity('');
        return;
      }
      const type = currentTemplateType();
      const joinRandom = Boolean(document.getElementById('page-tpl-random')?.checked);
      editingTemplateId = '';
      statusNotice = '已保存模板';
      execDispatch(id ? 'kami.template.update' : 'kami.template.create', { id, name, ...(id ? {} : { type }), content, joinRandom });
    };
    bindClick('btn-cancel-page-tpl', () => { editingTemplateId = ''; render(); });

    bindClick('btn-new-autoreply', () => { activeModal = 'autoReplyModal'; render(); });
    bindClick('btn-import-preset-autoreply', () => execDispatch('common.autoreply.importPresets'));
    bindClick('btn-test-autoreply', () => {
      autoReplyTestScene = (document.getElementById('ar-test-scene') || {}).value || 'consult';
      autoReplyTestInput = (document.getElementById('ar-test-input') || {}).value || '';
      autoReplyTestResult = Engine.matchAutoReply(state, autoReplyTestInput, '', autoReplyTestScene, '', false);
      render();
    });
    bindClick('btn-new-buylimit', () => { activeModal = 'buyLimitModal'; render(); });
    bindClick('btn-new-blacklist', () => { activeModal = 'blacklistModal'; render(); });

    bindClick('btn-save-auto-runner', () => {
      const a = state.common.automation;
      a.autoPolishCron = document.getElementById('auto-polish-time')?.value || '09:00';
      a.autoPolishEnabled = Boolean(document.getElementById('auto-polish-enabled')?.checked);
      a.autoPolishConfigured = true;
      a.autoReplyCooldownSec = Math.min(3600, Math.max(0, Number(document.getElementById('auto-reply-cooldown')?.value || 0)));
      a.autoReplyEnabled = Boolean(document.getElementById('auto-reply-enabled')?.checked);
      a.replyLiveConfigured = Boolean(document.getElementById('shop-reply-rules-enabled')?.checked);
      a.platformRestockEnabled = Boolean(document.getElementById('auto-restock-enabled')?.checked);
      saveState(); statusNotice = '运行计划已保存'; render();
    });
    bindClick('btn-save-confirm-relay', () => {
      const address = document.getElementById('confirm-relay-url')?.value.trim();
      const secret = document.getElementById('confirm-relay-secret')?.value.trim() || state.common.confirmationRelay?.secret || '';
      try {
        if (!address) { delete state.common.confirmationRelay; }
        else {
          const url = new URL(address);
          if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || secret.length < 32) throw new Error();
          state.common.confirmationRelay = { url: url.origin, secret };
        }
        saveState(); statusNotice = '确认服务配置已保存'; render();
      } catch (_) { statusNotice = '请使用 HTTPS 根地址及至少 32 个字符的服务密钥'; render(); }
    });
    bindClick('btn-import-confirm-relay', () => document.getElementById('confirm-relay-file')?.click());
    const confirmationFile = document.getElementById('confirm-relay-file');
    if (confirmationFile) confirmationFile.onchange = async () => {
      const file = confirmationFile.files?.[0];
      if (!file) return;
      try {
        if (file.size > 16384) throw new Error();
        const input = JSON.parse(await file.text());
        const settings = { url: input.url, secret: input.secret };
        const valid = Engine.getConfirmationServiceStatus({ common: { confirmationRelay: settings } });
        if (!valid.ok) throw new Error();
        state.common.confirmationRelay = { url: valid.base, secret: settings.secret };
        saveState(); statusNotice = '已导入确认服务连接，现有店铺及订单配置已保留';
      } catch (_) { statusNotice = '确认服务配置文件无效：需要 HTTPS 根地址和至少 32 字符的密钥'; }
      render();
    };
    bindClick('btn-save-general-settings', () => {
      execDispatch('settings.dispose.save', {
        orderAutoMsgConfig: {
          afterPayEnabled: Boolean((document.getElementById('msg-afterPay') || {}).checked),
          afterPayMsg: (document.getElementById('msg-afterPayText') || {}).value,
          afterShipEnabled: Boolean((document.getElementById('msg-afterShip') || {}).checked),
          afterShipMsg: (document.getElementById('msg-afterShipText') || {}).value,
          afterReceiveEnabled: Boolean((document.getElementById('msg-afterRcv') || {}).checked),
          afterReceiveMsg: (document.getElementById('msg-afterRcvText') || {}).value,
          afterRefundApplyEnabled: Boolean((document.getElementById('msg-afterRefund') || {}).checked),
          afterRefundApplyMsg: (document.getElementById('msg-afterRefundText') || {}).value
        }
      });
      statusNotice = '已保存基础订单消息设置';
      render();
    });
    bindClick('btn-save-sound-settings', () => {
      execDispatch('settings.dispose.save', {
        soundConfig: {
          imSound: Boolean((document.getElementById('snd-im') || {}).checked),
          orderSound: Boolean((document.getElementById('snd-order') || {}).checked),
          refundSound: Boolean((document.getElementById('snd-refund') || {}).checked),
          lowStockSound: Boolean((document.getElementById('snd-lowstock') || {}).checked)
        }
      });
      statusNotice = '已保存声音提醒配置';
      render();
    });
    bindClick('btn-save-security-settings', () => {
      execDispatch('settings.dispose.save', {
        securityConfig: {
          verifyOnModifyPrice: Boolean((document.getElementById('sec-price') || {}).checked),
          verifyOnAgreeRefund: Boolean((document.getElementById('sec-refund') || {}).checked),
          verifyOnViewCard: Boolean((document.getElementById('sec-viewcard') || {}).checked)
        }
      });
      statusNotice = '已保存安全密码保护配置';
      render();
    });

    // 弹窗及页内表单提交
    bindClick('modal-submit-kind', () => {
      const payload = {
        id: editingKindId || undefined,
        name: (document.getElementById('m-kind-name') || {}).value,
        aliasName: (document.getElementById('m-kind-alias') || {}).value,
        category: (document.getElementById('m-kind-category') || {}).value,
        type: (document.getElementById('m-kind-type') || {}).value,
        dispatchOrder: (document.getElementById('m-kind-order') || {}).value,
        numPrefix: (document.getElementById('m-kind-numPrefix') || {}).value,
        pwdPrefix: (document.getElementById('m-kind-pwdPrefix') || {}).value,
        separator: (document.getElementById('m-kind-separator') || {}).value,
        warnThreshold: (document.getElementById('m-kind-warn') || {}).value,
        cost: (document.getElementById('m-kind-cost') || {}).value,
        fixedText: (document.getElementById('m-kind-extra') || {}).value,
        apiUrl: (document.getElementById('m-kind-extra') || {}).value
      };
      activeModal = null;
      execDispatch(editingKindId ? 'kami.kind.update' : 'kami.kind.create', payload);
      if (state.meta.activeView === 'kinds' && state.meta.activeSubView === 'create') {
        execDispatch('nav.set', { section: 'kami', view: 'kinds', subView: 'list' });
      }
    });

    bindClick('modal-submit-import', () => {
      const kindId = (document.getElementById('m-imp-kindId') || {}).value;
      const rawText = (document.getElementById('m-imp-raw') || {}).value;
      activeModal = null;
      execDispatch('kami.stock.import', { kindId, rawText });
      if (state.meta.activeView === 'stock' && state.meta.activeSubView === 'import') {
        execDispatch('nav.set', { section: 'kami', view: 'stock', subView: 'all' });
      }
    });

    bindClick('modal-submit-take', () => {
      const kindId = (document.getElementById('m-take-kindId') || {}).value;
      const count = (document.getElementById('m-take-count') || {}).value;
      const buyerNick = (document.getElementById('m-take-buyer') || {}).value;
      activeModal = null;
      const res = execDispatch('kami.stock.take', { kindId, count, buyerNick });
      if (res && res.ok) {
        lastTakenCardsText = res.text;
        if (state.meta.activeView === 'stock' && state.meta.activeSubView === 'take') {
          execDispatch('nav.set', { section: 'kami', view: 'stock', subView: 'all' });
        } else {
          render();
        }
      }
    });

    bindClick('modal-submit-consign', () => {
      syncConsignDraftFromDom();
      const d = getConsignDraft();
      if (d.contentMode === 'text' && !d.fixedText.trim()) {
        const field = document.getElementById('m-cs-fixedText');
        field?.setCustomValidity('请填写固定文本或网盘口令'); field?.reportValidity(); field?.setCustomValidity('');
        return;
      }
      const payload = Object.assign({}, d, {
        targetId: ['kind', 'group'].includes(d.contentMode) ? d.targetId : '',
        id: editingConsignId || d.id || undefined
      });
      activeModal = null;
      consignDraft = null;
      editingConsignId = '';
      const saved = execDispatch('kami.consign.saveForProduct', payload);
      if (saved.ok) {
        const service = Engine.getConfirmationServiceStatus(state);
        const shop = state.sales.shops.find(s => s.id === state.sales.products.find(p => p.id === payload.productId)?.shopId);
        const reason = shop && ['expired', 'mismatch'].includes(shop.authStatus) ? '请先更新店铺授权' : payload.requireBuyerConfirmation && !service.ok ? service.reason : '';
        statusNotice = reason ? `发货规则已保存，尚未就绪：${reason}` : '发货规则已保存';
        render();
      }
      if (state.meta.activeView === 'consign' && (state.meta.activeSubView === 'xianyu-edit' || state.meta.activeSubView === 'taobao-edit')) {
        const isTb = state.meta.activeSubView === 'taobao-edit';
        execDispatch('nav.set', { section: 'kami', view: 'consign', subView: isTb ? 'taobao-list' : 'xianyu-list' });
      }
    });

    bindClick('modal-submit-product', () => {
      const payload = {
        id: editingProductId || undefined,
        shopId: (document.getElementById('m-prod-shopId') || {}).value,
        kindId: (document.getElementById('m-prod-kindId') || {}).value,
        title: (document.getElementById('m-prod-title') || {}).value,
        price: (document.getElementById('m-prod-price') || {}).value,
        stock: document.getElementById('m-prod-stock')?.readOnly ? undefined : document.getElementById('m-prod-stock')?.value
      };
      activeModal = null;
      execDispatch(editingProductId ? 'product.update' : 'product.create', payload);
    });

    bindClick('modal-submit-order', () => {
      const productId = (document.getElementById('m-ord-productId') || {}).value;
      const buyerNick = (document.getElementById('m-ord-buyer') || {}).value;
      const quantity = (document.getElementById('m-ord-qty') || {}).value;
      activeModal = null;
      execDispatch('order.create', { productId, buyerNick, quantity });
    });

    const get = id => document.getElementById(id);
    const read = id => get(id)?.value;
    const bindTemplatePreview = (id, resolve) => {
      const field = get(id);
      if (!field) return;
      const preview = get(id + '-preview');
      field.onchange = () => {
        preview.textContent = resolve(field.value) || '';
        preview.hidden = !preview.textContent;
      };
      field.onchange();
    };
    for (const id of ['reply-bargain-template', 'reply-offline-template']) {
      bindTemplatePreview(id, value => Engine.getReplyTemplate(state, value)?.content);
    }
    const bargainMode = get('reply-bargain-mode');
    if (bargainMode) bargainMode.onchange = () => {
      const any = bargainMode.value === 'any';
      get('reply-bargain-keywords').disabled = any;
      get('reply-bargain-mode-note').textContent = any
        ? '不检查消息中的词语，买家发送任何文字内容，都使用上方模板回复。'
        : '买家消息包含下方任一关键词时，使用上方模板回复。';
    };
    for (const field of ['descriptionId', 'freightId', 'reviewId']) {
      bindTemplatePreview('product-template-' + field, value => getProductTemplateOptions(field).find(t => t.id === value)?.content);
    }
    const offlineMode = get('reply-offline-mode');
    if (offlineMode) {
      offlineMode.onchange = () => { get('reply-hours').hidden = offlineMode.value === 'always'; };
      offlineMode.onchange();
    }
    const bindProductForm = (formId, action, getPayload, notice) => {
      const form = get(formId);
      if (!form) return;
      form.oninput = () => { get('product-template-error').hidden = true; };
      form.onsubmit = event => {
        event.preventDefault();
        const result = Engine.dispatch(state, action, { id: editingProductId, ...getPayload() });
        if (!result.ok) {
          const error = get('product-template-error');
          error.textContent = result.error;
          error.hidden = false;
          return;
        }
        statusNotice = notice();
        activeModal = null;
        saveState();
        render();
      };
    };
    bindProductForm('product-reply-form', 'product.reply.save', () => ({
      bargainTemplateId: read('reply-bargain-template'), keywords: read('reply-bargain-keywords'), matchType: read('reply-bargain-mode'),
      offlineTemplateId: read('reply-offline-template'), offlineMode: read('reply-offline-mode'),
      onlineStart: read('reply-online-start'), onlineEnd: read('reply-online-end'), enableLive: Boolean(get('reply-enable-live')?.checked)
    }), () => state.common.automation.autoReplyEnabled === false ? '已保存智能回复 · 闲鱼自动回复总开关已关闭' : '已保存商品智能回复');
    bindProductForm('product-templates-form', 'product.templates.save', () => ({
      descriptionId: read('product-template-descriptionId'), freightId: read('product-template-freightId'), reviewId: read('product-template-reviewId')
    }), () => '已保存商品模板');

    bindClick('modal-submit-group', () => {
      const name = (document.getElementById('m-grp-name') || {}).value;
      const groupType = (document.getElementById('m-grp-type') || {}).value || 'normal';
      const k1 = (document.getElementById('m-grp-k1') || {}).value;
      const k2 = (document.getElementById('m-grp-k2') || {}).value;
      const c1 = Number((document.getElementById('m-grp-c1') || {}).value || 1);
      const c2 = Number((document.getElementById('m-grp-c2') || {}).value || 1);
      activeModal = null;
      execDispatch('kami.group.create', { name, groupType, items: [{ kindId: k1, count: c1 }, { kindId: k2, count: c2 }] });
      if (state.meta.activeView === 'groups' && state.meta.activeSubView === 'create') {
        execDispatch('nav.set', { section: 'kami', view: 'groups', subView: 'list' });
      }
    });

    const replyMode = document.getElementById('m-ar-mode');
    if (replyMode) replyMode.onchange = () => { document.getElementById('m-ar-kw').disabled = replyMode.value === 'any'; };
    bindClick('modal-submit-autoreply', () => {
      const scene = (document.getElementById('m-ar-scene') || {}).value;
      const keyword = (document.getElementById('m-ar-kw') || {}).value;
      const reply = (document.getElementById('m-ar-reply') || {}).value;
      const matchType = replyMode?.value || 'contains';
      const result = Engine.dispatch(state, 'common.autoreply.create', { scene, keyword, reply, matchType });
      if (result.ok) { activeModal = null; saveState(); statusNotice = '自动回复规则已保存'; render(); }
      else {
        const field = document.getElementById(!String(reply || '').trim() ? 'm-ar-reply' : 'm-ar-kw');
        field?.setCustomValidity(result.error); field?.reportValidity(); field?.setCustomValidity('');
      }
    });

    bindClick('modal-submit-buylimit', () => {
      const productId = (document.getElementById('m-bl-productId') || {}).value;
      const limitType = (document.getElementById('m-bl-limitType') || {}).value || 'quantity';
      const periodDays = (document.getElementById('m-bl-days') || {}).value;
      const periodUnit = (document.getElementById('m-bl-unit') || {}).value || 'day';
      const maxQuantity = (document.getElementById('m-bl-max') || {}).value;
      activeModal = null;
      execDispatch('common.buylimit.create', { productId, limitType, periodDays, periodValue: periodDays, periodUnit, maxQuantity });
      if (state.meta.activeView === 'buylimit' && state.meta.activeSubView === 'create') {
        execDispatch('nav.set', { section: 'common', view: 'buylimit', subView: 'list' });
      }
    });

    bindClick('modal-submit-blacklist', () => {
      const buyerNick = (document.getElementById('m-bk-nick') || {}).value;
      const handleMode = (document.getElementById('m-bk-mode') || {}).value || 'close_order';
      const reason = (document.getElementById('m-bk-reason') || {}).value;
      activeModal = null;
      execDispatch('common.blacklist.create', { buyerNick, handleMode, reason });
    });

    bindClick('modal-submit-order-remark', () => {
      const amount = Number((document.getElementById('m-rm-amount') || {}).value || 0);
      const flagColor = (document.getElementById('m-rm-flag') || {}).value;
      const sellerRemark = (document.getElementById('m-rm-text') || {}).value;
      const id = editingOrderId;
      activeModal = null;
      execDispatch('order.updateRemark', { id, amount, flagColor, sellerRemark });
    });

    bindClick('modal-cancel-order', () => {
      const id = editingOrderId;
      activeModal = null;
      execDispatch('order.cancel', { id, reason: '卖家关闭订单' });
    });

    bindClick('modal-submit-logistics', () => {
      const expressCompany = (document.getElementById('m-ship-company') || {}).value;
      const expressNo = (document.getElementById('m-ship-no') || {}).value;
      const id = editingOrderId;
      activeModal = null;
      execDispatch('order.virtualShip', { id, expressCompany, expressNo });
    });

    bindClick('modal-submit-refund', () => {
      const orderNo = (document.getElementById('m-rf-orderNo') || {}).value;
      const buyerNick = (document.getElementById('m-rf-buyerNick') || {}).value;
      const amount = Number((document.getElementById('m-rf-amount') || {}).value || 0);
      const reason = (document.getElementById('m-rf-reason') || {}).value;
      activeModal = null;
      execDispatch('refund.create', { orderNo, buyerNick, amount, reason });
    });

    // 表格行级通用 data-action 绑定
    qAll('[data-action]').forEach(el => {
      el.onclick = () => {
        const act = el.getAttribute('data-action');
        const id = el.getAttribute('data-id');
        if (act === 'bind-transfer') {
          bindingTransferId = id;
          activeModal = 'transferBind';
          return render();
        }
        if (act === 'copy-transfer') {
          const row = state.sales.transfers.find(t => t.id === id && t.status === 'draft');
          if (!row) return;
          const product = state.sales.products.find(p => p.id === row.productId);
          const copy = [product?.title || row.title, product?.desc, '售价：¥' + (product?.price ?? row.price), row.url].filter(Boolean).join('\n');
          const done = ok => { statusNotice = ok ? '已复制发布资料' : '复制失败，请从草稿箱手动复制'; render(); };
          const fallback = () => {
            const field = document.createElement('textarea');
            field.value = copy;
            field.style.cssText = 'position:fixed;opacity:0';
            document.body.append(field);
            field.select();
            try { done(document.execCommand('copy')); } catch (_) { done(false); }
            finally { field.remove(); }
          };
          if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(copy).then(() => done(true), fallback);
          return fallback();
        }
        if (act === 'sync-one-shop') return syncShopWithRemote(id);
        if (act === 'product.polishOne') return runProductOperation('polish', [id]);
        if (act === 'product.remoteOnline') return runProductOperation(state.sales.products.find(p => p.id === id)?.online ? 'offline' : 'online', [id]);
        if (act === 'common.automation.polishNow') return runShopPolishOperation(polishScopeShopIds(false));
        if (act === 'reauth-shop') {
          const shop = state.sales.shops.find(s => s.id === id);
          return openQrModal(shop ? shop.platform : 'xianyu', shop);
        }
        if (act === 'edit-shop') {
          editingShopId = id;
          activeModal = 'shopName';
          render();
          document.getElementById('m-shop-nick')?.focus();
          return;
        }
        if (act === 'config-product-consign') {
          preselectedProductIdForConsign = id;
          editingConsignId = '';
          consignDraft = null;
          activeModal = 'consignModal';
          return render();
        }
        if (act === 'config-product-reply' || act === 'config-product-templates') {
          editingProductId = id;
          activeModal = act === 'config-product-reply' ? 'productReply' : 'productTemplates';
          return render();
        }
        if (act === 'edit-product') {
          editingProductId = id;
          activeModal = 'productModal';
          return render();
        }
        if (act === 'edit-kind') {
          editingKindId = id;
          activeModal = 'kindModal';
          return render();
        }
        if (act === 'import-for-kind') {
          editingKindId = id;
          activeModal = 'importStockModal';
          return render();
        }
        if (act === 'view-kind-stock') {
          stockKindFilter = id;
          return execDispatch('nav.set', { section: 'kami', view: 'stock', subView: 'all' });
        }
        if (act === 'filter-kind-cat') {
          kindCategoryFilter = el.getAttribute('data-cat') || 'ALL';
          return execDispatch('nav.set', { section: 'kami', view: 'kinds', subView: 'list' });
        }
        if (act === 'edit-consign') {
          editingConsignId = id;
          consignDraft = null;
          activeModal = 'consignModal';
          return render();
        }
        if (act === 'consign-stage-toggle') {
          return execDispatch('kami.consign.toggle', { id, stage: el.getAttribute('data-stage') });
        }
        if (act === 'edit-template') {
          editingTemplateId = id;
          render();
          return document.getElementById('page-tpl-name')?.focus();
        }
        if (act === 'edit-freight') {
          editingFreightId = id;
          render();
          return document.getElementById('ft-name')?.focus();
        }
        if (act === 'edit-stmt-item') {
          editingStmtId = id;
          return render();
        }
        if (act === 'open-order-remark') {
          editingOrderId = id;
          activeModal = 'orderRemarkModal';
          return render();
        }
        if (act === 'open-order-logistics') {
          editingOrderId = id;
          activeModal = 'orderLogisticsModal';
          return render();
        }
        if (act === 'common.automation.toggle') {
          return execDispatch('common.automation.toggle', { key: el.getAttribute('data-key') });
        }
        if (act === 'kami.category.delete') {
          return execDispatch('kami.category.delete', { name: el.getAttribute('data-name') });
        }
        execDispatch(act, { id });
      };
    });

    // CSV 导出与 JSON 备份
    const exportOrdersCsvFn = () => {
      const rows = ['orderNo,platform,buyerNick,amount,status,deliveredCard,receiveGiftCard,rateGiftCard,createdAt'];
      for (const o of state.sales.orders) {
        rows.push(`${o.orderNo},${o.platform || 'xianyu'},"${o.buyerNick}",${o.amount},${o.status},"${o.deliveredCard || ''}","${o.receiveGiftCard || ''}","${o.rateGiftCard || ''}",${o.createdAt}`);
      }
      execDispatch('common.forms.record', { direction: 'export', module: '订单报表', fileName: `xianbao-orders-${Date.now()}.csv`, count: state.sales.orders.length });
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xianbao-orders-${Date.now()}.csv`;
      if (typeof a.click === 'function') a.click();
    };
    bindClick('btn-export-orders-csv', exportOrdersCsvFn);
    bindClick('btn-export-orders-csv-inline', exportOrdersCsvFn);

    bindClick('btn-export-records-csv', () => {
      const rows = ['id,orderNo,buyerNick,productTitle,kindName,trigger,cardSummary,createdAt'];
      for (const r of state.kami.records) {
        rows.push(`${r.id},${r.orderNo},"${r.buyerNick}","${r.productTitle}","${r.kindName}","${r.trigger}","${r.cardSummary}",${r.createdAt}`);
      }
      execDispatch('common.forms.record', { direction: 'export', module: '发货流水报表', fileName: `xianbao-records-${Date.now()}.csv`, count: state.kami.records.length });
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xianbao-records-${Date.now()}.csv`;
      if (typeof a.click === 'function') a.click();
    });

  }

  // Expose AX (Agent Experience) programmatic interface
  let lastBackgroundOrderCheck = 0;
  window.__XIANBAO_AGENT__ = {
    backgroundTick: () => {
      pollRemoteReplies().catch(() => {});
      if (Date.now() - lastBackgroundOrderCheck >= 10000) {
        lastBackgroundOrderCheck = Date.now();
        pollRemoteOrdersAndAutoDeliver().catch(() => {});
        automation?.maintenance().catch(() => {});
      }
    },
    version: Engine.APP_VERSION,
    getState: () => JSON.parse(JSON.stringify(state)),
    getMetrics: () => Engine.getOverviewMetrics(state),
    dispatch: (action, payload) => execDispatch(action, payload),
    navigate: (section, view, subView) => execDispatch('nav.set', { section, view, subView: subView || 'all' }),
    createShop: opts => execDispatch('shop.create', opts || {}),
    authorizeShopQr: opts => execDispatch('shop.authorizeQr', opts || {}),
    syncShop: shopId => syncShopWithRemote(shopId || 'ALL'),
    generateQr: platform => Platform ? Platform.generatePlatformQr(platform || 'xianyu') : null,
    createOrder: opts => execDispatch('order.create', opts || {}),
    confirmReceive: id => execDispatch('order.confirmReceive', { id }),
    confirmRate: (id, rateText) => execDispatch('order.confirmRate', { id, rateText }),
    swapOrderCard: id => execDispatch('order.swapCard', { id }),
    saveConsignForProduct: opts => execDispatch('kami.consign.saveForProduct', opts || {}),
    createTemplate: opts => execDispatch('kami.template.create', opts || {}),
    createStatement: opts => execDispatch('kami.statement.create', opts || {}),
    saveGlobalStatement: opts => execDispatch('kami.statement.save', opts || {}),
    importCards: (kindId, rawText) => execDispatch('kami.stock.import', { kindId, rawText }),
    takeCards: opts => execDispatch('kami.stock.take', opts || {}),
    recoverSessions: () => autoRecoverNativeSessions(),
    matchAutoReply: (message, shopId) => execDispatch('common.autoreply.match', { message, shopId }),
    runSelfTest: () => Engine.runSelfTest(),
    checkGitHubUpdate: async () => {
      try {
        const res = await fetch('https://raw.githubusercontent.com/yigeshiren971-dev/xianbao-auto-butler/main/latest-update.json');
        if (res.ok) {
          const data = await res.json();
          return execDispatch('common.automation.syncUpdate', { remoteVersion: data.version || state.meta.version });
        }
      } catch (_) {}
      return execDispatch('common.automation.syncUpdate', { remoteVersion: state.meta.version });
    }
  };

  Platform?.onImUpdate?.(({ sellerId }) => {
    pollRemoteReplies(sellerId).catch(() => {});
    pollRemoteOrdersAndAutoDeliver().catch(() => {});
  });
  render();
  if (typeof setTimeout === 'function' && !window.__XIANBAO_TEST_MODE__) {
    setTimeout(() => {
      autoRecoverNativeSessions().catch(() => {});
    }, 120);
    setTimeout(() => { pollRemoteReplies().catch(() => {}); }, 250);
  }
  if (typeof setInterval === 'function' && typeof window !== 'undefined' && window.navigator && !window.__XIANBAO_TEST_MODE__ && !window.__XIANBAO_NATIVE_SCHEDULER__) {
    const replyTimer = setInterval(() => { pollRemoteReplies().catch(() => {}); }, 2000);
    if (replyTimer && typeof replyTimer.unref === 'function') replyTimer.unref();
    const bgTimer = setInterval(() => {
      pollRemoteOrdersAndAutoDeliver().catch(() => {});
      automation?.maintenance().catch(() => {});
    }, 10000);
    if (bgTimer && typeof bgTimer.unref === 'function') bgTimer.unref();
  }
})();
