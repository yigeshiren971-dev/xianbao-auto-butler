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
          if (!parsed.meta.platformScope) parsed.meta.platformScope = 'ALL';
          if (!parsed.meta.activeSubView) parsed.meta.activeSubView = 'all';
          if (parsed.common.automation) {
            parsed.common.automation.currentVersion = Engine.APP_VERSION;
          }
          const initTpl = Engine.createInitialState();
          if (!parsed.kami.categories) parsed.kami.categories = initTpl.kami.categories;
          if (!parsed.kami.statements) parsed.kami.statements = initTpl.kami.statements;
          if (!parsed.sales.republishRules) parsed.sales.republishRules = [];
          if (!parsed.sales.automaticRules) parsed.sales.automaticRules = [];
          if (!parsed.sales.addressChanges) parsed.sales.addressChanges = [];
          if (!parsed.sales.freightTemplates) parsed.sales.freightTemplates = [];
          if (!parsed.sales.addresses) parsed.sales.addresses = [];
          if (!parsed.sales.autoRefundRules) parsed.sales.autoRefundRules = [];
          if (!parsed.sales.transfers) parsed.sales.transfers = [];
          if (!parsed.common.worryFree) parsed.common.worryFree = initTpl.common.worryFree;
          if (!parsed.common.forms) parsed.common.forms = [];
          if (!parsed.common.accounts) parsed.common.accounts = [];
          if (!parsed.common.soundConfig) parsed.common.soundConfig = initTpl.common.soundConfig;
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
  let secNavCollapsed = false;
  let searchQuery = '';
  let activeModal = null;
  let editingShopId = '';
  let editingProductId = '';
  let editingKindId = '';
  let editingConsignId = '';
  let editingGroupId = '';
  let editingTemplateId = '';
  let editingOrderId = '';
  let preselectedProductIdForConsign = '';
  let shopPlatFilter = 'ALL';
  let prodPlatFilter = 'ALL';
  let prodShopFilter = 'ALL';
  let orderPlatFilter = 'ALL';
  let orderShopFilter = 'ALL';
  let refundPlatFilter = 'ALL';
  let kindCategoryFilter = 'ALL';
  let stockStatusFilter = 'ALL';
  let stockKindFilter = 'ALL';
  let templateTypeFilter = 'ALL';
  let autoReplySceneFilter = 'ALL';
  let lastTakenCardsText = '';
  let statusNotice = '闲管家工作台就绪 · 实时守护中';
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

  // ==================== 1:1 闲管家双栏菜单结构（销售管理 / 常用功能 / 卡密仓库 / 系统其他） ====================
  const FIRST_NAV_MODULES = [
    {
      id: 'sales',
      title: '销售管理',
      icon: '<svg class="first-nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6L3.5 2.5H12.5L14 6"/><path d="M2.5 6V13.5H13.5V6"/><path d="M6 13.5V9.5H10V13.5"/></svg>',
      items: [
        { section: 'sales', view: 'overview', defaultSub: 'dashboard', label: '统计' },
        { section: 'sales', view: 'shops', defaultSub: 'xianyu', label: '店铺' },
        { section: 'sales', view: 'products', defaultSub: 'on-sale', label: '商品' },
        { section: 'sales', view: 'orders', defaultSub: 'all', label: '订单' },
        { section: 'sales', view: 'refunds', defaultSub: 'all', label: '售后' },
        { section: 'sales', view: 'transfer', defaultSub: 'taobao', label: '搬家' }
      ]
    },
    {
      id: 'common',
      title: '常用功能',
      icon: '<svg class="first-nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>',
      items: [
        { section: 'common', view: 'buylimit', defaultSub: 'list', label: '限购' },
        { section: 'common', view: 'autoreply', defaultSub: 'list', label: '自动回复' },
        { section: 'common', view: 'worryfree', defaultSub: 'config', label: '无忧卖' },
        { section: 'common', view: 'blacklist', defaultSub: 'list', label: '黑名单' },
        { section: 'common', view: 'forms', defaultSub: 'export', label: '报表' },
        { section: 'common', view: 'automation', defaultSub: 'tasks', label: '任务' }
      ]
    },
    {
      id: 'kami',
      title: '卡密仓库',
      icon: '<svg class="first-nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M2 6.5H14M5 10H8"/></svg>',
      items: [
        { section: 'kami', view: 'kinds', defaultSub: 'list', label: '卡种' },
        { section: 'kami', view: 'stock', defaultSub: 'all', label: '库存' },
        { section: 'kami', view: 'consign', defaultSub: 'xianyu-list', label: '发货' },
        { section: 'kami', view: 'groups', defaultSub: 'list', label: '组合' },
        { section: 'kami', view: 'templates', defaultSub: 'all', label: '模板' },
        { section: 'kami', view: 'records', defaultSub: 'all', label: '记录' },
        { section: 'kami', view: 'recycle', defaultSub: 'all', label: '回收站' }
      ]
    },
    {
      id: 'system',
      title: '系统其他',
      icon: '<svg class="first-nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="2.3"/><path d="M8 2V3.8M8 12.2V14M2 8H3.8M12.2 8H14"/></svg>',
      items: [
        { section: 'common', view: 'settings', defaultSub: 'general', label: '配置' },
        { section: 'common', view: 'accounts', defaultSub: 'list', label: '账号' },
        { section: 'common', view: 'logs', defaultSub: 'all', label: '日志' },
        { section: 'common', view: 'portability', defaultSub: 'backup', label: '客户端' }
      ]
    }
  ];

  function getSecNavConfig(section, view) {
    const prods = state.sales.products || [];
    const ords = state.sales.orders || [];
    const rfs = state.sales.refunds || [];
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
          { id: 'wait-pay', label: '待付款', badge: ords.filter(o => o.status === 'wait_pay').length },
          { id: 'wait-send', label: '待发货', badge: ords.filter(o => o.status === 'pending_ship').length },
          { id: 'sended', label: '已发货', badge: ords.filter(o => o.status === 'shipped').length },
          { id: 'refunding', label: '退款中', badge: ords.filter(o => o.status === 'refunded').length },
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
          { id: 'return', label: '退货退款' },
          { id: 'compensation', label: '协商赔付' },
          { id: 'dispute', label: '小法庭纠纷' },
          { id: 'complaint', label: '消保投诉' }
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
          { id: 'curio', label: '闲鱼文玩搬家' }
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
    if (section === 'kami' && view === 'templates') {
      return {
        title: '通用模板',
        items: [
          { id: 'all', label: '全部模板', badge: state.kami.templates.length },
          { id: 'message', label: '发货消息模板' },
          { id: 'description', label: '商品详情模板' },
          { id: 'shipping', label: '免物流运费模板' },
          { id: 'autorate', label: '自动评价模板' }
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
          { id: 'polish', label: '定时擦亮设置' }
        ]
      };
    }
    if (section === 'common' && view === 'settings') {
      return {
        title: '系统配置',
        items: [
          { id: 'general', label: '基础参数设置' },
          { id: 'sound', label: '声音提醒配置' }
        ]
      };
    }
    if (section === 'common' && view === 'accounts') {
      return {
        title: '系统账号',
        items: [
          { id: 'list', label: '子账号列表', badge: (state.common.accounts || []).length },
          { id: 'roles', label: '角色权限说明' }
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
      title: '客户端管理',
      items: [
        { id: 'backup', label: '数据备份与迁移' },
        { id: 'client', label: '版本与热更新' }
      ]
    };
  }

  function renderBrandLogoSvg(size = 36) {
    return `
      <svg class="brand-logo-svg" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="xb-bg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFE60F"/>
            <stop offset="100%" stop-color="#FFB800"/>
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#xb-bg)" stroke="#333333" stroke-width="2.5"/>
        <path d="M15 24C15 20.134 18.134 17 22 17H42C45.866 17 49 20.134 49 24V38C49 44.6274 43.6274 50 37 50H27C20.3726 50 15 44.6274 15 38V24Z" fill="#333333"/>
        <path d="M34.5 14L22.5 32.5H31.5L28.5 49L42.5 29.5H33L34.5 14Z" fill="#FFE60F" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="49" cy="15" r="4" fill="#49CC6A" stroke="#333333" stroke-width="1.5"/>
      </svg>
    `;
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
      qrModalState.nick = existingShop.nick;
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
      if (prof.nick) qrModalState.nick = prof.nick;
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
      remoteItems: remote.remoteItems,
      remoteOrders: remote.remoteOrders,
      remoteRefunds: remote.remoteRefunds
    });

    if (authOut && authOut.ok && authOut.sync) {
      await pushAutoDeliveredOrders(authOut.shop, authOut.sync.autoDeliveredList);
      statusNotice = `已授权并同步 [${authOut.shop.nick}] · 商品 ${authOut.sync.syncedProducts || 0} · 订单 ${authOut.sync.syncedOrders || 0}`;
      render();
    }
    return authOut;
  }

  async function pushAutoDeliveredOrders(shop, autoDeliveredList) {
    if (!Platform || !shop || !Array.isArray(autoDeliveredList) || !autoDeliveredList.length) return;
    for (const item of autoDeliveredList) {
      const ord = state.sales.orders.find(o => o.id === item.orderId || o.orderNo === item.orderNo);
      if (ord) {
        try {
          await Platform.deliverRemoteOrder(shop, ord, item.message);
        } catch (_) {}
      }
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
            const sOut = Engine.dispatch(state, 'shop.sync', {
              id: s.id,
              cookies: rem.cookies,
              remoteProfile: rem.remoteProfile,
              remoteItems: rem.remoteItems,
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
      } catch (_) {}
    }
    const out = execDispatch('shop.sync', {
      id: shop.id,
      cookies: rem.cookies,
      remoteProfile: rem.remoteProfile,
      remoteItems: rem.remoteItems,
      remoteOrders: rem.remoteOrders,
      remoteRefunds: rem.remoteRefunds
    });
    if (out && out.ok) {
      await pushAutoDeliveredOrders(shop, out.autoDeliveredList);
      statusNotice = `已同步 [${shop.nick}] · 商品 ${out.syncedProducts || 0} · 订单 ${out.syncedOrders || 0}`;
      render();
    }
    return out;
  }

  async function autoRecoverNativeSessions() {
    if (!Platform || typeof Platform.harvestNativeCookies !== 'function') {
      return { ok: false, recovered: 0 };
    }
    let recovered = 0;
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
            remoteItems: rem.remoteItems,
            remoteOrders: rem.remoteOrders,
            remoteRefunds: rem.remoteRefunds
          });
          if (authOut && authOut.ok) {
            recovered++;
            statusNotice = `已同步店铺 [${authOut.shop.nick}] · 在售商品 ${state.sales.products.filter(p => p.shopId === authOut.shop.id).length}`;
          }
        }
      } catch (_) {}
    }
    if (recovered > 0) {
      saveState();
      render();
    } else if (state.sales.shops.length > 0) {
      for (const s of state.sales.shops) {
        if (s.cookies || s.sellerId || s.memberId) {
          try {
            const rem = await Platform.fetchShopRemoteData(s);
            Engine.dispatch(state, 'shop.sync', {
              id: s.id,
              cookies: rem.cookies || s.cookies,
              remoteProfile: rem.remoteProfile,
              remoteItems: rem.remoteItems,
              remoteOrders: rem.remoteOrders,
              remoteRefunds: rem.remoteRefunds
            });
            saveState();
            render();
          } catch (_) {}
        }
      }
    }
    return { ok: true, recovered };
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

  // ==================== 1:1 闲管家顶栏 (.top-header) + 双栏导航 (.left-aside) ====================
  function renderTopHeader() {
    const pScope = state.meta.platformScope || 'ALL';
    const currentShop = state.sales.shops[0];
    const userDisplayName = currentShop ? currentShop.nick : '未绑定店铺';
    const pendingRefundCount = state.sales.refunds.filter(r => r.status === 'pending').length;
    const pendingOrderCount = state.sales.orders.filter(o => o.status === 'pending_ship').length;
    const noticeCount = pendingRefundCount + pendingOrderCount;

    return `
      <header class="top-header">
        <div class="logo-ads">
          <div class="brand-box" data-nav="sales:overview:dashboard">
            ${renderBrandLogoSvg(36)}
            <div class="brand-title-group">
              <div class="brand-main-name">
                闲宝自动管家
                <span class="brand-edition-tag">旗舰版 v${esc(state.meta.version)}</span>
              </div>
              <div class="brand-sub-desc">闲鱼 · 淘宝全自动发卡与智能店群工作台</div>
            </div>
          </div>

          <div class="platform-switcher" title="切换平台工作流">
            <button class="plat-tab ${pScope === 'ALL' ? 'active' : ''}" data-plat-scope="ALL">全部平台 (${state.sales.shops.length})</button>
            <button class="plat-tab ${pScope === 'xianyu' ? 'active' : ''}" data-plat-scope="xianyu">闲鱼工作台</button>
            <button class="plat-tab ${pScope === 'taobao' ? 'active' : ''}" data-plat-scope="taobao">淘宝工作台</button>
          </div>
        </div>

        <div class="menu-header">
          <div class="menu-item">
            <div class="menu-item-box highlight-btn" id="top-btn-qr-xianyu">+ 扫码授权闲鱼</div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box outline-btn" id="top-btn-qr-taobao">+ 授权淘宝店</div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box" id="top-btn-sync-all">
              <span>一键同步店铺</span>
            </div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box" data-nav="sales:orders:wait-send">
              <span>待发订单</span>
              ${pendingOrderCount > 0 ? `<span class="info-num">${pendingOrderCount}</span>` : ''}
            </div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box" data-nav="sales:refunds:all">
              <span>通知消息</span>
              ${noticeCount > 0 ? `<span class="info-num">${noticeCount}</span>` : '<span class="info-num" style="background:#49cc6a">0</span>'}
            </div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box" data-nav="common:portability:client">
              <span>客户端</span>
            </div>
          </div>
          <div class="menu-item">
            <div class="menu-item-box" data-nav="common:autoreply:list">
              <span>IM自动回复</span>
            </div>
          </div>
          <div class="user-info" data-nav="sales:shops:xianyu" title="点击管理授权店铺">
            <div class="user-avatar">${esc(userDisplayName.slice(0, 1).toUpperCase())}</div>
            <div class="user-name-text">${esc(userDisplayName)}</div>
          </div>
        </div>
      </header>
    `;
  }

  function renderLeftAside() {
    const activeSection = state.meta.activeSection || 'sales';
    const activeView = state.meta.activeView || 'overview';
    const activeSubView = state.meta.activeSubView || 'all';
    const secConfig = getSecNavConfig(activeSection, activeView);

    const firstNavHtml = FIRST_NAV_MODULES.map(mod => {
      const isModActive = mod.items.some(it => it.section === activeSection && it.view === activeView);
      const childrenHtml = mod.items.map(it => {
        const isItemActive = it.section === activeSection && it.view === activeView;
        return `
          <li class="sub-nav-item">
            <span class="sub-nav ${isItemActive ? 'is-active' : ''}" data-nav="${it.section}:${it.view}:${it.defaultSub}">
              <span class="normal-sec">${esc(it.label)}</span>
            </span>
          </li>
        `;
      }).join('');

      return `
        <div class="first-nav-item ${isModActive ? 'is-active' : ''}">
          <div class="el-submenu__title">
            ${mod.icon}
            <span>${esc(mod.title)}</span>
          </div>
          <ul class="el-menu">
            ${childrenHtml}
          </ul>
        </div>
      `;
    }).join('');

    const secItemsHtml = (secConfig.items || []).map(item => {
      const isActive = activeSubView === item.id || (activeSubView === 'all' && secConfig.items[0] && secConfig.items[0].id === item.id && !secConfig.items.some(x => x.id === activeSubView));
      return `
        <div class="first-sec ${isActive ? 'is-active' : ''}" data-sub-nav="${esc(item.id)}">
          <span>${esc(item.label)}</span>
          ${item.badge != null ? `<span class="sec-badge">${item.badge}</span>` : ''}
        </div>
      `;
    }).join('');

    const secGroupsHtml = (secConfig.groups || []).map(grp => {
      const hasActiveChild = grp.children.some(c => c.id === activeSubView);
      const childrenHtml = grp.children.map(ch => `
        <div class="thr-item ${activeSubView === ch.id ? 'is-active' : ''}" data-sub-nav="${esc(ch.id)}">
          <span>${esc(ch.label)}</span>
          ${ch.badge != null ? `<span class="sec-badge">${ch.badge}</span>` : ''}
        </div>
      `).join('');
      return `
        <div class="thr-group">
          <div class="thr-group-title ${hasActiveChild ? 'is-active-parent' : ''}">
            <span>${esc(grp.title)}</span>
            <span style="font-size:11px;color:#666">▾</span>
          </div>
          <div class="thr-group-body">
            ${childrenHtml}
          </div>
        </div>
      `;
    }).join('');

    return `
      <aside class="left-aside">
        <div class="first-nav">
          <div class="first-nav-groups">
            ${firstNavHtml}
          </div>
          <div class="im-wrape" data-nav="common:autoreply:list" title="打开IM智能客服与自动回复">
            <div class="im-left">
              <span>💬</span>
              <span>IM消息</span>
            </div>
            <span class="info-num" style="background:#49cc6a">${state.common.autoReplies.length}</span>
          </div>
        </div>

        <div class="sec-nav ${secNavCollapsed ? 'collapsed' : ''}">
          <div class="sec-nav-head">${esc(secConfig.title)}</div>
          <div class="sec-nav-body">
            ${secItemsHtml}
            ${secGroupsHtml}
          </div>
        </div>

        <div class="fold-btn" id="btn-toggle-sec-nav" title="折叠/展开二级子菜单">
          ${secNavCollapsed ? '›' : '‹'}
        </div>
      </aside>
    `;
  }

  // ==================== 销售管理 1：统计总览 (overview) ====================
  function renderOverview() {
    const m = Engine.getOverviewMetrics(state);
    const shops = state.sales.shops.filter(s => matchPlatformScope(s.platform));
    const recentRecords = state.kami.records.slice(0, 8);

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span>今日成交额 (GMV)</span><span class="xgj-tag yellow">实时</span></div>
          <div class="kpi-value">¥${m.totalRevenue.toFixed(2)}</div>
          <div class="kpi-foot">闲鱼店铺 ${m.xianyuShops} 家 · 淘宝店铺 ${m.taobaoShops} 家</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label"><span>订单自动发货率</span><span class="xgj-tag blue">三段式</span></div>
          <div class="kpi-value">${m.deliveredOrders} / ${m.totalOrders}</div>
          <div class="kpi-foot">收货/好评自动赠礼 ${m.giftDispatchedCount} 次 · 耗时 ${m.avgLatency}ms</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label"><span>卡密仓库可用库存</span><span class="xgj-tag green">自动去重</span></div>
          <div class="kpi-value">${m.unsoldCards}</div>
          <div class="kpi-foot">累计已售出 ${m.soldCards} 张 · 卡种 ${state.kami.kinds.length} 个</div>
        </div>
        <div class="kpi-card orange">
          <div class="kpi-label"><span>在售商品与待办售后</span><span class="xgj-tag orange">守护中</span></div>
          <div class="kpi-value">${state.sales.products.filter(p => p.online).length}</div>
          <div class="kpi-foot">待处理退款 ${m.pendingRefunds} 笔 · 自动回复 ${state.common.autoReplies.length} 条</div>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">已授权店铺实时运行状态</div>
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
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr>
                  <th>平台</th>
                  <th>店铺名称 / 会员名</th>
                  <th>卖家ID (UID)</th>
                  <th>在售商品数</th>
                  <th>付款自动发货</th>
                  <th>自动擦亮</th>
                  <th>今日成交</th>
                  <th>最近同步时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${shops.map(s => {
                  const prodCount = state.sales.products.filter(p => p.shopId === s.id).length;
                  return `
                    <tr>
                      <td><span class="xgj-tag ${s.platform === 'taobao' ? 'orange' : 'yellow'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                      <td><strong>${esc(s.nick)}</strong><div style="font-size:11.5px;color:#888">账号: ${esc(s.memberId || s.accountNick || '—')}</div></td>
                      <td class="mono">${esc(s.sellerId || s.memberId || '—')}</td>
                      <td><strong>${prodCount}</strong> 件</td>
                      <td><span class="xgj-tag ${s.autoDeliver ? 'green' : 'gray'}">${s.autoDeliver ? '已开启' : '已暂停'}</span></td>
                      <td><span class="xgj-tag ${s.autoPolish ? 'blue' : 'gray'}">${s.autoPolish ? '已开启' : '已关闭'}</span></td>
                      <td class="price-red">¥${Number(s.todayRevenue || 0).toFixed(2)} (${s.todayOrders || 0}单)</td>
                      <td style="color:#888;font-size:12px">${esc(s.lastSyncAt || '—')}</td>
                      <td>
                        <button class="link-btn" data-action="sync-one-shop" data-id="${s.id}">同步商品</button>
                        <button class="link-btn" data-nav="sales:products:on-sale">查看商品</button>
                        <button class="link-btn" data-nav="kami:consign:${s.platform === 'taobao' ? 'taobao-list' : 'xianyu-list'}">发货设置</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">最近自动发货与赠礼流水（付款发货 / 收货赠送 / 好评赠送）</div>
          <button class="btn btn-sm" data-nav="kami:records:all">查看全部记录</button>
        </div>
        ${recentRecords.length === 0 ? `
          <div class="empty-box" style="padding:20px">暂无自动发货流水，买家拍下付款后系统将毫秒级自动发卡并在此展示。</div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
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
                ${recentRecords.map(r => `
                  <tr>
                    <td><span class="xgj-tag ${r.stage === 'receive_gift' ? 'blue' : r.stage === 'rate_gift' ? 'orange' : 'green'}">${esc(r.trigger || '付款后发货')}</span></td>
                    <td class="mono">${esc(r.orderNo)}</td>
                    <td>${esc(r.buyerNick)}</td>
                    <td>${esc(r.productTitle)}</td>
                    <td>${esc(r.kindName)}</td>
                    <td class="mono" style="font-size:12px">${esc(r.cardSummary)}</td>
                    <td class="mono">${r.latencyMs || 1}ms</td>
                    <td style="color:#888;font-size:12px">${esc(r.createdAt)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 2：店铺管理 (shops) ====================
  function renderShops() {
    const sub = state.meta.activeSubView || 'xianyu';
    const list = state.sales.shops.filter(s => {
      if (sub === 'xianyu') return (s.platform || 'xianyu') === 'xianyu';
      if (sub === 'taobao') return s.platform === 'taobao';
      return matchPlatformScope(s.platform);
    });

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'xianyu' ? 'btn-primary' : ''}" data-sub-nav="xianyu">闲鱼店铺 (${state.sales.shops.filter(s => (s.platform || 'xianyu') === 'xianyu').length})</button>
          <button class="btn ${sub === 'taobao' ? 'btn-primary' : ''}" data-sub-nav="taobao">淘宝店铺 (${state.sales.shops.filter(s => s.platform === 'taobao').length})</button>
          <button class="btn ${sub === 'detail' ? 'btn-primary' : ''}" data-sub-nav="detail">店铺详情与授权凭证</button>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-shop-qr-xianyu">+ 扫码授权闲鱼</button>
          <button class="btn" id="btn-shop-qr-taobao">+ 扫码授权淘宝</button>
          <button class="btn" id="btn-shop-sync-all">一键同步全部店铺</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">${sub === 'taobao' ? '淘宝授权店铺列表' : sub === 'detail' ? '店铺授权详情与接口参数' : '闲鱼授权店铺列表'}</div>
          <span style="font-size:12px;color:#888">支持手机 APP 扫码免密登录与 Cookie 持久化自动续期</span>
        </div>
        ${list.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前分类下暂无已授权店铺</div>
            <div class="empty-desc">点击右上角扫码授权按钮，使用闲鱼或手机淘宝 APP 扫码即可自动绑定店铺并拉取在售商品。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr>
                  <th>平台</th>
                  <th>店铺名称</th>
                  <th>会员账号 / UID</th>
                  <th>授权状态</th>
                  <th>在售商品</th>
                  <th>自动发货</th>
                  <th>自动擦亮</th>
                  <th>最近同步</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(s => {
                  const prodCount = state.sales.products.filter(p => p.shopId === s.id).length;
                  return `
                    <tr>
                      <td><span class="xgj-tag ${s.platform === 'taobao' ? 'orange' : 'yellow'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                      <td><strong>${esc(s.nick)}</strong></td>
                      <td class="mono">${esc(s.memberId)} ${s.sellerId ? `<span style="color:#999">(${esc(s.sellerId)})</span>` : ''}</td>
                      <td><span class="xgj-tag ${s.online ? 'green' : 'red'}">${s.online ? '已授权在线' : '已离线'}</span></td>
                      <td><strong>${prodCount}</strong> 件</td>
                      <td>
                        <button class="btn btn-sm ${s.autoDeliver ? 'btn-primary' : ''}" data-action="shop.toggleAutoDeliver" data-id="${s.id}">
                          ${s.autoDeliver ? '自动发货:开' : '自动发货:关'}
                        </button>
                      </td>
                      <td>
                        <button class="btn btn-sm ${s.autoPolish ? 'btn-primary' : ''}" data-action="shop.toggleAutoPolish" data-id="${s.id}">
                          ${s.autoPolish ? '自动擦亮:开' : '自动擦亮:关'}
                        </button>
                      </td>
                      <td style="font-size:12px;color:#888">${esc(s.lastSyncAt || '—')}</td>
                      <td>
                        <button class="link-btn" data-action="sync-one-shop" data-id="${s.id}">立即同步</button>
                        <button class="link-btn" data-action="reauth-shop" data-id="${s.id}">重绑/更新</button>
                        <button class="link-btn" data-action="edit-shop" data-id="${s.id}">编辑</button>
                        <button class="link-btn danger" data-action="shop.delete" data-id="${s.id}">解绑</button>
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

  // ==================== 销售管理 3：商品管理 (products, 含 16 个子页面) ====================
  function renderProducts() {
    const sub = state.meta.activeSubView || 'on-sale';

    // 功能操作子页面 1：循环发布 (republish)
    if (sub === 'republish') {
      const rules = state.sales.republishRules || [];
      return `
        <div class="xgj-filter-bar">
          <div class="filter-group">
            <strong>商品循环发布任务</strong>
            <span style="color:#888;font-size:12px">定时重发宝贝以获取闲鱼最新曝光流，支持重发后自动删除旧链接</span>
          </div>
          <button class="btn btn-primary" id="btn-add-republish">+ 新增循环发布任务</button>
        </div>
        <div class="xgj-card">
          <div class="form-grid-2" style="margin-bottom:14px;background:#fafafa;padding:14px;border-radius:8px">
            <div class="form-row">
              <label>选择目标商品</label>
              <select class="xgj-select" id="rp-productId">
                ${state.sales.products.map(p => `<option value="${p.id}">${esc(p.title)} (¥${p.price})</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>循环间隔 (小时) 与执行时段</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="rp-hours" type="number" value="24" style="width:100px" />
                <input class="xgj-input" id="rp-window" value="09:00 - 23:00" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-republish">保存循环规则</button>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr><th>规则ID</th><th>关联商品</th><th>循环周期</th><th>生效时段</th><th>删旧留新</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${rules.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">暂无循环发布规则，可在上方选择商品立即创建</td></tr>` : rules.map(r => {
                  const prod = state.sales.products.find(p => p.id === r.productId);
                  return `
                    <tr>
                      <td class="mono">${esc(r.id)}</td>
                      <td><strong>${esc(prod ? prod.title : '全部在售商品')}</strong></td>
                      <td>每 ${r.intervalHours} 小时</td>
                      <td>${esc(r.timeWindow)}</td>
                      <td><span class="xgj-tag green">自动删旧</span></td>
                      <td><span class="xgj-tag ${r.enabled ? 'yellow' : 'gray'}">${r.enabled ? '运行中' : '已暂停'}</span></td>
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
        <div class="xgj-filter-bar">
          <div class="filter-group">
            <strong>自动上下架与售罄自动补货规则</strong>
          </div>
        </div>
        <div class="xgj-card">
          <div class="form-grid-2" style="margin-bottom:14px;background:#fafafa;padding:14px;border-radius:8px">
            <div class="form-row">
              <label>计划名称</label>
              <input class="xgj-input" id="at-name" value="早晚高峰自动上下架计划" />
            </div>
            <div class="form-row">
              <label>每日上架时间 / 下架时间</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="at-up" value="08:30" style="width:110px" />
                <input class="xgj-input" id="at-down" value="01:30" style="width:110px" />
                <button class="btn btn-primary" id="btn-save-automatic">+ 添加计划</button>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr><th>计划编号</th><th>计划名称</th><th>定时上架</th><th>定时下架</th><th>售罄自动补货</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${rules.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">暂无定时上下架计划</td></tr>` : rules.map(r => `
                  <tr>
                    <td class="mono">${esc(r.id)}</td>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td class="mono">${esc(r.upTime)}</td>
                    <td class="mono">${esc(r.downTime)}</td>
                    <td><span class="xgj-tag green">开启</span></td>
                    <td><span class="xgj-tag ${r.enabled ? 'yellow' : 'gray'}">${r.enabled ? '已启用' : '已停用'}</span></td>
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

    // 商品常规列表与 12 个状态子视图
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
      'specs': '多规格库存管理',
      'export': '商品导出记录',
      'import': '商品导入记录'
    };

    const filtered = state.sales.products.filter(p => {
      if (!matchPlatformScope(p.platform)) return false;
      if (prodShopFilter !== 'ALL' && p.shopId !== prodShopFilter) return false;
      if (sub === 'on-sale' || sub === 'all' || sub === 'specs' || sub === 'export' || sub === 'import') {
        if (sub === 'on-sale') return p.online !== false;
        return true;
      }
      if (sub === 'manual-down') return !p.online || p.listType === 'manual-down';
      return p.listType === sub;
    }).filter(p => !searchQuery || p.title.toLowerCase().includes(searchQuery.toLowerCase()) || String(p.xianyuItemId || '').includes(searchQuery));

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <div class="filter-item">
            <span>所属店铺</span>
            <select class="xgj-select" id="filter-prod-shop">
              <option value="ALL">全部店铺</option>
              ${state.sales.shops.map(s => `<option value="${s.id}" ${prodShopFilter === s.id ? 'selected' : ''}>${esc(s.nick)}</option>`).join('')}
            </select>
          </div>
          <div class="filter-item">
            <span>商品搜索</span>
            <input class="xgj-input" id="global-search-input" placeholder="输入商品标题或宝贝ID..." value="${esc(searchQuery)}" style="width:210px" />
          </div>
          <button class="btn btn-primary" id="btn-prod-query">查询</button>
          <button class="btn" id="btn-prod-reset">重置</button>
        </div>

        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-product">+ 发布/登记商品</button>
          <button class="btn" id="btn-batch-polish-all">一键擦亮全部</button>
          <button class="btn" id="btn-batch-online-all">批量上架</button>
          <button class="btn" id="btn-batch-offline-all">批量下架</button>
          <button class="btn" id="btn-sync-shop-items">从平台同步商品</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">${esc(subTitleMap[sub] || '销售中商品')}（共 ${filtered.length} 件）</div>
          <div class="filter-group">
            <span style="font-size:12px;color:#888">支持直接切换绑定发卡卡种与配置三段式自动发货</span>
          </div>
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前「${esc(subTitleMap[sub] || '商品')}」列表暂无数据</div>
            <div class="empty-desc">您可以点击「从平台同步商品」拉取已授权店铺的在售宝贝，或点击「+ 发布/登记商品」新建。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr>
                  <th>平台 / 店铺</th>
                  <th>商品标题 / 平台宝贝ID</th>
                  <th>售价</th>
                  <th>库存 / 销量</th>
                  <th>想要 / 浏览</th>
                  <th>绑定自动发卡种</th>
                  <th>三段式发货状态</th>
                  <th>上架状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(p => {
                  const shop = state.sales.shops.find(s => s.id === p.shopId);
                  const rule = state.kami.consignRules.find(r => r.productId === p.id);
                  return `
                    <tr>
                      <td>
                        <span class="xgj-tag ${p.platform === 'taobao' ? 'orange' : 'yellow'}">${p.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <div style="font-size:12px;color:#666;margin-top:3px">${esc(shop ? shop.nick : '默认店')}</div>
                      </td>
                      <td>
                        <strong>${esc(p.title)}</strong>
                        <div class="mono" style="font-size:11.5px;color:#999">ID: ${esc(p.xianyuItemId || p.id)} · ${esc(p.specText || '默认规格')}</div>
                      </td>
                      <td class="price-red">¥${Number(p.price || 0).toFixed(2)}</td>
                      <td>库存 <strong>${p.stock}</strong> / 已售 ${p.sales || 0}</td>
                      <td style="font-size:12px;color:#666">${p.wantCnt || 0}想要 / ${p.browseCnt || 0}浏览</td>
                      <td>
                        <select class="xgj-select prod-bind-kind-select" data-id="${p.id}" style="height:28px;font-size:12px;width:145px">
                          <option value="">-- 未绑定卡种 --</option>
                          ${state.kami.kinds.map(k => `<option value="${k.id}" ${p.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        ${rule ? `
                          <span class="xgj-tag green">付款秒发</span>
                          ${rule.receiveGiftEnabled ? '<span class="xgj-tag blue">收货赠</span>' : ''}
                          ${rule.rateGiftEnabled ? '<span class="xgj-tag orange">好评赠</span>' : ''}
                        ` : '<span class="xgj-tag gray">未配规则</span>'}
                      </td>
                      <td>
                        <button class="btn btn-sm ${p.online ? 'btn-primary' : ''}" data-action="product.toggleOnline" data-id="${p.id}">
                          ${p.online ? '销售中' : '已下架'}
                        </button>
                      </td>
                      <td>
                        <button class="link-btn" data-action="config-product-consign" data-id="${p.id}">三段发货</button>
                        <button class="link-btn" data-action="product.polishOne" data-id="${p.id}">擦亮</button>
                        <button class="link-btn" data-action="edit-product" data-id="${p.id}">编辑</button>
                        <button class="link-btn danger" data-action="product.delete" data-id="${p.id}">删除</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div class="xgj-pagination">
            <span>共 ${filtered.length} 条商品记录</span>
            <div class="pager-btns"><span class="pager-num">1</span></div>
          </div>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 4：订单管理 (orders, 含 17 个子页面) ====================
  function renderOrders() {
    const sub = state.meta.activeSubView || 'all';

    // 功能操作：运费模板 (freight)
    if (sub === 'freight') {
      const list = state.sales.freightTemplates || [];
      return `
        <div class="xgj-card">
          <div class="xgj-card-header">
            <div class="xgj-card-title">运费模板管理（虚拟免物流 / 包邮模板）</div>
          </div>
          <div class="form-grid-2" style="margin-bottom:14px;background:#fafafa;padding:14px;border-radius:8px">
            <div class="form-row">
              <label>模板名称</label>
              <input class="xgj-input" id="ft-name" value="全国0元包邮 · 虚拟卡密免物流" />
            </div>
            <div class="form-row">
              <label>运费金额 (元) 与说明</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="ft-fee" type="number" value="0" style="width:100px" />
                <input class="xgj-input" id="ft-remark" value="付款后系统自动发卡" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-freight">+ 保存运费模板</button>
              </div>
            </div>
          </div>
          <table class="xgj-table">
            <thead><tr><th>编号</th><th>模板名称</th><th>计费方式</th><th>运费</th><th>说明</th><th>操作</th></tr></thead>
            <tbody>
              ${list.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:#999;padding:20px">默认启用全国0元免物流虚拟发货，可在上方添加自定义运费模板</td></tr>` : list.map(t => `
                <tr>
                  <td class="mono">${esc(t.id)}</td>
                  <td><strong>${esc(t.name)}</strong></td>
                  <td><span class="xgj-tag green">包邮/免物流</span></td>
                  <td class="price-red">¥${Number(t.fee || 0).toFixed(2)}</td>
                  <td>${esc(t.remark)}</td>
                  <td><button class="link-btn danger" data-action="order.freight.delete" data-id="${t.id}">删除</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // 功能操作：地址库管理 (addresses)
    if (sub === 'addresses') {
      const addrs = state.sales.addresses || [];
      return `
        <div class="xgj-card">
          <div class="xgj-card-header"><div class="xgj-card-title">卖家发货/退货地址库管理</div></div>
          <div class="form-grid-2" style="margin-bottom:14px;background:#fafafa;padding:14px;border-radius:8px">
            <div class="form-row">
              <label>联系人 / 联系电话</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="ad-contact" placeholder="联系人姓名" value="售后仓管" />
                <input class="xgj-input" id="ad-phone" placeholder="手机号" value="13800008888" />
              </div>
            </div>
            <div class="form-row">
              <label>省市区与详细地址</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="ad-detail" placeholder="详细地址" value="浙江省杭州市余杭区五常大道电商园" style="flex:1" />
                <button class="btn btn-primary" id="btn-save-address">+ 新增地址</button>
              </div>
            </div>
          </div>
          <table class="xgj-table">
            <thead><tr><th>编号</th><th>联系人</th><th>电话</th><th>详细地址</th><th>默认</th><th>操作</th></tr></thead>
            <tbody>
              ${addrs.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:#999;padding:20px">暂无退货地址记录</td></tr>` : addrs.map(a => `
                <tr>
                  <td class="mono">${esc(a.id)}</td>
                  <td><strong>${esc(a.contact)}</strong></td>
                  <td class="mono">${esc(a.phone)}</td>
                  <td>${esc(a.detail)}</td>
                  <td><span class="xgj-tag yellow">默认地址</span></td>
                  <td><button class="link-btn danger" data-action="order.address.delete" data-id="${a.id}">删除</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // 常规订单列表（支持全部/待付款/待发货/已发货/退款中/交易成功/已评价/交易关闭/闲鱼订单/淘宝订单/批量发货等）
    const statusMap = {
      'wait-pay': 'wait_pay',
      'wait-send': 'pending_ship',
      'batch-ship': 'pending_ship',
      'sended': 'shipped',
      'refunding': 'refunded',
      'success': 'completed',
      'rated': 'rated',
      'closed': 'closed',
      'blocked': 'blocked'
    };

    const filtered = state.sales.orders.filter(o => {
      if (!matchPlatformScope(o.platform)) return false;
      if (sub === 'xianyu') return (o.platform || 'xianyu') === 'xianyu';
      if (sub === 'taobao') return o.platform === 'taobao';
      if (statusMap[sub]) return o.status === statusMap[sub];
      return true;
    }).filter(o => !searchQuery || o.orderNo.toLowerCase().includes(searchQuery.toLowerCase()) || o.buyerNick.toLowerCase().includes(searchQuery.toLowerCase()));

    const statusBadge = st => {
      const map = {
        pending_ship: ['orange', '待发货'],
        shipped: ['blue', '已发货'],
        completed: ['green', '交易成功'],
        rated: ['yellow', '已评价'],
        refunded: ['red', '已退款'],
        blocked: ['red', '风控拦截'],
        closed: ['gray', '交易关闭']
      };
      const [cls, txt] = map[st] || ['gray', st];
      return `<span class="xgj-tag ${cls}">${txt}</span>`;
    };

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'all' ? 'btn-primary' : ''}" data-sub-nav="all">全部 (${state.sales.orders.length})</button>
          <button class="btn ${sub === 'wait-send' ? 'btn-primary' : ''}" data-sub-nav="wait-send">待发货 (${state.sales.orders.filter(o => o.status === 'pending_ship').length})</button>
          <button class="btn ${sub === 'sended' ? 'btn-primary' : ''}" data-sub-nav="sended">已发货 (${state.sales.orders.filter(o => o.status === 'shipped').length})</button>
          <button class="btn ${sub === 'success' ? 'btn-primary' : ''}" data-sub-nav="success">交易成功 (${state.sales.orders.filter(o => o.status === 'completed').length})</button>
          <button class="btn ${sub === 'rated' ? 'btn-primary' : ''}" data-sub-nav="rated">已评价 (${state.sales.orders.filter(o => o.status === 'rated').length})</button>
          <button class="btn ${sub === 'xianyu' ? 'btn-primary' : ''}" data-sub-nav="xianyu">闲鱼单</button>
          <button class="btn ${sub === 'taobao' ? 'btn-primary' : ''}" data-sub-nav="taobao">淘宝单</button>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-create-order">+ 手动登记真实订单</button>
          <button class="btn" id="btn-batch-ship-orders">一键批量发货</button>
          <button class="btn" id="btn-export-orders-csv">导出订单CSV</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">闲鱼 / 淘宝全渠道订单列表（支持付款秒发 · 收货后赠送 · 好评后赠送）</div>
          <input class="xgj-input" id="order-search-input" placeholder="搜索订单号或买家昵称..." value="${esc(searchQuery)}" style="width:220px" />
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前筛选条件下暂无订单记录</div>
            <div class="empty-desc">同步店铺后真实订单会自动进入此列表并触发三段式发卡；也可点击「+ 手动登记真实订单」录入线下/补发订单。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr>
                  <th>平台 / 订单号</th>
                  <th>买家昵称</th>
                  <th>商品名称</th>
                  <th>实付金额</th>
                  <th>订单状态</th>
                  <th>阶段1：付款发卡</th>
                  <th>阶段2：收货赠礼</th>
                  <th>阶段3：好评赠礼</th>
                  <th>卖家备注</th>
                  <th>全功能操作</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(o => {
                  const prod = state.sales.products.find(p => p.id === o.productId);
                  return `
                    <tr>
                      <td>
                        <span class="xgj-tag ${o.platform === 'taobao' ? 'orange' : 'yellow'}">${o.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <div class="mono" style="font-size:12px;margin-top:2px">${esc(o.orderNo)}</div>
                      </td>
                      <td><strong>${esc(o.buyerNick)}</strong></td>
                      <td>${esc(prod ? prod.title : '店铺商品')}</td>
                      <td class="price-red">¥${Number(o.amount || 0).toFixed(2)} × ${o.quantity || 1}</td>
                      <td>${statusBadge(o.status)}</td>
                      <td class="mono" style="font-size:11.5px;max-width:160px;word-break:break-all">${esc(o.deliveredCard || '待发放')}</td>
                      <td class="mono" style="font-size:11.5px;color:#0984e3">${esc(o.receiveGiftCard || '—')}</td>
                      <td class="mono" style="font-size:11.5px;color:#e67e22">${esc(o.rateGiftCard || '—')}</td>
                      <td style="font-size:12px;color:#666">${esc(o.sellerRemark || '—')}</td>
                      <td>
                        <button class="link-btn" data-action="order.deliverManual" data-id="${o.id}">秒发</button>
                        <button class="link-btn" data-action="order.swapCard" data-id="${o.id}">换卡</button>
                        <button class="link-btn" data-action="order.confirmReceive" data-id="${o.id}">确认收货(赠)</button>
                        <button class="link-btn" data-action="order.confirmRate" data-id="${o.id}">好评(赠)</button>
                        <button class="link-btn" data-action="open-order-remark" data-id="${o.id}">备注/改价</button>
                        <button class="link-btn" data-action="open-order-logistics" data-id="${o.id}">物流</button>
                        <button class="link-btn danger" data-action="order.blacklistBuyer" data-id="${o.id}">拉黑</button>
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

  // ==================== 销售管理 5：售后管理 (refunds, 含 9 个子页面) ====================
  function renderRefunds() {
    const sub = state.meta.activeSubView || 'all';

    if (sub === 'auto-config') {
      const rules = state.sales.autoRefundRules || [];
      return `
        <div class="xgj-card">
          <div class="xgj-card-header"><div class="xgj-card-title">自动同意退款与退卡回库策略设置</div></div>
          <div class="form-grid-2" style="margin-bottom:14px;background:#fafafa;padding:14px;border-radius:8px">
            <div class="form-row">
              <label>策略名称</label>
              <input class="xgj-input" id="af-name" value="未发货仅退款自动秒退并回收卡密" />
            </div>
            <div class="form-row">
              <label>最大自动退款限额 (元)</label>
              <div style="display:flex;gap:8px">
                <input class="xgj-input" id="af-max" type="number" value="100" style="width:120px" />
                <button class="btn btn-primary" id="btn-save-auto-refund">+ 保存自动售后策略</button>
              </div>
            </div>
          </div>
          <table class="xgj-table">
            <thead><tr><th>编号</th><th>策略名称</th><th>适用类型</th><th>金额上限</th><th>自动退卡回库</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              ${rules.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:20px">已默认开启未发货自动同意退款，可在上方新增自定义规则</td></tr>` : rules.map(r => `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td><strong>${esc(r.name)}</strong></td>
                  <td>未发货仅退款</td>
                  <td class="price-red">≤ ¥${r.maxAmount}</td>
                  <td><span class="xgj-tag green">自动回库</span></td>
                  <td><span class="xgj-tag yellow">已启用</span></td>
                  <td><button class="link-btn danger" data-action="refund.autoConfig.delete" data-id="${r.id}">删除</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    const list = state.sales.refunds.filter(r => {
      if (!matchPlatformScope(r.platform)) return false;
      if (sub === 'wait-deliver') return r.cardStatus === 'unsold';
      if (sub === 'already-deliver') return r.cardStatus !== 'unsold';
      return true;
    });

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'all' ? 'btn-primary' : ''}" data-sub-nav="all">全部售后 (${state.sales.refunds.length})</button>
          <button class="btn ${sub === 'wait-deliver' ? 'btn-primary' : ''}" data-sub-nav="wait-deliver">未发货仅退款</button>
          <button class="btn ${sub === 'already-deliver' ? 'btn-primary' : ''}" data-sub-nav="already-deliver">已发货仅退款</button>
          <button class="btn ${sub === 'auto-config' ? 'btn-primary' : ''}" data-sub-nav="auto-config">自动退款设置</button>
        </div>
        <button class="btn btn-primary" id="btn-new-refund">+ 登记售后退款单</button>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">售后维权与退单自动退卡回库列表</div>
        </div>
        ${list.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前暂无售后退款工单</div>
            <div class="empty-desc">买家发起退款后将在此展示，点击「同意并退卡回库」可将已发卡密重置为未售状态并提升为优先发卡。</div>
          </div>
        ` : `
          <table class="xgj-table">
            <thead>
              <tr><th>售后单号</th><th>关联订单号</th><th>买家昵称</th><th>退款金额</th><th>退款原因</th><th>卡密状态</th><th>处理状态</th><th>操作</th></tr>
            </thead>
            <tbody>
              ${list.map(r => `
                <tr>
                  <td class="mono">${esc(r.refundNo)}</td>
                  <td class="mono">${esc(r.orderNo)}</td>
                  <td>${esc(r.buyerNick)}</td>
                  <td class="price-red">¥${Number(r.amount || 0).toFixed(2)}</td>
                  <td>${esc(r.reason)}</td>
                  <td><span class="xgj-tag ${r.cardStatus === 'returned' ? 'green' : 'orange'}">${r.cardStatus === 'returned' ? '已回库' : '已发卡'}</span></td>
                  <td><span class="xgj-tag ${r.status === 'agreed' ? 'green' : r.status === 'rejected' ? 'red' : 'yellow'}">${r.status === 'agreed' ? '已同意退款' : r.status === 'rejected' ? '已拒绝' : '待处理'}</span></td>
                  <td>
                    <button class="link-btn" data-action="refund.agreeAndReturnCard" data-id="${r.id}">同意并退卡回库</button>
                    <button class="link-btn danger" data-action="refund.reject" data-id="${r.id}">拒绝退款</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>
    `;
  }

  // ==================== 销售管理 6：跨平台商品搬家 (transfer: 淘宝/拼多多/1688/文玩) ====================
  function renderTransfer() {
    const sub = state.meta.activeSubView || 'taobao';
    const platTitleMap = {
      taobao: '淘宝/天猫商品一键搬家至闲鱼',
      pdd: '拼多多商品一键搬家至闲鱼',
      alibaba: '1688批发商品一键搬家至闲鱼',
      curio: '闲鱼文玩/卡券商品一键搬家'
    };
    const transfers = (state.sales.transfers || []).filter(t => !sub || t.sourcePlatform === sub || sub === 'all');

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'taobao' ? 'btn-primary' : ''}" data-sub-nav="taobao">淘宝搬家</button>
          <button class="btn ${sub === 'pdd' ? 'btn-primary' : ''}" data-sub-nav="pdd">拼多多搬家</button>
          <button class="btn ${sub === 'alibaba' ? 'btn-primary' : ''}" data-sub-nav="alibaba">1688搬家</button>
          <button class="btn ${sub === 'curio' ? 'btn-primary' : ''}" data-sub-nav="curio">闲鱼文玩搬家</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">${esc(platTitleMap[sub] || '跨平台商品采集搬家')}</div>
        </div>
        <div class="form-grid-2" style="background:#fafafa;padding:16px;border-radius:8px;margin-bottom:16px">
          <div class="form-row">
            <label>源商品链接与采集标题</label>
            <input class="xgj-input" id="tf-url" placeholder="粘贴淘宝 / 拼多多 / 1688 商品链接..." />
            <input class="xgj-input" id="tf-title" placeholder="搬家后商品标题（选填，留空自动提取）" style="margin-top:6px" />
          </div>
          <div class="form-row">
            <label>发布目标店铺、售价与绑定卡种</label>
            <div style="display:flex;gap:8px">
              <select class="xgj-select" id="tf-shopId" style="flex:1">
                ${state.sales.shops.map(s => `<option value="${s.id}">${esc(s.nick)}</option>`).join('')}
              </select>
              <input class="xgj-input" id="tf-price" type="number" step="0.1" value="19.9" style="width:90px" />
              <select class="xgj-select" id="tf-kindId" style="flex:1">
                <option value="">-- 关联卡种 --</option>
                ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
              </select>
            </div>
            <button class="btn btn-primary" id="btn-submit-transfer" data-source="${esc(sub)}" style="margin-top:8px;width:100%">一键采集并发布到闲鱼商品库</button>
          </div>
        </div>

        <table class="xgj-table">
          <thead><tr><th>搬家单号</th><th>来源平台</th><th>采集商品标题</th><th>设定售价</th><th>生成商品ID</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>
            ${transfers.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">暂无搬家记录，在上方输入链接与标题即可一键生成闲鱼在售商品</td></tr>` : transfers.map(t => `
              <tr>
                <td class="mono">${esc(t.id)}</td>
                <td><span class="xgj-tag yellow">${esc(t.sourcePlatform.toUpperCase())}</span></td>
                <td><strong>${esc(t.title)}</strong><div style="font-size:11px;color:#999">${esc(t.url)}</div></td>
                <td class="price-red">¥${Number(t.price || 0).toFixed(2)}</td>
                <td class="mono">${esc(t.productId)}</td>
                <td style="font-size:12px;color:#888">${esc(t.createdAt)}</td>
                <td>
                  <button class="link-btn" data-nav="sales:products:on-sale">查看商品</button>
                  <button class="link-btn danger" data-action="service.transfer.delete" data-id="${t.id}">删除记录</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==================== 卡密仓库 1：卡种管理 (kinds) ====================
  function renderKinds() {
    const sub = state.meta.activeSubView || 'list';
    const categories = state.kami.categories || ['默认分类'];
    const filtered = state.kami.kinds.filter(k => kindCategoryFilter === 'ALL' || k.category === kindCategoryFilter);

    if (sub === 'categories') {
      return `
        <div class="xgj-card">
          <div class="xgj-card-header">
            <div class="xgj-card-title">卡种分类管理</div>
            <div style="display:flex;gap:8px">
              <input class="xgj-input" id="new-cat-name" placeholder="输入新卡种分类名称..." />
              <button class="btn btn-primary" id="btn-add-category">+ 新增分类</button>
            </div>
          </div>
          <table class="xgj-table">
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
      `;
    }

    return `
      <div class="xgj-filter-bar">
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

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">卡种列表（支持固定卡密 / 循环卡密 / 图文直发 / 自定义API接口）</div>
        </div>
        ${filtered.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">暂未创建卡种</div>
            <div class="empty-desc">点击右上角「+ 创建卡种」设置卡种名称、发卡顺序（顺序FIFO/倒序LIFO/随机）、去重与预警阈值。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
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
                      <td><strong>${esc(k.name)}</strong><div class="mono" style="font-size:11px;color:#999">${esc(k.id)}</div></td>
                      <td><span class="xgj-tag gray">${esc(k.category || '默认分类')}</span></td>
                      <td><span class="xgj-tag blue">${esc(typeMap[k.type] || '固定卡密')}</span></td>
                      <td>${esc(orderMap[k.dispatchOrder || 'fifo'])}</td>
                      <td><strong style="color:${st.lowStock ? '#ff4f24' : '#27ae60'}">${st.unsold}</strong> 张 ${st.lowStock ? '<span class="xgj-tag red">库存预警</span>' : ''}</td>
                      <td>${st.sold} 张</td>
                      <td>≤ ${st.warnThreshold}</td>
                      <td><span class="xgj-tag ${k.dedup !== false ? 'green' : 'gray'}">${k.dedup !== false ? '开启去重' : '允许重复'}</span></td>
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

  // ==================== 卡密仓库 2：卡密库存与导卡/提卡 (stock) ====================
  function renderStock() {
    const sub = state.meta.activeSubView || 'all';
    const effStatus = sub === 'unsold' ? 'unsold' : sub === 'sold' ? 'sold' : stockStatusFilter;
    const list = state.kami.stock.filter(s => {
      if (stockKindFilter !== 'ALL' && s.kindId !== stockKindFilter) return false;
      if (effStatus !== 'ALL' && s.status !== effStatus) return false;
      return true;
    });

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <div class="filter-item">
            <span>所属卡种</span>
            <select class="xgj-select" id="filter-stock-kind">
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
          <button class="btn" id="btn-stock-copy-kind">复制卡密到其他卡种</button>
          <button class="btn btn-danger" id="btn-stock-clear-sold">一键清理已售卡密</button>
        </div>
      </div>

      ${lastTakenCardsText ? `
        <div class="xgj-card" style="border:1px solid #ffac05;background:#fffef6">
          <div class="xgj-card-header">
            <div class="xgj-card-title">最近一次手动提卡结果（可直接复制发送给买家）</div>
            <button class="btn btn-sm" id="btn-clear-taken-text">关闭提示</button>
          </div>
          <pre class="mono" style="background:#fff;padding:10px;border-radius:6px;border:1px solid #eee;white-space:pre-wrap">${esc(lastTakenCardsText)}</pre>
        </div>
      ` : ''}

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">卡密库存明细列表（共 ${list.length} 张）</div>
        </div>
        ${list.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">当前筛选条件下暂无卡密库存</div>
            <div class="empty-desc">点击「+ 批量导入卡密」支持「卡号 密码」或「卡号----密码」批量粘贴导入并自动执行 MD5 去重。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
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
                      <td><span class="xgj-tag ${s.status === 'unsold' ? 'green' : 'gray'}">${s.status === 'unsold' ? '未售可用' : '已售出'}</span></td>
                      <td>
                        <button class="btn btn-sm ${s.priority ? 'btn-primary' : ''}" data-action="kami.stock.togglePriority" data-id="${s.id}">
                          ${s.priority ? '优先发卡' : '普通'}
                        </button>
                      </td>
                      <td class="mono" style="font-size:12px">${s.orderNo ? `${esc(s.orderNo)} (${esc(s.buyerNick)})` : '—'}</td>
                      <td style="font-size:12px;color:#888">${esc(s.soldAt || s.createdAt)}</td>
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

  // ==================== 卡密仓库 3：自动发货设置（闲鱼发货 + 淘宝发货 + 三段式规则 + 发货声明） ====================
  function renderConsign() {
    const sub = state.meta.activeSubView || 'xianyu-list';
    const isTaobao = sub.startsWith('taobao');
    const platKey = isTaobao ? 'taobao' : 'xianyu';

    // 子视图：闲鱼发货声明 / 淘宝发货声明
    if (sub === 'xianyu-stmt' || sub === 'taobao-stmt') {
      const stmt = (state.kami.statements && state.kami.statements[platKey]) || { enabled: true, position: 'bottom', content: '' };
      return `
        <div class="xgj-card">
          <div class="xgj-card-header">
            <div class="xgj-card-title">${isTaobao ? '淘宝全局发货声明设置' : '闲鱼全局发货声明设置'}</div>
          </div>
          <div class="form-row">
            <label>是否开启全局发货声明</label>
            <div>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input type="checkbox" id="stmt-enabled" ${stmt.enabled !== false ? 'checked' : ''} />
                <span>在自动发货消息末尾自动追加防骗与售后免责声明</span>
              </label>
            </div>
          </div>
          <div class="form-row">
            <label>发货声明内容</label>
            <textarea class="xgj-textarea" id="stmt-content">${esc(stmt.content)}</textarea>
          </div>
          <div style="margin-top:12px">
            <button class="btn btn-primary" id="btn-save-global-stmt" data-platform="${platKey}">保存${isTaobao ? '淘宝' : '闲鱼'}发货声明</button>
          </div>
        </div>
      `;
    }

    const rules = state.kami.consignRules.filter(r => {
      if (sub === 'taobao-list' || sub === 'taobao-edit') return r.platform === 'taobao';
      if (sub === 'xianyu-list' || sub === 'xianyu-edit') return (r.platform || 'xianyu') === 'xianyu';
      return matchPlatformScope(r.platform);
    });

    const contentModeLabel = m => ({ kind: '卡种发卡', group: '组合发卡', text: '固定文本/网盘', api: '自定义API' }[m] || '卡种发卡');
    const deliveryModeLabel = m => ({ virtual_and_im: '自动发货+聊天发卡', im_only: '仅聊天窗口发卡', status_only: '仅修改发货状态' }[m] || '自动发货+聊天发卡');

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'xianyu-list' ? 'btn-primary' : ''}" data-sub-nav="xianyu-list">闲鱼发货设置 (${state.kami.consignRules.filter(r => (r.platform || 'xianyu') === 'xianyu').length})</button>
          <button class="btn ${sub === 'taobao-list' ? 'btn-primary' : ''}" data-sub-nav="taobao-list">淘宝发货设置 (${state.kami.consignRules.filter(r => r.platform === 'taobao').length})</button>
          <button class="btn ${sub === 'xianyu-stmt' ? 'btn-primary' : ''}" data-sub-nav="xianyu-stmt">闲鱼发货声明</button>
          <button class="btn ${sub === 'taobao-stmt' ? 'btn-primary' : ''}" data-sub-nav="taobao-stmt">淘宝发货声明</button>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-consign-rule" data-platform="${platKey}">+ 新增三段式发货设置</button>
          <button class="btn" id="btn-sync-postscript-all" data-platform="${platKey}">一键同步发货附言</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">${isTaobao ? '淘宝自动发货设置' : '闲鱼自动发货设置'}（完整支持：付款后发货 + 收货后赠送 + 好评后赠送）</div>
        </div>
        ${rules.length === 0 ? `
          <div class="empty-box">
            <div class="empty-title">暂无自动发货设置</div>
            <div class="empty-desc">点击右上角「+ 新增三段式发货设置」为商品配置付款后发货、收货后自动赠送、好评后自动赠送规则。</div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="xgj-table">
              <thead>
                <tr>
                  <th>平台 / 规则名称</th>
                  <th>关联商品</th>
                  <th>内容方式 / 发货方式</th>
                  <th>阶段1：付款后发货</th>
                  <th>阶段2：收货后赠送</th>
                  <th>阶段3：好评后赠送</th>
                  <th>发货附言与声明</th>
                  <th>累计触发</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${rules.map(r => {
                  const prod = state.sales.products.find(p => p.id === r.productId);
                  const kind = state.kami.kinds.find(k => k.id === r.targetId);
                  const grp = state.kami.groups.find(g => g.id === r.targetId);
                  const rcvKind = state.kami.kinds.find(k => k.id === r.receiveGiftTargetId);
                  const rateKind = state.kami.kinds.find(k => k.id === r.rateGiftTargetId);
                  return `
                    <tr>
                      <td>
                        <span class="xgj-tag ${r.platform === 'taobao' ? 'orange' : 'yellow'}">${r.platform === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <div style="font-weight:600;margin-top:3px">${esc(r.name)}</div>
                      </td>
                      <td><strong>${esc(prod ? prod.title : '未绑定商品')}</strong></td>
                      <td>
                        <span class="xgj-tag blue">${esc(contentModeLabel(r.contentMode || r.targetType))}</span>
                        <div style="font-size:11.5px;color:#666;margin-top:3px">${esc(deliveryModeLabel(r.deliveryMode))}</div>
                      </td>
                      <td>
                        <button class="btn btn-sm ${r.paidEnabled !== false ? 'btn-primary' : ''}" data-action="consign-stage-toggle" data-id="${r.id}" data-stage="paid">
                          ${r.paidEnabled !== false ? '付款发:开' : '付款发:关'}
                        </button>
                        <div style="font-size:11.5px;color:#666;margin-top:3px">${esc(grp ? grp.name : kind ? kind.name : r.fixedText || '默认卡种')}</div>
                      </td>
                      <td>
                        <button class="btn btn-sm ${r.receiveGiftEnabled ? 'btn-primary' : ''}" data-action="consign-stage-toggle" data-id="${r.id}" data-stage="receive">
                          ${r.receiveGiftEnabled ? '收货赠:开' : '收货赠:关'}
                        </button>
                        <div style="font-size:11.5px;color:#0984e3;margin-top:3px">${r.receiveGiftEnabled ? esc(rcvKind ? rcvKind.name : r.receiveGiftText || '赠品卡种') : '未开启'}</div>
                      </td>
                      <td>
                        <button class="btn btn-sm ${r.rateGiftEnabled ? 'btn-primary' : ''}" data-action="consign-stage-toggle" data-id="${r.id}" data-stage="rate">
                          ${r.rateGiftEnabled ? '好评赠:开' : '好评赠:关'}
                        </button>
                        <div style="font-size:11.5px;color:#e67e22;margin-top:3px">${r.rateGiftEnabled ? esc(rateKind ? rateKind.name : r.rateGiftText || '好评赠卡') : '未开启'}</div>
                      </td>
                      <td style="font-size:12px;max-width:160px">
                        <div>附言: ${esc(r.postscript || '无')}</div>
                        <div style="color:#888">声明: ${r.statementEnabled !== false ? '已启用' : '关闭'}</div>
                      </td>
                      <td class="mono">发 ${r.hitCount || 0} / 赠 ${(r.receiveGiftCount || 0) + (r.rateGiftCount || 0)}</td>
                      <td>
                        <button class="link-btn" data-action="edit-consign" data-id="${r.id}">编辑三段配置</button>
                        <button class="link-btn" data-action="kami.consign.copy" data-id="${r.id}">复制</button>
                        <button class="link-btn danger" data-action="kami.consign.delete" data-id="${r.id}">删除</button>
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

  // ==================== 卡密仓库 4：组合卡种 (groups) ====================
  function renderGroups() {
    const list = state.kami.groups;
    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <strong>组合卡种管理（多卡种 N+M 捆绑自动发货）</strong>
        </div>
        <button class="btn btn-primary" id="btn-new-group">+ 创建组合卡种</button>
      </div>
      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>组合编号</th><th>组合名称</th><th>包含子卡种与配比</th><th>累计发放次数</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:#999;padding:24px">暂无组合卡种，点击右上角「+ 创建组合卡种」可将主卡种与赠品卡种打包一次发放</td></tr>` : list.map(g => {
              const desc = (g.items || []).map(it => {
                const k = state.kami.kinds.find(x => x.id === it.kindId);
                return `${k ? k.name : it.kindId} × ${it.count}`;
              }).join(' ＋ ');
              return `
                <tr>
                  <td class="mono">${esc(g.id)}</td>
                  <td><strong>${esc(g.name)}</strong></td>
                  <td>${esc(desc)}</td>
                  <td class="mono">${g.dispatchedCount || 0} 次</td>
                  <td><span class="xgj-tag ${g.enabled ? 'green' : 'gray'}">${g.enabled ? '已启用' : '已停用'}</span></td>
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
    `;
  }

  // ==================== 卡密仓库 5：通用模板 (templates) ====================
  function renderTemplates() {
    const sub = state.meta.activeSubView || 'all';
    const effType = ['message', 'description', 'shipping', 'autorate'].includes(sub) ? sub : templateTypeFilter;
    const list = state.kami.templates.filter(t => effType === 'ALL' || (t.type || 'message') === effType);
    const typeName = t => ({ message: '发货消息模板', description: '商品详情模板', shipping: '免物流运费模板', autorate: '自动回评模板' }[t] || '发货消息模板');

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${effType === 'ALL' ? 'btn-primary' : ''}" data-sub-nav="all">全部模板 (${state.kami.templates.length})</button>
          <button class="btn ${effType === 'message' ? 'btn-primary' : ''}" data-sub-nav="message">发货消息模板</button>
          <button class="btn ${effType === 'description' ? 'btn-primary' : ''}" data-sub-nav="description">商品详情模板</button>
          <button class="btn ${effType === 'shipping' ? 'btn-primary' : ''}" data-sub-nav="shipping">免物流运费模板</button>
          <button class="btn ${effType === 'autorate' ? 'btn-primary' : ''}" data-sub-nav="autorate">自动评价模板</button>
        </div>
        <button class="btn btn-primary" id="btn-new-template">+ 新建内容模板</button>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">内容模板列表（支持中英文变量：{卡号} {卡密} {订单号} {商品标题} {买家昵称} {实付金额}）</div>
        </div>
        <table class="xgj-table">
          <thead><tr><th>模板编号</th><th>模板类型</th><th>模板名称</th><th>模板内容预览</th><th>默认</th><th>操作</th></tr></thead>
          <tbody>
            ${list.map(t => `
              <tr>
                <td class="mono">${esc(t.id)}</td>
                <td><span class="xgj-tag blue">${esc(typeName(t.type))}</span></td>
                <td><strong>${esc(t.name)}</strong></td>
                <td class="mono" style="font-size:12px;max-width:360px">${esc(t.content)}</td>
                <td>${t.isDefault ? '<span class="xgj-tag yellow">默认模板</span>' : `<button class="link-btn" data-action="kami.template.setDefault" data-id="${t.id}">设为默认</button>`}</td>
                <td>
                  <button class="link-btn" data-action="edit-template" data-id="${t.id}">编辑</button>
                  <button class="link-btn" data-action="kami.template.copy" data-id="${t.id}">复制</button>
                  <button class="link-btn danger" data-action="kami.template.delete" data-id="${t.id}">删除</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==================== 卡密仓库 6：发货记录 (records) ====================
  function renderRecords() {
    const sub = state.meta.activeSubView || 'all';
    const list = state.kami.records.filter(r => sub === 'all' || r.stage === sub);
    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${sub === 'all' ? 'btn-primary' : ''}" data-sub-nav="all">全部记录 (${state.kami.records.length})</button>
          <button class="btn ${sub === 'paid' ? 'btn-primary' : ''}" data-sub-nav="paid">付款后发货</button>
          <button class="btn ${sub === 'receive_gift' ? 'btn-primary' : ''}" data-sub-nav="receive_gift">收货后赠送</button>
          <button class="btn ${sub === 'rate_gift' ? 'btn-primary' : ''}" data-sub-nav="rate_gift">好评后赠送</button>
          <button class="btn ${sub === 'manual' ? 'btn-primary' : ''}" data-sub-nav="manual">手动提卡</button>
        </div>
        <button class="btn" id="btn-export-records-csv">导出发货流水CSV</button>
      </div>
      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>流水号</th><th>触发阶段</th><th>订单号</th><th>买家</th><th>商品标题</th><th>卡种/组合</th><th>发放卡密</th><th>耗时</th><th>时间</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="9" style="text-align:center;color:#999;padding:24px">暂无发货记录</td></tr>` : list.map(r => `
              <tr>
                <td class="mono">${esc(r.id)}</td>
                <td><span class="xgj-tag ${r.stage === 'receive_gift' ? 'blue' : r.stage === 'rate_gift' ? 'orange' : 'green'}">${esc(r.trigger)}</span></td>
                <td class="mono">${esc(r.orderNo)}</td>
                <td>${esc(r.buyerNick)}</td>
                <td>${esc(r.productTitle)}</td>
                <td>${esc(r.kindName)}</td>
                <td class="mono" style="font-size:12px">${esc(r.cardSummary)}</td>
                <td class="mono">${r.latencyMs || 1}ms</td>
                <td style="font-size:12px;color:#888">${esc(r.createdAt)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==================== 卡密仓库 7：回收站 (recycle) ====================
  function renderRecycle() {
    const list = state.kami.recycle;
    return `
      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">卡密回收站（共 ${list.length} 张可恢复卡密）</div>
        </div>
        <table class="xgj-table">
          <thead><tr><th>编号</th><th>原卡种</th><th>卡号</th><th>卡密</th><th>回收原因</th><th>回收时间</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">回收站为空</td></tr>` : list.map(r => {
              const kind = state.kami.kinds.find(k => k.id === r.kindId);
              return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td>${esc(kind ? kind.name : r.kindId)}</td>
                  <td class="mono">${esc(r.cardNo)}</td>
                  <td class="mono">${esc(r.cardPwd)}</td>
                  <td>${esc(r.reason)}</td>
                  <td style="font-size:12px;color:#888">${esc(r.deletedAt)}</td>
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
    `;
  }

  // ==================== 常用功能与系统配置全套视图 ====================
  function renderAutoReply() {
    const sub = state.meta.activeSubView || 'list';
    const effScene = ['consult', 'unpaid', 'received', 'aftersale'].includes(sub) ? sub : autoReplySceneFilter;
    const list = state.common.autoReplies.filter(r => effScene === 'ALL' || (r.scene || 'consult') === effScene);
    const sceneLabel = s => ({ consult: '售前咨询', unpaid: '拍下未付款催付', received: '确认收货关怀', aftersale: '售后安抚' }[s] || '售前咨询');

    return `
      <div class="xgj-filter-bar">
        <div class="filter-group">
          <button class="btn ${effScene === 'ALL' ? 'btn-primary' : ''}" data-sub-nav="list">全部规则 (${state.common.autoReplies.length})</button>
          <button class="btn ${effScene === 'consult' ? 'btn-primary' : ''}" data-sub-nav="consult">售前咨询</button>
          <button class="btn ${effScene === 'unpaid' ? 'btn-primary' : ''}" data-sub-nav="unpaid">未付款催付</button>
          <button class="btn ${effScene === 'received' ? 'btn-primary' : ''}" data-sub-nav="received">收货好评关怀</button>
          <button class="btn ${effScene === 'aftersale' ? 'btn-primary' : ''}" data-sub-nav="aftersale">售后安抚</button>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-new-autoreply">+ 新增自动回复规则</button>
          <button class="btn" id="btn-import-preset-autoreply">一键导入闲管家标准客服词库</button>
        </div>
      </div>

      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">IM 智能自动回复在线演练测试</div>
        </div>
        <div style="display:flex;gap:10px;align-items:center">
          <select class="xgj-select" id="ar-test-scene" style="width:140px">
            <option value="consult" ${autoReplyTestScene === 'consult' ? 'selected' : ''}>售前咨询场景</option>
            <option value="unpaid" ${autoReplyTestScene === 'unpaid' ? 'selected' : ''}>未付款催付</option>
            <option value="received" ${autoReplyTestScene === 'received' ? 'selected' : ''}>收货关怀</option>
            <option value="aftersale" ${autoReplyTestScene === 'aftersale' ? 'selected' : ''}>售后场景</option>
          </select>
          <input class="xgj-input" id="ar-test-input" placeholder="输入买家咨询语句（例如：老板在吗，拍下秒发吗？）..." value="${esc(autoReplyTestInput)}" style="flex:1" />
          <button class="btn btn-primary" id="btn-test-autoreply">测试匹配回复</button>
        </div>
        ${autoReplyTestResult ? `
          <div style="margin-top:10px;padding:10px 14px;border-radius:6px;background:${autoReplyTestResult.matched ? '#eafaf1' : '#fff4e5'}">
            ${autoReplyTestResult.matched
              ? `<strong>命中词条 [${esc(autoReplyTestResult.keyword)}]：</strong> ${esc(autoReplyTestResult.reply)}`
              : '未命中任何关键词规则，建议点击「一键导入闲管家标准客服词库」补充常用问答。'}
          </div>
        ` : ''}
      </div>

      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>场景</th><th>匹配方式</th><th>触发关键词（|分隔多词）</th><th>自动回复话术内容</th><th>命中次数</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">暂无自动回复规则，点击「一键导入闲管家标准客服词库」即可快速启用</td></tr>` : list.map(r => `
              <tr>
                <td><span class="xgj-tag blue">${esc(sceneLabel(r.scene))}</span></td>
                <td>${r.matchType === 'exact' ? '精准匹配' : r.matchType === 'regex' ? '正则匹配' : '包含关键词'}</td>
                <td><strong>${esc(r.keyword)}</strong></td>
                <td style="max-width:340px">${esc(r.reply)}</td>
                <td class="mono">${r.hitCount || 0}</td>
                <td><span class="xgj-tag ${r.enabled ? 'green' : 'gray'}">${r.enabled ? '已启用' : '已停用'}</span></td>
                <td>
                  <button class="link-btn" data-action="common.autoreply.toggle" data-id="${r.id}">${r.enabled ? '停用' : '启用'}</button>
                  <button class="link-btn danger" data-action="common.autoreply.delete" data-id="${r.id}">删除</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderBuyLimit() {
    const list = state.common.buyLimits;
    return `
      <div class="xgj-filter-bar">
        <div class="filter-group"><strong>恶意拍单限购防刷策略</strong></div>
        <button class="btn btn-primary" id="btn-new-buylimit">+ 新增商品限购规则</button>
      </div>
      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>规则ID</th><th>受保护商品</th><th>统计周期</th><th>最大允许购买件数</th><th>已拦截恶意单</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">暂无限购规则</td></tr>` : list.map(r => {
              const prod = state.sales.products.find(p => p.id === r.productId);
              return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td><strong>${esc(prod ? prod.title : '指定商品')}</strong></td>
                  <td>${r.periodDays} 天内</td>
                  <td>最多 <strong>${r.maxQuantity}</strong> 件</td>
                  <td class="mono">${r.interceptedCount || 0} 单</td>
                  <td><span class="xgj-tag ${r.enabled ? 'green' : 'gray'}">${r.enabled ? '生效中' : '已暂停'}</span></td>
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
    `;
  }

  function renderWorryFree() {
    const wf = state.common.worryFree || {};
    return `
      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">闲鱼无忧卖全托管设置（24小时无人值守店群守护）</div>
        </div>
        <div class="stage-grid">
          <div class="stage-card active-stage">
            <div class="stage-card-head"><span>1. 售罄秒补库存</span><span class="xgj-tag green">已开启</span></div>
            <p style="color:#666;font-size:12.5px;line-height:1.6">买家拍下导致商品库存归零时，自动根据卡密仓库剩余未售卡密数量秒级回填库存，防止宝贝下架断流。</p>
          </div>
          <div class="stage-card active-stage">
            <div class="stage-card-head"><span>2. 智能流量擦亮</span><span class="xgj-tag yellow">每日定时</span></div>
            <p style="color:#666;font-size:12.5px;line-height:1.6">在闲鱼早晚流量高峰自动执行全店在售宝贝擦亮与曝光度提升，保持搜索靠前。</p>
          </div>
          <div class="stage-card active-stage">
            <div class="stage-card-head"><span>3. 风控与售后兜底</span><span class="xgj-tag blue">实时拦截</span></div>
            <p style="color:#666;font-size:12.5px;line-height:1.6">黑名单风险买家拍下自动阻断发卡；未发货申请仅退款自动秒退，避免店铺纠纷率上升。</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderBlacklist() {
    const list = state.common.blacklist;
    return `
      <div class="xgj-filter-bar">
        <div class="filter-group"><strong>买家风控黑名单（命中后自动拦截发卡）</strong></div>
        <button class="btn btn-primary" id="btn-new-blacklist">+ 添加黑名单买家</button>
      </div>
      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>编号</th><th>风险买家昵称</th><th>拉黑原因</th><th>累计拦截次数</th><th>添加时间</th><th>操作</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:#999;padding:24px">暂无黑名单记录</td></tr>` : list.map(b => `
              <tr>
                <td class="mono">${esc(b.id)}</td>
                <td><strong>${esc(b.buyerNick)}</strong></td>
                <td>${esc(b.reason)}</td>
                <td class="mono">${b.interceptedCount || 0} 次</td>
                <td style="font-size:12px;color:#888">${esc(b.createdAt)}</td>
                <td><button class="link-btn danger" data-action="common.blacklist.delete" data-id="${b.id}">移除黑名单</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderForms() {
    const forms = state.common.forms || [];
    return `
      <div class="xgj-filter-bar">
        <div class="filter-group"><strong>报表导出与导入中心</strong></div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-export-orders-csv-inline">导出订单报表 (CSV)</button>
          <button class="btn" id="btn-export-records-csv">导出发货流水报表 (CSV)</button>
        </div>
      </div>
      <div class="xgj-card">
        <table class="xgj-table">
          <thead><tr><th>任务编号</th><th>类型</th><th>报表模块</th><th>文件名</th><th>记录条数</th><th>状态</th><th>时间</th></tr></thead>
          <tbody>
            ${forms.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:24px">点击上方导出按钮即可生成 CSV 报表并在此记录历史</td></tr>` : forms.map(f => `
              <tr>
                <td class="mono">${esc(f.id)}</td>
                <td><span class="xgj-tag blue">${f.direction === 'import' ? '导入' : '导出'}</span></td>
                <td><strong>${esc(f.module)}</strong></td>
                <td class="mono">${esc(f.fileName)}</td>
                <td>${f.count} 条</td>
                <td><span class="xgj-tag green">已完成</span></td>
                <td style="font-size:12px;color:#888">${esc(f.createdAt)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAutomation() {
    const auto = state.common.automation;
    const toggleItems = [
      { key: 'autoPolishEnabled', title: '每日定时自动擦亮在售宝贝', desc: `计划时间：${auto.autoPolishCron}｜上次擦亮：${auto.lastPolishedAt}` },
      { key: 'restockOnSoldOut', title: '商品售罄后自动同步卡密库存上架', desc: '当商品库存为 0 且绑定卡种仍有余卡时，自动补充商品库存' },
      { key: 'autoAgreeUnshippedRefund', title: '未发货订单申请退款自动秒退', desc: '未触发发卡的订单申请退款时自动同意，保护卖家响应时效' },
      { key: 'blockRiskBuyerDelivery', title: '黑名单买家拍下自动阻断发卡', desc: '命中黑名单或限购阈值时立即标记为拦截状态，不消耗卡密' },
      { key: 'autoReplyEnabled', title: 'IM 关键词智能自动回复引擎', desc: `冷却时间：${auto.autoReplyCooldownSec} 秒` },
      { key: 'autoRateOnComplete', title: '买家确认收货/好评后自动回评', desc: '交易完成后自动调用默认回评模板给买家发送五星好评' }
    ];

    return `
      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">自动化守护任务中心</div>
          <button class="btn btn-primary" data-action="common.automation.polishNow">立即擦亮全店商品</button>
        </div>
        <table class="xgj-table">
          <thead><tr><th>守护任务名称</th><th>运行策略说明</th><th>当前状态</th><th>操作</th></tr></thead>
          <tbody>
            ${toggleItems.map(it => `
              <tr>
                <td><strong>${esc(it.title)}</strong></td>
                <td style="color:#666">${esc(it.desc)}</td>
                <td><span class="xgj-tag ${auto[it.key] ? 'green' : 'gray'}">${auto[it.key] ? '运行中' : '已关闭'}</span></td>
                <td>
                  <button class="btn btn-sm ${auto[it.key] ? 'btn-primary' : ''}" data-action="common.automation.toggle" data-key="${it.key}">
                    ${auto[it.key] ? '关闭任务' : '开启任务'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAccounts() {
    const accs = state.common.accounts || [];
    return `
      <div class="xgj-card">
        <div class="xgj-card-header"><div class="xgj-card-title">系统子账号与客服角色管理</div></div>
        <div class="form-grid-2" style="background:#fafafa;padding:14px;border-radius:8px;margin-bottom:14px">
          <div class="form-row">
            <label>子账号登录名</label>
            <input class="xgj-input" id="acc-username" placeholder="如：kefu_01" />
          </div>
          <div class="form-row">
            <label>角色权限</label>
            <div style="display:flex;gap:8px">
              <select class="xgj-select" id="acc-role" style="flex:1">
                <option value="超级管理员">超级管理员</option>
                <option value="值班客服专员">值班客服专员</option>
                <option value="卡密库管员">卡密库管员</option>
              </select>
              <button class="btn btn-primary" id="btn-save-account">+ 新增子账号</button>
            </div>
          </div>
        </div>
        <table class="xgj-table">
          <thead><tr><th>编号</th><th>子账号名称</th><th>角色权限</th><th>管辖店铺</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead>
          <tbody>
            ${accs.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:#999;padding:20px">当前仅主账号运行，可在上方添加客服子账号</td></tr>` : accs.map(a => `
              <tr>
                <td class="mono">${esc(a.id)}</td>
                <td><strong>${esc(a.username)}</strong></td>
                <td><span class="xgj-tag blue">${esc(a.role)}</span></td>
                <td>全部授权店铺</td>
                <td><span class="xgj-tag green">正常</span></td>
                <td style="font-size:12px;color:#888">${esc(a.createdAt)}</td>
                <td><button class="link-btn danger" data-action="settings.account.delete" data-id="${a.id}">删除</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderLogs() {
    const records = state.kami.records.slice(0, 30);
    return `
      <div class="xgj-card">
        <div class="xgj-card-header"><div class="xgj-card-title">系统实时操作与自动发卡审计日志</div></div>
        <table class="xgj-table">
          <thead><tr><th>时间</th><th>事件类型</th><th>关联订单</th><th>操作详情</th><th>耗时</th></tr></thead>
          <tbody>
            ${records.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:#999;padding:20px">系统运行正常，暂无异常日志</td></tr>` : records.map(r => `
              <tr>
                <td class="mono" style="font-size:12px">${esc(r.createdAt)}</td>
                <td><span class="xgj-tag green">${esc(r.trigger)}</span></td>
                <td class="mono">${esc(r.orderNo)}</td>
                <td>向买家 [${esc(r.buyerNick)}] 发放 [${esc(r.kindName)}]</td>
                <td class="mono">${r.latencyMs || 1}ms</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderPortability() {
    return `
      <div class="xgj-card">
        <div class="xgj-card-header">
          <div class="xgj-card-title">客户端数据备份、迁移与版本管理（v${esc(state.meta.version)}）</div>
          <div class="filter-group">
            <button class="btn btn-primary" id="btn-export-state-json">导出全量备份 JSON</button>
            <button class="btn" id="btn-Check-update">检查 GitHub 版本更新</button>
          </div>
        </div>
        <div class="form-row">
          <label>从备份 JSON 恢复或迁移工作台数据</label>
          <textarea class="xgj-textarea" id="import-state-textarea" placeholder="在此粘贴备份的 JSON 内容..."></textarea>
        </div>
        <button class="btn btn-primary" id="btn-import-state-json">立即恢复备份数据</button>
      </div>
    `;
  }

  // ==================== 弹窗渲染系统 (renderModal) ====================
  function renderModal() {
    if (!activeModal) return '';

    if (activeModal === 'qrLogin') {
      const platName = qrModalState.platform === 'taobao' ? '手机淘宝' : '闲鱼 APP';
      const qrVisual = qrModalState.session && qrModalState.session.qrDataUrl
        ? `<img src="${qrModalState.session.qrDataUrl}" alt="登录二维码" />`
        : qrModalState.session && qrModalState.session.qrSvg
          ? qrModalState.session.qrSvg
          : `<div style="color:#999;font-size:12px">正在加载二维码...</div>`;

      return `
        <div class="modal-backdrop">
          <div class="modal-card wide">
            <div class="modal-head">
              <h3>${platName} 扫码授权绑定店铺（真实网关直连）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="qr-split">
              <div class="qr-box">
                <div style="font-weight:600;color:#333;margin-bottom:6px">${platName} 扫码登录</div>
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
                    <input class="xgj-input" id="qr-shop-nick" placeholder="扫码后自动同步真实店铺名" value="${esc(qrModalState.nick)}" />
                  </div>
                  <div class="form-row">
                    <label>会员名 / 卖家ID（选填）</label>
                    <input class="xgj-input" id="qr-shop-member" placeholder="扫码后自动提取 UID" value="${esc(qrModalState.memberId)}" />
                  </div>
                </div>
                <div class="form-row">
                  <label>浏览器 Cookie 凭证（如使用 Cookie 模式可粘贴完整 Cookie）</label>
                  <textarea class="xgj-textarea" id="qr-shop-cookies" placeholder="cookie2=...; _m_h5_tk=...; unb=...">${esc(qrModalState.cookies)}</textarea>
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
      const existing = state.kami.consignRules.find(r => r.id === editingConsignId) ||
        (preselectedProductIdForConsign ? state.kami.consignRules.find(r => r.productId === preselectedProductIdForConsign) : null) || {};
      const prodId = existing.productId || preselectedProductIdForConsign || (state.sales.products[0] && state.sales.products[0].id) || '';
      return `
        <div class="modal-backdrop">
          <div class="modal-card wide">
            <div class="modal-head">
              <h3>配置三段式自动发货设置（付款后发货 + 收货后赠送 + 好评后赠送）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>关联在售商品</label>
                <select class="xgj-select" id="m-cs-productId">
                  ${state.sales.products.map(p => `<option value="${p.id}" ${p.id === prodId ? 'selected' : ''}>[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>规则名称与发货方式</label>
                <div style="display:flex;gap:8px">
                  <input class="xgj-input" id="m-cs-name" value="${esc(existing.name || '标准三段式自动发货')}" style="flex:1" />
                  <select class="xgj-select" id="m-cs-deliveryMode">
                    <option value="virtual_and_im" ${existing.deliveryMode === 'virtual_and_im' ? 'selected' : ''}>自动发货+聊天发卡</option>
                    <option value="im_only" ${existing.deliveryMode === 'im_only' ? 'selected' : ''}>仅聊天窗口发卡</option>
                    <option value="status_only" ${existing.deliveryMode === 'status_only' ? 'selected' : ''}>仅修改发货状态</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="stage-grid">
              <!-- 阶段一：付款后发货 -->
              <div class="stage-card active-stage">
                <div class="stage-card-head">
                  <span>阶段一：付款后发货</span>
                  <input type="checkbox" id="m-cs-paidEnabled" ${existing.paidEnabled !== false ? 'checked' : ''} />
                </div>
                <div class="form-row">
                  <label>内容方式</label>
                  <select class="xgj-select" id="m-cs-contentMode">
                    <option value="kind" ${(existing.contentMode || existing.targetType) === 'kind' ? 'selected' : ''}>卡种发卡</option>
                    <option value="group" ${(existing.contentMode || existing.targetType) === 'group' ? 'selected' : ''}>组合卡种发卡</option>
                    <option value="text" ${(existing.contentMode || existing.targetType) === 'text' ? 'selected' : ''}>固定文本/网盘口令</option>
                    <option value="api" ${(existing.contentMode || existing.targetType) === 'api' ? 'selected' : ''}>自定义API接口</option>
                  </select>
                </div>
                <div class="form-row">
                  <label>选择主发卡种 / 组合</label>
                  <select class="xgj-select" id="m-cs-targetId">
                    ${state.kami.kinds.map(k => `<option value="${k.id}" ${existing.targetId === k.id ? 'selected' : ''}>[卡种] ${esc(k.name)}</option>`).join('')}
                    ${state.kami.groups.map(g => `<option value="${g.id}" ${existing.targetId === g.id ? 'selected' : ''}>[组合] ${esc(g.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <label>发卡数量策略</label>
                  <select class="xgj-select" id="m-cs-quantityMode">
                    <option value="match_buy" ${existing.quantityMode !== 'fixed_one' ? 'selected' : ''}>按买家拍下数量发卡</option>
                    <option value="fixed_one" ${existing.quantityMode === 'fixed_one' ? 'selected' : ''}>固定发放 1 份</option>
                  </select>
                </div>
                <div class="form-row">
                  <label>发货附言</label>
                  <input class="xgj-input" id="m-cs-postscript" placeholder="追加在卡密后的附言..." value="${esc(existing.postscript || '')}" />
                </div>
              </div>

              <!-- 阶段二：收货后赠送 -->
              <div class="stage-card ${existing.receiveGiftEnabled ? 'active-stage' : ''}">
                <div class="stage-card-head">
                  <span>阶段二：收货后赠送</span>
                  <input type="checkbox" id="m-cs-receiveGiftEnabled" ${existing.receiveGiftEnabled ? 'checked' : ''} />
                </div>
                <div class="form-row">
                  <label>赠送内容方式</label>
                  <select class="xgj-select" id="m-cs-receiveGiftType">
                    <option value="kind" ${existing.receiveGiftType === 'kind' ? 'selected' : ''}>赠送卡种</option>
                    <option value="text" ${existing.receiveGiftType === 'text' ? 'selected' : ''}>固定赠礼文本</option>
                  </select>
                </div>
                <div class="form-row">
                  <label>选择收货赠品卡种</label>
                  <select class="xgj-select" id="m-cs-receiveGiftTargetId">
                    ${state.kami.kinds.map(k => `<option value="${k.id}" ${existing.receiveGiftTargetId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <label>固定赠礼文本（选填）</label>
                  <input class="xgj-input" id="m-cs-receiveGiftText" value="${esc(existing.receiveGiftText || '')}" placeholder="如网盘赠品链接..." />
                </div>
                <div class="form-row">
                  <label>收货赠礼附言</label>
                  <input class="xgj-input" id="m-cs-receiveGiftPostscript" value="${esc(existing.receiveGiftPostscript || '感谢确认收货！这是您的专属赠礼')}" />
                </div>
              </div>

              <!-- 阶段三：好评后赠送 -->
              <div class="stage-card ${existing.rateGiftEnabled ? 'active-stage' : ''}">
                <div class="stage-card-head">
                  <span>阶段三：好评后赠送</span>
                  <input type="checkbox" id="m-cs-rateGiftEnabled" ${existing.rateGiftEnabled ? 'checked' : ''} />
                </div>
                <div class="form-row">
                  <label>赠送内容方式</label>
                  <select class="xgj-select" id="m-cs-rateGiftType">
                    <option value="kind" ${existing.rateGiftType === 'kind' ? 'selected' : ''}>赠送卡种</option>
                    <option value="text" ${existing.rateGiftType === 'text' ? 'selected' : ''}>固定福利文本</option>
                  </select>
                </div>
                <div class="form-row">
                  <label>选择好评赠品卡种</label>
                  <select class="xgj-select" id="m-cs-rateGiftTargetId">
                    ${state.kami.kinds.map(k => `<option value="${k.id}" ${existing.rateGiftTargetId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <label>固定福利文本（选填）</label>
                  <input class="xgj-input" id="m-cs-rateGiftText" value="${esc(existing.rateGiftText || '')}" placeholder="如VIP加赠福利码..." />
                </div>
                <div class="form-row">
                  <label>好评赠礼附言</label>
                  <input class="xgj-input" id="m-cs-rateGiftPostscript" value="${esc(existing.rateGiftPostscript || '感谢五星好评！这是您的好评返礼')}" />
                </div>
              </div>
            </div>

            <div class="form-row" style="margin-top:12px">
              <label>单品专属发货声明（留空则使用平台全局发货声明）</label>
              <input class="xgj-input" id="m-cs-statement" value="${esc(existing.statement || '')}" placeholder="例如：虚拟商品拍下自动发卡，非卡密问题不支持退换" />
            </div>

            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-consign">保存三段式发货设置</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'kindModal') {
      const k = state.kami.kinds.find(x => x.id === editingKindId) || {};
      return `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div class="modal-head">
              <h3>${k.id ? '编辑卡种' : '创建新卡种'}</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>卡种名称</label>
                <input class="xgj-input" id="m-kind-name" value="${esc(k.name || '')}" placeholder="如：黑胶VIP月卡" />
              </div>
              <div class="form-row">
                <label>所属分类</label>
                <input class="xgj-input" id="m-kind-category" value="${esc(k.category || '默认分类')}" />
              </div>
              <div class="form-row">
                <label>卡种类型</label>
                <select class="xgj-select" id="m-kind-type">
                  <option value="fixed" ${k.type === 'fixed' ? 'selected' : ''}>固定卡密（一卡一发）</option>
                  <option value="cycle" ${k.type === 'cycle' ? 'selected' : ''}>循环卡密（同一卡密重复发）</option>
                  <option value="text" ${k.type === 'text' ? 'selected' : ''}>图文直发（免导卡）</option>
                  <option value="api" ${k.type === 'api' ? 'selected' : ''}>自定义API接口取卡</option>
                </select>
              </div>
              <div class="form-row">
                <label>发卡顺序策略</label>
                <select class="xgj-select" id="m-kind-order">
                  <option value="fifo" ${k.dispatchOrder === 'fifo' ? 'selected' : ''}>顺序发卡（先进先出 FIFO）</option>
                  <option value="lifo" ${k.dispatchOrder === 'lifo' ? 'selected' : ''}>倒序发卡（后进先出 LIFO）</option>
                  <option value="random" ${k.dispatchOrder === 'random' ? 'selected' : ''}>随机发卡</option>
                </select>
              </div>
              <div class="form-row">
                <label>库存预警阈值</label>
                <input class="xgj-input" id="m-kind-warn" type="number" value="${k.warnThreshold != null ? k.warnThreshold : 5}" />
              </div>
              <div class="form-row">
                <label>单张成本价 (元)</label>
                <input class="xgj-input" id="m-kind-cost" type="number" step="0.1" value="${k.cost || 0}" />
              </div>
            </div>
            <div class="form-row">
              <label>固定文本或 API 接口地址（图文/API卡种选填）</label>
              <input class="xgj-input" id="m-kind-extra" value="${esc(k.fixedText || k.apiUrl || '')}" />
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
          <div class="modal-card">
            <div class="modal-head">
              <h3>批量导入卡密入库（支持自动去重）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>选择目标卡种</label>
              <select class="xgj-select" id="m-imp-kindId">
                ${state.kami.kinds.map(k => `<option value="${k.id}" ${editingKindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>批量粘贴卡密（每行一张，支持「卡号 密码」或「卡号----密码」）</label>
              <textarea class="xgj-textarea" id="m-imp-raw" style="min-height:150px" placeholder="CARD001 PASS001&#10;CARD002----PASS002"></textarea>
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
          <div class="modal-card">
            <div class="modal-head">
              <h3>手动提卡出库</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>选择卡种</label>
                <select class="xgj-select" id="m-take-kindId">
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>提取张数</label>
                <input class="xgj-input" id="m-take-count" type="number" value="1" />
              </div>
            </div>
            <div class="form-row">
              <label>提取对象 / 备注</label>
              <input class="xgj-input" id="m-take-buyer" value="客服手动提卡" />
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
          <div class="modal-card">
            <div class="modal-head">
              <h3>${p.id ? '编辑商品信息' : '发布 / 登记在售商品'}</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>所属店铺</label>
                <select class="xgj-select" id="m-prod-shopId">
                  ${state.sales.shops.map(s => `<option value="${s.id}" ${p.shopId === s.id ? 'selected' : ''}>${esc(s.nick)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>关联发卡卡种</label>
                <select class="xgj-select" id="m-prod-kindId">
                  <option value="">-- 暂不绑定 --</option>
                  ${state.kami.kinds.map(k => `<option value="${k.id}" ${p.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>商品标题</label>
                <input class="xgj-input" id="m-prod-title" value="${esc(p.title || '')}" />
              </div>
              <div class="form-row">
                <label>售价 (元) 与库存</label>
                <div style="display:flex;gap:8px">
                  <input class="xgj-input" id="m-prod-price" type="number" step="0.1" value="${p.price || 19.9}" />
                  <input class="xgj-input" id="m-prod-stock" type="number" value="${p.stock != null ? p.stock : 50}" />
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
          <div class="modal-card">
            <div class="modal-head">
              <h3>手动登记真实订单并触发自动发货</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>选择购买商品</label>
              <select class="xgj-select" id="m-ord-productId">
                ${state.sales.products.map(p => `<option value="${p.id}">[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)} (¥${p.price})</option>`).join('')}
              </select>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>买家昵称</label>
                <input class="xgj-input" id="m-ord-buyer" placeholder="输入真实买家昵称" />
              </div>
              <div class="form-row">
                <label>购买数量</label>
                <input class="xgj-input" id="m-ord-qty" type="number" value="1" />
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

    if (activeModal === 'templateModal') {
      const t = state.kami.templates.find(x => x.id === editingTemplateId) || {};
      return `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div class="modal-head">
              <h3>${t.id ? '编辑模板' : '新建内容模板'}</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>模板类型</label>
                <select class="xgj-select" id="m-tpl-type">
                  <option value="message" ${t.type === 'message' ? 'selected' : ''}>发货消息模板</option>
                  <option value="description" ${t.type === 'description' ? 'selected' : ''}>商品详情模板</option>
                  <option value="shipping" ${t.type === 'shipping' ? 'selected' : ''}>免物流运费模板</option>
                  <option value="autorate" ${t.type === 'autorate' ? 'selected' : ''}>自动回评模板</option>
                </select>
              </div>
              <div class="form-row">
                <label>模板名称</label>
                <input class="xgj-input" id="m-tpl-name" value="${esc(t.name || '')}" />
              </div>
            </div>
            <div class="form-row">
              <label>模板内容（可用变量：{card_no} {card_pwd} {order_no} {item_title} {buyer_nick}）</label>
              <textarea class="xgj-textarea" id="m-tpl-content">${esc(t.content || '订单 {order_no}｜卡号：{card_no}｜卡密：{card_pwd}')}</textarea>
            </div>
            <div class="modal-foot">
              <button class="btn" id="modal-close-2">取消</button>
              <button class="btn btn-primary" id="modal-submit-template">保存模板</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'groupModal') {
      return `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div class="modal-head">
              <h3>创建组合卡种（主卡+赠卡打包发放）</h3>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="form-row">
              <label>组合名称</label>
              <input class="xgj-input" id="m-grp-name" placeholder="例如：主卡种 + 赠品福利包" />
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>子卡种 1</label>
                <select class="xgj-select" id="m-grp-k1">
                  ${state.kami.kinds.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>子卡种 2</label>
                <select class="xgj-select" id="m-grp-k2">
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
          <div class="modal-card">
            <div class="modal-head"><h3>新增智能自动回复规则</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row">
                <label>触发场景</label>
                <select class="xgj-select" id="m-ar-scene">
                  <option value="consult">售前咨询</option>
                  <option value="unpaid">未付款催付</option>
                  <option value="received">确认收货关怀</option>
                  <option value="aftersale">售后安抚</option>
                </select>
              </div>
              <div class="form-row">
                <label>关键词（多个词用 | 分隔）</label>
                <input class="xgj-input" id="m-ar-kw" placeholder="在吗|秒发吗|怎么发" />
              </div>
            </div>
            <div class="form-row">
              <label>自动回复话术</label>
              <textarea class="xgj-textarea" id="m-ar-reply">亲，本店24小时自动秒发，拍下付款后系统1秒内自动发卡至聊天窗口~</textarea>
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
          <div class="modal-card">
            <div class="modal-head"><h3>新增商品限购防刷规则</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-row">
              <label>受保护商品</label>
              <select class="xgj-select" id="m-bl-productId">
                ${state.sales.products.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-grid-2">
              <div class="form-row"><label>周期天数</label><input class="xgj-input" id="m-bl-days" type="number" value="7" /></div>
              <div class="form-row"><label>最大购买件数</label><input class="xgj-input" id="m-bl-max" type="number" value="1" /></div>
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
          <div class="modal-card">
            <div class="modal-head"><h3>添加风控黑名单买家</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-row"><label>买家昵称</label><input class="xgj-input" id="m-bk-nick" /></div>
            <div class="form-row"><label>拉黑原因</label><input class="xgj-input" id="m-bk-reason" value="恶意仅退款/同行刷单" /></div>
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
          <div class="modal-card">
            <div class="modal-head"><h3>修改订单备注与实付金额 (${esc(ord.orderNo)})</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>实付金额 (元)</label><input class="xgj-input" id="m-rm-amount" type="number" step="0.01" value="${ord.amount || 0}" /></div>
              <div class="form-row"><label>旗标颜色</label><input class="xgj-input" id="m-rm-flag" value="${esc(ord.flagColor || 'gold')}" /></div>
            </div>
            <div class="form-row"><label>卖家备注</label><input class="xgj-input" id="m-rm-text" value="${esc(ord.sellerRemark || '')}" /></div>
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
          <div class="modal-card">
            <div class="modal-head"><h3>订单免物流 / 快递单号发货</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>发货方式 / 物流公司</label><input class="xgj-input" id="m-ship-company" value="免物流虚拟发货" /></div>
              <div class="form-row"><label>运单号</label><input class="xgj-input" id="m-ship-no" value="VIRTUAL-AUTO" /></div>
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
          <div class="modal-card">
            <div class="modal-head"><h3>登记售后退款工单</h3><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="form-grid-2">
              <div class="form-row"><label>关联订单号</label><input class="xgj-input" id="m-rf-orderNo" value="${esc((state.sales.orders[0] && state.sales.orders[0].orderNo) || '')}" /></div>
              <div class="form-row"><label>买家昵称</label><input class="xgj-input" id="m-rf-buyerNick" value="${esc((state.sales.orders[0] && state.sales.orders[0].buyerNick) || '')}" /></div>
              <div class="form-row"><label>退款金额</label><input class="xgj-input" id="m-rf-amount" type="number" step="0.1" value="19.9" /></div>
              <div class="form-row"><label>退款原因</label><input class="xgj-input" id="m-rf-reason" value="买家协商退单退卡" /></div>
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
      if (vw === 'templates') return renderTemplates();
      if (vw === 'records') return renderRecords();
      if (vw === 'recycle') return renderRecycle();
      return renderKinds();
    }
    if (vw === 'autoreply') return renderAutoReply();
    if (vw === 'buylimit') return renderBuyLimit();
    if (vw === 'worryfree') return renderWorryFree();
    if (vw === 'blacklist') return renderBlacklist();
    if (vw === 'forms') return renderForms();
    if (vw === 'automation' || vw === 'settings') return renderAutomation();
    if (vw === 'accounts') return renderAccounts();
    if (vw === 'logs') return renderLogs();
    if (vw === 'portability') return renderPortability();
    return renderOverview();
  }

  function render() {
    const root = document.getElementById('app');
    if (!root) return;
    const secConfig = getSecNavConfig(state.meta.activeSection || 'sales', state.meta.activeView || 'overview');

    root.innerHTML = `
      <div class="app-shell">
        ${renderTopHeader()}
        <div class="main-container">
          ${renderLeftAside()}
          <main class="right-content">
            <div class="workspace-SubHeader">
              <div class="crumb-trail">
                <span>闲宝自动管家</span>
                <span class="crumb-sep">/</span>
                <strong>${esc(secConfig.title)}</strong>
              </div>
              <div class="status-pill">
                <span class="status-dot"></span>
                <span>${esc(statusNotice)}</span>
              </div>
            </div>
            ${renderActiveWorkspace()}
          </main>
        </div>
        ${renderModal()}
      </div>
    `;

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

    qAll('[data-nav]').forEach(el => {
      el.onclick = () => {
        const [section, view, subView] = el.getAttribute('data-nav').split(':');
        execDispatch('nav.set', { section, view, subView: subView || 'all' });
      };
    });

    qAll('[data-sub-nav]').forEach(el => {
      el.onclick = () => {
        const subView = el.getAttribute('data-sub-nav');
        if (state.meta.activeView === 'kinds' && subView === 'create') {
          editingKindId = '';
          activeModal = 'kindModal';
          render();
          return;
        }
        if (state.meta.activeView === 'consign' && (subView === 'xianyu-edit' || subView === 'taobao-edit')) {
          editingConsignId = '';
          preselectedProductIdForConsign = '';
          activeModal = 'consignModal';
          render();
          return;
        }
        if (state.meta.activeView === 'groups' && subView === 'create') {
          activeModal = 'groupModal';
          render();
          return;
        }
        if (state.meta.activeView === 'buylimit' && subView === 'create') {
          activeModal = 'buyLimitModal';
          render();
          return;
        }
        execDispatch('nav.set', { subView });
      };
    });

    qAll('[data-plat-scope]').forEach(el => {
      el.onclick = () => {
        execDispatch('nav.set', { platformScope: el.getAttribute('data-plat-scope') });
      };
    });

    const foldBtn = document.getElementById('btn-toggle-sec-nav');
    if (foldBtn) {
      foldBtn.onclick = () => {
        secNavCollapsed = !secNavCollapsed;
        render();
      };
    }

    const bindClick = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onclick = fn;
    };

    bindClick('top-btn-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('top-btn-qr-taobao', () => openQrModal('taobao'));
    bindClick('btn-ov-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-ov-qr-taobao', () => openQrModal('taobao'));
    bindClick('btn-empty-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-shop-qr-xianyu', () => openQrModal('xianyu'));
    bindClick('btn-shop-qr-taobao', () => openQrModal('taobao'));

    bindClick('top-btn-sync-all', () => syncShopWithRemote('ALL'));
    bindClick('btn-ov-sync', () => syncShopWithRemote('ALL'));
    bindClick('btn-shop-sync-all', () => syncShopWithRemote('ALL'));
    bindClick('btn-sync-shop-items', () => syncShopWithRemote('ALL'));

    bindClick('modal-close', () => { stopQrPolling(); activeModal = null; render(); });
    bindClick('modal-close-2', () => { stopQrPolling(); activeModal = null; render(); });
    bindClick('btn-refresh-qr', () => initQrSession(qrModalState.platform));
    bindClick('btn-switch-platform-qr', () => initQrSession(qrModalState.platform === 'taobao' ? 'xianyu' : 'taobao'));
    bindClick('tab-qr-mode', () => { qrModalState.mode = 'qr'; render(); });
    bindClick('tab-cookie-mode', () => { stopQrPolling(); qrModalState.mode = 'cookie'; render(); });
    bindClick('modal-submit-qr-auth', () => completeQrAuthorizationAndSync());

    // 商品筛选与新建
    const prodShopSel = document.getElementById('filter-prod-shop');
    if (prodShopSel) prodShopSel.onchange = () => { prodShopFilter = prodShopSel.value; render(); };
    bindClick('btn-prod-query', () => {
      const inp = document.getElementById('global-search-input');
      if (inp) searchQuery = inp.value.trim();
      render();
    });
    bindClick('btn-prod-reset', () => { searchQuery = ''; prodShopFilter = 'ALL'; render(); });
    bindClick('btn-new-product', () => { editingProductId = ''; activeModal = 'productModal'; render(); });
    bindClick('btn-batch-polish-all', () => execDispatch('product.batchAction', { batchType: 'polish' }));
    bindClick('btn-batch-online-all', () => execDispatch('product.batchAction', { batchType: 'online' }));
    bindClick('btn-batch-offline-all', () => execDispatch('product.batchAction', { batchType: 'offline' }));

    qAll('.prod-bind-kind-select').forEach(sel => {
      sel.onchange = () => execDispatch('product.bindKind', { id: sel.getAttribute('data-id'), kindId: sel.value });
    });

    // 循环发布与自动上下架保存
    bindClick('btn-save-republish', () => {
      const productId = (document.getElementById('rp-productId') || {}).value;
      const intervalHours = (document.getElementById('rp-hours') || {}).value;
      const timeWindow = (document.getElementById('rp-window') || {}).value;
      execDispatch('product.republish.save', { productId, intervalHours, timeWindow });
    });
    bindClick('btn-save-automatic', () => {
      const name = (document.getElementById('at-name') || {}).value;
      const upTime = (document.getElementById('at-up') || {}).value;
      const downTime = (document.getElementById('at-down') || {}).value;
      execDispatch('product.automatic.save', { name, upTime, downTime });
    });

    // 运费模板 / 地址库 / 自动售后 / 搬家 / 子账号
    bindClick('btn-save-freight', () => {
      const name = (document.getElementById('ft-name') || {}).value;
      const fee = (document.getElementById('ft-fee') || {}).value;
      const remark = (document.getElementById('ft-remark') || {}).value;
      execDispatch('order.freight.save', { name, fee, remark });
    });
    bindClick('btn-save-address', () => {
      const contact = (document.getElementById('ad-contact') || {}).value;
      const phone = (document.getElementById('ad-phone') || {}).value;
      const detail = (document.getElementById('ad-detail') || {}).value;
      execDispatch('order.address.save', { contact, phone, detail, isDefault: true });
    });
    bindClick('btn-save-auto-refund', () => {
      const name = (document.getElementById('af-name') || {}).value;
      const maxAmount = (document.getElementById('af-max') || {}).value;
      execDispatch('refund.autoConfig.save', { name, maxAmount });
    });
    bindClick('btn-submit-transfer', () => {
      const btn = document.getElementById('btn-submit-transfer');
      const sourcePlatform = btn ? btn.getAttribute('data-source') : 'taobao';
      const url = (document.getElementById('tf-url') || {}).value;
      const title = (document.getElementById('tf-title') || {}).value;
      const shopId = (document.getElementById('tf-shopId') || {}).value;
      const price = (document.getElementById('tf-price') || {}).value;
      const kindId = (document.getElementById('tf-kindId') || {}).value;
      execDispatch('service.transfer.create', { sourcePlatform, url, title, shopId, price, kindId });
      statusNotice = '已完成商品采集搬家并加入在售商品库';
      render();
    });
    bindClick('btn-save-account', () => {
      const username = (document.getElementById('acc-username') || {}).value;
      const role = (document.getElementById('acc-role') || {}).value;
      if (username) execDispatch('settings.account.save', { username, role });
    });

    // 订单操作
    bindClick('btn-create-order', () => { activeModal = 'orderModal'; render(); });
    bindClick('btn-batch-ship-orders', () => execDispatch('order.batchShip', {}));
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

    const stockKindSel = document.getElementById('filter-stock-kind');
    if (stockKindSel) stockKindSel.onchange = () => { stockKindFilter = stockKindSel.value; render(); };

    // 发货设置与声明
    bindClick('btn-new-consign-rule', () => { editingConsignId = ''; preselectedProductIdForConsign = ''; activeModal = 'consignModal'; render(); });
    bindClick('btn-save-global-stmt', () => {
      const btn = document.getElementById('btn-save-global-stmt');
      const platform = btn ? btn.getAttribute('data-platform') : 'xianyu';
      const enabled = (document.getElementById('stmt-enabled') || {}).checked;
      const content = (document.getElementById('stmt-content') || {}).value;
      execDispatch('kami.statement.save', { platform, enabled, content });
      statusNotice = '已保存全局发货声明';
      render();
    });

    // 组合 / 模板 / 自动回复 / 限购 / 黑名单
    bindClick('btn-new-group', () => { activeModal = 'groupModal'; render(); });
    bindClick('btn-new-template', () => { editingTemplateId = ''; activeModal = 'templateModal'; render(); });
    bindClick('btn-new-autoreply', () => { activeModal = 'autoReplyModal'; render(); });
    bindClick('btn-import-preset-autoreply', () => execDispatch('common.autoreply.importPresets'));
    bindClick('btn-test-autoreply', () => {
      autoReplyTestScene = (document.getElementById('ar-test-scene') || {}).value || 'consult';
      autoReplyTestInput = (document.getElementById('ar-test-input') || {}).value || '';
      autoReplyTestResult = Engine.dispatch(state, 'common.autoreply.match', { message: autoReplyTestInput, scene: autoReplyTestScene });
      render();
    });
    bindClick('btn-new-buylimit', () => { activeModal = 'buyLimitModal'; render(); });
    bindClick('btn-new-blacklist', () => { activeModal = 'blacklistModal'; render(); });

    // 弹窗表单提交
    bindClick('modal-submit-kind', () => {
      const payload = {
        id: editingKindId || undefined,
        name: (document.getElementById('m-kind-name') || {}).value,
        category: (document.getElementById('m-kind-category') || {}).value,
        type: (document.getElementById('m-kind-type') || {}).value,
        dispatchOrder: (document.getElementById('m-kind-order') || {}).value,
        warnThreshold: (document.getElementById('m-kind-warn') || {}).value,
        cost: (document.getElementById('m-kind-cost') || {}).value,
        fixedText: (document.getElementById('m-kind-extra') || {}).value,
        apiUrl: (document.getElementById('m-kind-extra') || {}).value
      };
      activeModal = null;
      execDispatch(editingKindId ? 'kami.kind.update' : 'kami.kind.create', payload);
    });

    bindClick('modal-submit-import', () => {
      const kindId = (document.getElementById('m-imp-kindId') || {}).value;
      const rawText = (document.getElementById('m-imp-raw') || {}).value;
      activeModal = null;
      execDispatch('kami.stock.import', { kindId, rawText });
    });

    bindClick('modal-submit-take', () => {
      const kindId = (document.getElementById('m-take-kindId') || {}).value;
      const count = (document.getElementById('m-take-count') || {}).value;
      const buyerNick = (document.getElementById('m-take-buyer') || {}).value;
      activeModal = null;
      const res = execDispatch('kami.stock.take', { kindId, count, buyerNick });
      if (res && res.ok) {
        lastTakenCardsText = res.text;
        render();
      }
    });

    bindClick('modal-submit-consign', () => {
      const payload = {
        id: editingConsignId || undefined,
        productId: (document.getElementById('m-cs-productId') || {}).value,
        name: (document.getElementById('m-cs-name') || {}).value,
        deliveryMode: (document.getElementById('m-cs-deliveryMode') || {}).value,
        paidEnabled: Boolean((document.getElementById('m-cs-paidEnabled') || {}).checked),
        contentMode: (document.getElementById('m-cs-contentMode') || {}).value,
        targetId: (document.getElementById('m-cs-targetId') || {}).value,
        quantityMode: (document.getElementById('m-cs-quantityMode') || {}).value,
        postscript: (document.getElementById('m-cs-postscript') || {}).value,
        receiveGiftEnabled: Boolean((document.getElementById('m-cs-receiveGiftEnabled') || {}).checked),
        receiveGiftType: (document.getElementById('m-cs-receiveGiftType') || {}).value,
        receiveGiftTargetId: (document.getElementById('m-cs-receiveGiftTargetId') || {}).value,
        receiveGiftText: (document.getElementById('m-cs-receiveGiftText') || {}).value,
        receiveGiftPostscript: (document.getElementById('m-cs-receiveGiftPostscript') || {}).value,
        rateGiftEnabled: Boolean((document.getElementById('m-cs-rateGiftEnabled') || {}).checked),
        rateGiftType: (document.getElementById('m-cs-rateGiftType') || {}).value,
        rateGiftTargetId: (document.getElementById('m-cs-rateGiftTargetId') || {}).value,
        rateGiftText: (document.getElementById('m-cs-rateGiftText') || {}).value,
        rateGiftPostscript: (document.getElementById('m-cs-rateGiftPostscript') || {}).value,
        statement: (document.getElementById('m-cs-statement') || {}).value
      };
      activeModal = null;
      execDispatch('kami.consign.saveForProduct', payload);
    });

    bindClick('modal-submit-product', () => {
      const payload = {
        id: editingProductId || undefined,
        shopId: (document.getElementById('m-prod-shopId') || {}).value,
        kindId: (document.getElementById('m-prod-kindId') || {}).value,
        title: (document.getElementById('m-prod-title') || {}).value,
        price: (document.getElementById('m-prod-price') || {}).value,
        stock: (document.getElementById('m-prod-stock') || {}).value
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

    bindClick('modal-submit-template', () => {
      const payload = {
        id: editingTemplateId || undefined,
        type: (document.getElementById('m-tpl-type') || {}).value,
        name: (document.getElementById('m-tpl-name') || {}).value,
        content: (document.getElementById('m-tpl-content') || {}).value
      };
      activeModal = null;
      execDispatch(editingTemplateId ? 'kami.template.update' : 'kami.template.create', payload);
    });

    bindClick('modal-submit-group', () => {
      const name = (document.getElementById('m-grp-name') || {}).value;
      const k1 = (document.getElementById('m-grp-k1') || {}).value;
      const k2 = (document.getElementById('m-grp-k2') || {}).value;
      activeModal = null;
      execDispatch('kami.group.create', { name, items: [{ kindId: k1, count: 1 }, { kindId: k2, count: 1 }] });
    });

    bindClick('modal-submit-autoreply', () => {
      const scene = (document.getElementById('m-ar-scene') || {}).value;
      const keyword = (document.getElementById('m-ar-kw') || {}).value;
      const reply = (document.getElementById('m-ar-reply') || {}).value;
      activeModal = null;
      execDispatch('common.autoreply.create', { scene, keyword, reply });
    });

    bindClick('modal-submit-buylimit', () => {
      const productId = (document.getElementById('m-bl-productId') || {}).value;
      const periodDays = (document.getElementById('m-bl-days') || {}).value;
      const maxQuantity = (document.getElementById('m-bl-max') || {}).value;
      activeModal = null;
      execDispatch('common.buylimit.create', { productId, periodDays, maxQuantity });
    });

    bindClick('modal-submit-blacklist', () => {
      const buyerNick = (document.getElementById('m-bk-nick') || {}).value;
      const reason = (document.getElementById('m-bk-reason') || {}).value;
      activeModal = null;
      execDispatch('common.blacklist.create', { buyerNick, reason });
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
        if (act === 'sync-one-shop') return syncShopWithRemote(id);
        if (act === 'reauth-shop') {
          const shop = state.sales.shops.find(s => s.id === id);
          return openQrModal(shop ? shop.platform : 'xianyu', shop);
        }
        if (act === 'edit-shop') {
          const shop = state.sales.shops.find(s => s.id === id);
          return openQrModal(shop ? shop.platform : 'xianyu', shop);
        }
        if (act === 'config-product-consign') {
          preselectedProductIdForConsign = id;
          editingConsignId = '';
          activeModal = 'consignModal';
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
          activeModal = 'consignModal';
          return render();
        }
        if (act === 'consign-stage-toggle') {
          return execDispatch('kami.consign.toggle', { id, stage: el.getAttribute('data-stage') });
        }
        if (act === 'edit-template') {
          editingTemplateId = id;
          activeModal = 'templateModal';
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

    bindClick('btn-export-state-json', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xianbao-backup-${Date.now()}.json`;
      if (typeof a.click === 'function') a.click();
    });

    bindClick('btn-import-state-json', () => {
      const raw = (document.getElementById('import-state-textarea') || {}).value;
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        execDispatch('state.replace', { state: parsed });
      } catch (_) {}
    });
  }

  // Expose AX (Agent Experience) programmatic interface
  window.__XIANBAO_AGENT__ = {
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

  render();
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      autoRecoverNativeSessions().catch(() => {});
    }, 120);
  }
})();
