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
          if (!parsed.meta.platformScope) parsed.meta.platformScope = 'ALL';
          if (parsed.common.automation) {
            parsed.common.automation.currentVersion = Engine.APP_VERSION;
          }
          const initTpl = Engine.createInitialState();
          if (!parsed.kami.categories) parsed.kami.categories = initTpl.kami.categories;
          if (!parsed.kami.statements) parsed.kami.statements = initTpl.kami.statements;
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
  let prodStatusFilter = 'ALL';
  let prodShopFilter = 'ALL';
  let orderPlatFilter = 'ALL';
  let orderStatusFilter = 'ALL';
  let refundPlatFilter = 'ALL';
  let refundStatusFilter = 'ALL';
  let kindCategoryFilter = 'ALL';
  let stockStatusFilter = 'ALL';
  let stockKindFilter = 'ALL';
  let consignSubTab = 'ALL';
  let recordStageFilter = 'ALL';
  let templateTypeFilter = 'ALL';
  let autoReplySceneFilter = 'ALL';
  let lastTakenCardsText = '';
  let statusNotice = '系统就绪 · 实时守护中';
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

  function renderBrandLogoSvg(size = 34) {
    return `
      <svg class="brand-logo-svg" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="xb-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1E2235"/>
            <stop offset="55%" stop-color="#121521"/>
            <stop offset="100%" stop-color="#0B0D14"/>
          </linearGradient>
          <linearGradient id="xb-gold" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FDE047"/>
            <stop offset="45%" stop-color="#F59E0B"/>
            <stop offset="100%" stop-color="#EA580C"/>
          </linearGradient>
          <linearGradient id="xb-indigo" x1="18" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#818CF8"/>
            <stop offset="100%" stop-color="#4F46E5"/>
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="58" height="58" rx="15" fill="url(#xb-bg)" stroke="url(#xb-gold)" stroke-width="2.2"/>
        <path d="M14 23C14 19.6863 16.6863 17 20 17H44C47.3137 17 50 19.6863 50 23V39C50 45.6274 44.6274 51 38 51H26C19.3726 51 14 45.6274 14 39V23Z" fill="url(#xb-indigo)" fill-opacity="0.22" stroke="#6366F1" stroke-width="1.6"/>
        <path d="M12 25C18 29 25 31 32 31C39 31 46 29 52 25" stroke="url(#xb-gold)" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M34.5 13L21.5 32.5H31.5L28.5 51L43.5 29.5H33L34.5 13Z" fill="url(#xb-gold)" stroke="#FFFBEB" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="48" cy="16" r="3.2" fill="#22C55E"/>
      </svg>
    `;
  }

  function renderNavIcon(view) {
    const icons = {
      overview: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>',
      shops: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6L3.5 2.5H12.5L14 6"/><path d="M2.5 6V13.5H13.5V6"/><path d="M6 13.5V9.5H10V13.5"/></svg>',
      products: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1.8L13.5 4.8V11.2L8 14.2L2.5 11.2V4.8L8 1.8Z"/><path d="M2.5 4.8L8 7.8L13.5 4.8"/><path d="M8 7.8V14.2"/></svg>',
      orders: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M5.5 5.5H10.5M5.5 8.5H10.5M5.5 11.5H8.5"/></svg>',
      refunds: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 6.5H10.5C12.15 6.5 13.5 7.85 13.5 9.5C13.5 11.15 12.15 12.5 10.5 12.5H6"/><path d="M5.5 4L3 6.5L5.5 9"/></svg>',
      kinds: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M2 6.5H14M5 10H7.5"/></svg>',
      stock: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="8" cy="4" rx="5.5" ry="2.2"/><path d="M2.5 4V8C2.5 9.2 5 10.2 8 10.2C11 10.2 13.5 9.2 13.5 8V4"/><path d="M2.5 8V12C2.5 13.2 5 14.2 8 14.2C11 14.2 13.5 13.2 13.5 12V8"/></svg>',
      consign: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 1.8L3.5 9H8L7 14.2L12.5 7H8L9 1.8Z"/></svg>',
      groups: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="5.5" cy="5.5" r="3"/><circle cx="10.5" cy="10.5" r="3"/><path d="M7.8 7.8L8.2 8.2"/></svg>',
      templates: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6H13.5M6.5 6V13.5"/></svg>',
      records: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 12.5L6 8.5L9 10.5L13.5 4.5"/><path d="M10.5 4.5H13.5V7.5"/></svg>',
      recycle: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3.5 4.5H12.5M6 4.5V3H10V4.5M4.5 4.5L5.2 13H10.8L11.5 4.5"/></svg>',
      autoreply: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 3.5H13.5V10.5H6L2.5 13.5V3.5Z"/></svg>',
      buylimit: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2L13 4.2V8.2C13 11.3 10.8 13.4 8 14.2C5.2 13.4 3 11.3 3 8.2V4.2L8 2Z"/></svg>',
      blacklist: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5.5"/><path d="M4.2 4.2L11.8 11.8"/></svg>',
      automation: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="2.2"/><path d="M8 2V3.8M8 12.2V14M2 8H3.8M12.2 8H14"/></svg>',
      portability: '<svg class="nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 7L8 3L12 7M8 3V12M3 13.5H13"/></svg>'
    };
    return icons[view] || icons.overview;
  }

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
      : (session.error || '认证网关连接失败，请检查网络或切换 Cookie/API 接入');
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
        qrModalState.statusText = '扫码确认成功，正在同步店铺与商品...';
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
          qrModalState.statusText = '尚未检测到手机端扫码确认，请先完成扫码或切换至 Cookie / API 密钥接入';
          render();
          return { ok: false, error: qrModalState.statusText };
        }
      } else {
        qrModalState.statusText = '请先生成二维码并在手机端完成扫码确认，或切换至 Cookie / API 密钥接入';
        render();
        return { ok: false, error: qrModalState.statusText };
      }
    }

    if (qrModalState.mode === 'cookie' && !qrModalState.cookies && !qrModalState.appKey && !qrModalState.nick) {
      return { ok: false, error: '请填写店铺 Cookie 或卖家接口 AppKey / 店铺信息' };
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
    statusNotice = '正在同步平台店铺数据...';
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

  const NAV_TREE = [
    {
      section: 'sales',
      label: '销售管理',
      items: [
        { view: 'overview', label: '经营看板', countFn: s => `${Engine.getOverviewMetrics(s).deliveredOrders}` },
        { view: 'shops', label: '店铺管理', countFn: s => `${s.sales.shops.filter(x => x.online).length}/${s.sales.shops.length}` },
        { view: 'products', label: '商品管理', countFn: s => `${s.sales.products.length}` },
        { view: 'orders', label: '闲鱼/淘宝订单', countFn: s => `${s.sales.orders.length}` },
        { view: 'refunds', label: '售后退款', countFn: s => `${s.sales.refunds.filter(x => x.status === 'pending').length}` }
      ]
    },
    {
      section: 'kami',
      label: '卡密仓库',
      items: [
        { view: 'consign', label: '发货设置', countFn: s => `${s.kami.consignRules.filter(x => x.enabled).length}` },
        { view: 'kinds', label: '卡种与创建', countFn: s => `${s.kami.kinds.length}` },
        { view: 'stock', label: '卡密库存', countFn: s => `${s.kami.stock.filter(x => x.status === 'unsold').length}` },
        { view: 'groups', label: '组合卡种', countFn: s => `${s.kami.groups.length}` },
        { view: 'templates', label: '卡密/详情模板', countFn: s => `${s.kami.templates.length}` },
        { view: 'records', label: '发卡与赠礼记录', countFn: s => `${s.kami.records.length}` },
        { view: 'recycle', label: '卡密回收站', countFn: s => `${s.kami.recycle.length}` }
      ]
    },
    {
      section: 'common',
      label: '常用功能',
      items: [
        { view: 'autoreply', label: '智能客服回复', countFn: s => `${s.common.autoReplies.filter(x => x.enabled).length}` },
        { view: 'buylimit', label: '买家限购规则', countFn: s => `${s.common.buyLimits.filter(x => x.enabled).length}` },
        { view: 'blacklist', label: '风控黑名单', countFn: s => `${s.common.blacklist.length}` },
        { view: 'automation', label: '自动任务策略', countFn: () => '6' },
        { view: 'portability', label: '备份与自检', countFn: s => `v${s.meta.version}` }
      ]
    }
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function execDispatch(action, payload) {
    const res = Engine.dispatch(state, action, payload);
    saveState();
    render();
    return res;
  }

  function currentSectionAndViewLabel() {
    for (const grp of NAV_TREE) {
      for (const item of grp.items) {
        if (item.view === state.meta.activeView) {
          return { sectionLabel: grp.label, viewLabel: item.label };
        }
      }
    }
    return { sectionLabel: '销售管理', viewLabel: '经营看板' };
  }

  function filterByGlobalPlatform(list) {
    const scope = state.meta.platformScope || 'ALL';
    if (scope === 'ALL') return list;
    return list.filter(it => (it.platform || 'xianyu') === scope);
  }

  function filterList(list, keys) {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(item =>
      keys.some(k => String(item[k] || '').toLowerCase().includes(q))
    );
  }

  function renderTopbarActions() {
    const v = state.meta.activeView;
    const btns = [];

    if (v === 'overview') {
      btns.push(`<button class="btn" id="btn-open-qr-top" data-ax="open-qr-login">扫码绑定店铺</button>`);
      btns.push(`<button class="btn btn-gold" data-modal="newConsign">+ 发货设置</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newOrder" data-ax="create-order">+ 手动录单发卡</button>`);
    }
    if (v === 'shops') {
      btns.push(`<button class="btn" id="btn-sync-all-shops" data-ax="sync-all-shops">同步全部店铺</button>`);
      btns.push(`<button class="btn" data-modal="newShop" data-ax="open-create-shop">+ 手动建店</button>`);
      btns.push(`<button class="btn btn-primary" id="btn-open-qr-top" data-ax="open-qr-login">+ 扫码登录绑定</button>`);
    }
    if (v === 'products') {
      btns.push(`<button class="btn" id="btn-sync-products" data-ax="sync-products">同步平台商品</button>`);
      btns.push(`<button class="btn btn-gold" data-modal="newConsign">+ 配置发货设置</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newProduct">+ 发布/新建商品</button>`);
    }
    if (v === 'orders') {
      btns.push(`<button class="btn" id="btn-sync-orders" data-ax="sync-orders">同步平台订单</button>`);
      btns.push(`<button class="btn" id="btn-export-orders-csv">导出订单报表</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newOrder" data-ax="create-order">+ 手动录单发卡</button>`);
    }
    if (v === 'refunds') {
      btns.push(`<button class="btn" id="btn-sync-refunds" data-ax="sync-refunds">同步平台售后</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newRefund">+ 登记售后单</button>`);
    }
    if (v === 'kinds') {
      btns.push(`<button class="btn" data-modal="manageCategory">分类管理</button>`);
      btns.push(`<button class="btn" data-modal="importStock">+ 批量加卡</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newKind">+ 创建卡种</button>`);
    }
    if (v === 'stock') {
      btns.push(`<button class="btn" data-modal="copyStock">迁移/复制卡密</button>`);
      btns.push(`<button class="btn" data-modal="takeStock">手动提卡</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="importStock" data-ax="import-stock">+ 批量加卡入库</button>`);
    }
    if (v === 'consign') {
      btns.push(`<button class="btn" id="btn-open-statement-tab">发货声明配置</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newConsign">+ 新建发货设置</button>`);
    }
    if (v === 'groups') {
      btns.push(`<button class="btn btn-primary" data-modal="newGroup">+ 新建组合卡种</button>`);
    }
    if (v === 'templates') {
      btns.push(`<button class="btn btn-primary" data-modal="newTemplate">+ 新建卡密/详情模板</button>`);
    }
    if (v === 'records') {
      btns.push(`<button class="btn" id="btn-export-records-csv">导出发卡流水</button>`);
    }
    if (v === 'autoreply') {
      btns.push(`<button class="btn" id="btn-import-ar-presets">导入闲管家预设话术</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newAutoReply">+ 新建自动回复</button>`);
    }
    if (v === 'buylimit') {
      btns.push(`<button class="btn btn-primary" data-modal="newBuyLimit">+ 新建限购规则</button>`);
    }
    if (v === 'blacklist') {
      btns.push(`<button class="btn btn-primary" data-modal="newBlacklist">+ 添加风控黑名单</button>`);
    }

    const themeLabel = state.meta.theme === 'dark' ? '浅色' : '深色';
    btns.push(`<button class="btn" data-action="theme.toggle" data-ax="theme-toggle">${themeLabel}</button>`);
    return btns.join('');
  }

  function renderViewContent() {
    const v = state.meta.activeView;

    // ==========================================
    // 1. 销售管理 -> 经营看板 (Overview)
    // ==========================================
    if (v === 'overview') {
      const m = Engine.getOverviewMetrics(state);
      const shopRows = state.sales.shops.length ? state.sales.shops.map(s => {
        const prodCount = state.sales.products.filter(p => p.shopId === s.id && p.online).length || s.onSaleCount || 0;
        return `
        <tr>
          <td><span class="plat-tag ${s.platform === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
          <td>
            <div class="shop-info-cell">
              ${s.avatar ? `<img class="shop-avatar" src="${esc(s.avatar)}" alt="" />` : `<span class="shop-avatar">${esc((s.nick || '店').slice(0, 1))}</span>`}
              <div class="prod-meta-col">
                <span class="prod-title-line">${esc(s.nick)} ${s.shopLevel ? `<span class="badge-tag badge-accent">${esc(s.shopLevel)}</span>` : ''}</span>
                <span class="prod-sub-line">${esc(s.creditText || s.memberId)}${s.ipLocation ? ' · ' + esc(s.ipLocation) : ''}</span>
              </div>
            </div>
          </td>
          <td class="mono">${prodCount} 件</td>
          <td><span class="status-cell"><span class="dot ${s.online ? 'dot-ok' : 'dot-err'}"></span>${s.online ? '在线守护' : '离线'}</span></td>
          <td class="mono">${s.todayOrders} 单</td>
          <td class="mono">¥${Number(s.todayRevenue).toFixed(2)}</td>
          <td><button class="btn btn-sm" data-sync-shop="${esc(s.id)}">同步</button></td>
        </tr>
      `}).join('') : `<tr><td colspan="7" class="empty-cell">暂无已绑定店铺，请点击右上角「扫码绑定店铺」接入闲鱼或淘宝账号</td></tr>`;

      const recentRecords = state.kami.records.length ? state.kami.records.slice(0, 7).map(r => {
        const stageCls = r.stage === 'receive_gift' ? 'stage-pill-receive' : r.stage === 'rate_gift' ? 'stage-pill-rate' : 'stage-pill-paid';
        return `
        <tr>
          <td class="mono">${esc(r.orderNo)}</td>
          <td>${esc(r.buyerNick)}</td>
          <td><span class="stage-pill ${stageCls}">${esc(r.trigger || '付款后发货')}</span></td>
          <td class="mono">${esc(r.cardSummary)}</td>
          <td class="mono">${r.latencyMs}ms</td>
        </tr>
      `}).join('') : `<tr><td colspan="5" class="empty-cell">暂无自动发卡或赠礼流水</td></tr>`;

      return `
        <div class="kpi-grid">
          <div class="kpi-cell">
            <span class="kpi-label"><span>今日成交额</span><span class="badge-tag badge-ok">实时</span></span>
            <span class="kpi-value">¥${m.totalRevenue.toFixed(2)}</span>
            <span class="kpi-foot">闲鱼 ${m.xianyuShops} 店 · 淘宝 ${m.taobaoShops} 店</span>
          </div>
          <div class="kpi-cell">
            <span class="kpi-label"><span>已发卡订单</span><span class="badge-tag badge-accent">秒发</span></span>
            <span class="kpi-value">${m.deliveredOrders}</span>
            <span class="kpi-foot">闲鱼 ${m.xianyuOrders} 单 · 淘宝 ${m.taobaoOrders} 单</span>
          </div>
          <div class="kpi-cell">
            <span class="kpi-label"><span>收货/好评赠礼</span><span class="badge-tag badge-warn">营销</span></span>
            <span class="kpi-value">${m.giftDispatchedCount || 0}</span>
            <span class="kpi-foot">收货后赠送 & 好评后赠送</span>
          </div>
          <div class="kpi-cell">
            <span class="kpi-label"><span>可用卡密库存</span><span class="badge-tag">仓库</span></span>
            <span class="kpi-value">${m.unsoldCards}</span>
            <span class="kpi-foot">累计已售出 ${m.soldCards || 0} 张</span>
          </div>
          <div class="kpi-cell">
            <span class="kpi-label"><span>平均发卡耗时</span><span class="badge-tag badge-ok">极速</span></span>
            <span class="kpi-value">${m.avgLatency}ms</span>
            <span class="kpi-foot">24小时全自动值守</span>
          </div>
          <div class="kpi-cell">
            <span class="kpi-label"><span>待处理售后</span><span class="badge-tag">闭环</span></span>
            <span class="kpi-value">${m.pendingRefunds}</span>
            <span class="kpi-foot">支持退单自动退卡回库</span>
          </div>
        </div>

        <div class="filter-bar" style="margin-bottom:16px;">
          <div class="batch-bar">
            <button class="btn btn-primary" data-quick-nav="kami:consign">⚡ 发货设置 (付款发货/收货赠送/好评赠送)</button>
            <button class="btn" data-quick-nav="kami:kinds">🗂 创建卡种与导卡</button>
            <button class="btn" data-quick-nav="sales:orders">📦 闲鱼订单 / 淘宝订单</button>
            <button class="btn" data-quick-nav="kami:templates">📝 卡密模板与变量</button>
            <button class="btn" data-quick-nav="common:autoreply">💬 智能客服自动回复</button>
          </div>
        </div>

        <div class="split-grid">
          <div class="panel">
            <div class="panel-header">
              <span>实时发卡与赠礼流水（付款发货 / 收货赠送 / 好评赠送）</span>
              <span class="mono">${state.kami.records.length} 条</span>
            </div>
            <table class="data-table">
              <thead><tr><th>订单号</th><th>买家</th><th>触发阶段</th><th>发放卡密 / 赠礼</th><th>耗时</th></tr></thead>
              <tbody>${recentRecords}</tbody>
            </table>
          </div>
          <div class="panel">
            <div class="panel-header">
              <span>已授权店铺矩阵</span>
              <span class="mono">${state.sales.shops.length} 家</span>
            </div>
            <table class="data-table">
              <thead><tr><th>平台</th><th>店铺名称</th><th>在售</th><th>状态</th><th>今日单量</th><th>成交额</th><th>操作</th></tr></thead>
              <tbody>${shopRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    // ==========================================
    // 2. 销售管理 -> 店铺管理 (Shops)
    // ==========================================
    if (v === 'shops') {
      let rawShops = filterByGlobalPlatform(state.sales.shops);
      if (shopPlatFilter !== 'ALL') rawShops = rawShops.filter(s => (s.platform || 'xianyu') === shopPlatFilter);
      const list = filterList(rawShops, ['nick', 'memberId', 'sellerId', 'id', 'platform', 'ipLocation', 'creditText']);
      return `
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${shopPlatFilter === 'ALL' ? 'active' : ''}" data-shop-plat="ALL">全部店铺 (${state.sales.shops.length})</button>
            <button class="filter-pill ${shopPlatFilter === 'xianyu' ? 'active' : ''}" data-shop-plat="xianyu">闲鱼店铺 (${state.sales.shops.filter(s => (s.platform || 'xianyu') === 'xianyu').length})</button>
            <button class="filter-pill ${shopPlatFilter === 'taobao' ? 'active' : ''}" data-shop-plat="taobao">淘宝店铺 (${state.sales.shops.filter(s => s.platform === 'taobao').length})</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>平台</th>
                <th>店铺名称 / 等级信用</th>
                <th>卖家账号 / UID</th>
                <th>在售宝贝</th>
                <th>网关授权态</th>
                <th>最近同步</th>
                <th>自动发货</th>
                <th>自动擦亮</th>
                <th>今日单量</th>
                <th>今日营收</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(s => {
                const onSaleCnt = state.sales.products.filter(p => p.shopId === s.id && p.online).length || s.onSaleCount || 0;
                return `
                <tr>
                  <td class="mono">${esc(s.id)}</td>
                  <td><span class="plat-tag ${s.platform === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                  <td>
                    <div class="shop-info-cell">
                      ${s.avatar ? `<img class="shop-avatar" src="${esc(s.avatar)}" alt="" />` : `<span class="shop-avatar">${esc((s.nick || '店').slice(0, 1))}</span>`}
                      <div class="prod-meta-col">
                        <span class="prod-title-line">${esc(s.nick)} ${s.shopLevel ? `<span class="badge-tag badge-accent">${esc(s.shopLevel)}</span>` : ''}</span>
                        <span class="prod-sub-line">${esc(s.creditText || '已实名认证')}${s.ipLocation ? ' · ' + esc(s.ipLocation) : ''}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="prod-meta-col">
                      <span class="mono">${esc(s.memberId)}</span>
                      ${s.sellerId && s.sellerId !== s.memberId ? `<span class="prod-sub-line mono">UID: ${esc(s.sellerId)}</span>` : ''}
                    </div>
                  </td>
                  <td class="mono">${onSaleCnt} 件</td>
                  <td>
                    <span class="status-cell">
                      <span class="dot ${s.online ? 'dot-ok' : 'dot-err'}"></span>
                      <span class="mono">${s.online ? '已授权' : '离线'}${s.mtopToken ? ' · ' + esc(String(s.mtopToken).slice(0, 8)) : ''}</span>
                    </span>
                  </td>
                  <td class="mono">${esc(s.lastSyncAt || '—')}</td>
                  <td><button class="switch ${s.autoDeliver ? 'on' : ''}" data-action="shop.toggleAutoDeliver" data-id="${esc(s.id)}"></button></td>
                  <td><button class="switch ${s.autoPolish ? 'on' : ''}" data-action="shop.toggleAutoPolish" data-id="${esc(s.id)}"></button></td>
                  <td class="mono">${s.todayOrders}</td>
                  <td class="mono">¥${Number(s.todayRevenue).toFixed(2)}</td>
                  <td>
                    <div class="action-group">
                      <button class="btn btn-sm btn-primary" data-qr-shop="${esc(s.id)}">扫码重登</button>
                      <button class="btn btn-sm" data-sync-shop="${esc(s.id)}">同步</button>
                      <button class="btn btn-sm" data-edit-shop="${esc(s.id)}">配置</button>
                      <button class="btn btn-sm" data-action="shop.toggleOnline" data-id="${esc(s.id)}">${s.online ? '下线' : '上线'}</button>
                      <button class="btn btn-sm btn-danger" data-action="shop.delete" data-id="${esc(s.id)}">解绑</button>
                    </div>
                  </td>
                </tr>
              `}).join('') : `<tr><td colspan="12" class="empty-cell">暂无店铺，请点击「+ 扫码登录绑定」或「+ 手动建店」接入真实店铺</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 3. 销售管理 -> 商品管理 (Products)
    // ==========================================
    if (v === 'products') {
      let rawProds = filterByGlobalPlatform(state.sales.products);
      if (prodPlatFilter !== 'ALL') rawProds = rawProds.filter(p => (p.platform || 'xianyu') === prodPlatFilter);
      if (prodStatusFilter === 'online') rawProds = rawProds.filter(p => p.online);
      if (prodStatusFilter === 'offline') rawProds = rawProds.filter(p => !p.online);
      if (prodStatusFilter === 'configured') {
        rawProds = rawProds.filter(p => state.kami.consignRules.some(r => r.productId === p.id && r.enabled));
      }
      if (prodShopFilter !== 'ALL') rawProds = rawProds.filter(p => p.shopId === prodShopFilter);
      const list = filterList(rawProds, ['title', 'xianyuItemId', 'id', 'platform', 'desc']);
      const onlineCnt = state.sales.products.filter(p => p.online).length;
      const offlineCnt = state.sales.products.filter(p => !p.online).length;

      return `
        <div class="subnav-tabs">
          <button class="subnav-tab ${prodPlatFilter === 'ALL' ? 'active' : ''}" data-prod-plat="ALL">全部平台商品 (${state.sales.products.length})</button>
          <button class="subnav-tab ${prodPlatFilter === 'xianyu' ? 'active' : ''}" data-prod-plat="xianyu">闲鱼管家商品 (${state.sales.products.filter(p => (p.platform || 'xianyu') === 'xianyu').length})</button>
          <button class="subnav-tab ${prodPlatFilter === 'taobao' ? 'active' : ''}" data-prod-plat="taobao">淘宝商品管理 (${state.sales.products.filter(p => p.platform === 'taobao').length})</button>
        </div>
        <div class="filter-bar">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <div class="filter-pills">
              <button class="filter-pill ${prodStatusFilter === 'ALL' ? 'active' : ''}" data-prod-filter="ALL">全部 (${state.sales.products.length})</button>
              <button class="filter-pill ${prodStatusFilter === 'online' ? 'active' : ''}" data-prod-filter="online">出售中 (${onlineCnt})</button>
              <button class="filter-pill ${prodStatusFilter === 'offline' ? 'active' : ''}" data-prod-filter="offline">仓库/已下架 (${offlineCnt})</button>
              <button class="filter-pill ${prodStatusFilter === 'configured' ? 'active' : ''}" data-prod-filter="configured">已配自动发货</button>
            </div>
            <select class="select-inline" id="prod-shop-filter">
              <option value="ALL">全部店铺</option>
              ${state.sales.shops.map(s => `<option value="${esc(s.id)}" ${prodShopFilter === s.id ? 'selected' : ''}>${esc(s.nick)}</option>`).join('')}
            </select>
          </div>
          <div class="batch-bar">
            <button class="btn btn-sm" data-batch-prod="polish">一键全部擦亮</button>
            <button class="btn btn-sm" data-batch-prod="online">批量上架</button>
            <button class="btn btn-sm" data-batch-prod="offline">批量下架</button>
            <button class="btn btn-sm" data-batch-prod="applyTemplate">批量套用详情模板</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台</th>
                <th>平台宝贝ID</th>
                <th>商品信息</th>
                <th>所属店铺</th>
                <th>售价 / 原价</th>
                <th>库存</th>
                <th>绑定主卡种</th>
                <th>三阶段发货策略状态</th>
                <th>自动擦亮</th>
                <th>售罄补货</th>
                <th>在售</th>
                <th>热度 / 销量</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(p => {
                const shop = state.sales.shops.find(s => s.id === p.shopId);
                const plat = p.platform || (shop && shop.platform) || 'xianyu';
                const rule = state.kami.consignRules.find(r => r.productId === p.id);
                const kindOptions = `<option value="">未绑定卡种</option>` + state.kami.kinds.map(k =>
                  `<option value="${esc(k.id)}" ${p.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`
                ).join('');
                const descPreview = String(p.desc || '').replace(/\s+/g, ' ').slice(0, 32);
                return `
                  <tr>
                    <td><span class="plat-tag ${plat === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${plat === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                    <td class="mono">${esc(p.xianyuItemId || '—')}</td>
                    <td>
                      <div class="prod-info-cell">
                        ${p.picUrl ? `<img class="prod-thumb" src="${esc(p.picUrl)}" alt="" />` : `<span class="shop-avatar" style="border-radius:7px;width:40px;height:40px;">宝</span>`}
                        <div class="prod-meta-col">
                          <span class="prod-title-line" title="${esc(p.title)}">${esc(p.title)}</span>
                          <span class="prod-sub-line" title="${esc(p.desc || '')}">${esc(descPreview || '支持24h自动发卡')}</span>
                        </div>
                      </div>
                    </td>
                    <td>${esc(shop ? shop.nick : (p.shopId || '—'))}</td>
                    <td class="mono">
                      ¥${Number(p.price).toFixed(2)}
                      ${p.originalPrice && Number(p.originalPrice) > Number(p.price) ? `<span class="price-ori">¥${Number(p.originalPrice)}</span>` : ''}
                    </td>
                    <td class="mono">${p.stock}</td>
                    <td><select class="select-inline" style="height:25px; width:136px;" data-bind-kind-prod="${esc(p.id)}">${kindOptions}</select></td>
                    <td>
                      <div class="action-group">
                        <span class="stage-pill ${rule && rule.paidEnabled !== false ? 'stage-pill-paid' : 'badge-tag'}">${rule && rule.paidEnabled !== false ? '✓ 付款秒发' : '未设付款发'}</span>
                        ${rule && rule.receiveGiftEnabled ? `<span class="stage-pill stage-pill-receive">✓ 收货赠礼</span>` : ''}
                        ${rule && rule.rateGiftEnabled ? `<span class="stage-pill stage-pill-rate">✓ 好评返礼</span>` : ''}
                      </div>
                    </td>
                    <td><button class="switch ${p.autoPolish ? 'on' : ''}" data-action="product.togglePolish" data-id="${esc(p.id)}"></button></td>
                    <td><button class="switch ${p.autoRestock ? 'on' : ''}" data-action="product.toggleRestock" data-id="${esc(p.id)}"></button></td>
                    <td><button class="switch ${p.online ? 'on' : ''}" data-action="product.toggleOnline" data-id="${esc(p.id)}"></button></td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="mono">${p.wantCnt ? `${p.wantCnt}人想要` : `已售 ${p.sales || 0}`}</span>
                        ${p.browseCnt ? `<span class="prod-sub-line mono">${p.browseCnt} 浏览</span>` : ''}
                      </div>
                    </td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm btn-gold" data-config-prod-consign="${esc(p.id)}">发货设置</button>
                        <button class="btn btn-sm" data-polish-prod="${esc(p.id)}">擦亮</button>
                        <button class="btn btn-sm" data-edit-prod="${esc(p.id)}">编辑</button>
                        <button class="btn btn-sm btn-danger" data-action="product.delete" data-id="${esc(p.id)}">删除</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="13" class="empty-cell">暂无商品，绑定店铺后可点击「同步平台商品」或「+ 发布/新建商品」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 4. 销售管理 -> 闲鱼订单 & 淘宝订单 (Orders)
    // ==========================================
    if (v === 'orders') {
      let rawOrders = filterByGlobalPlatform(state.sales.orders);
      if (orderPlatFilter !== 'ALL') {
        rawOrders = rawOrders.filter(o => (o.platform || 'xianyu') === orderPlatFilter);
      }
      if (orderStatusFilter !== 'ALL') {
        rawOrders = rawOrders.filter(o => o.status === orderStatusFilter);
      }
      const list = filterList(rawOrders, ['orderNo', 'buyerNick', 'deliveredCard', 'receiveGiftCard', 'rateGiftCard', 'status', 'platform', 'sellerRemark']);
      const statusMap = {
        pending_ship: { label: '待发货', dot: 'dot-warn' },
        shipped: { label: '已发货/待收货', dot: 'dot-ok' },
        completed: { label: '已收货', dot: 'dot-ok' },
        rated: { label: '已好评', dot: 'dot-ok' },
        refunded: { label: '已退单退卡', dot: 'dot-warn' },
        closed: { label: '已关闭', dot: 'dot-err' },
        blocked: { label: '风控拦截', dot: 'dot-err' }
      };
      const flagEmoji = { red: '🚩红旗', yellow: '🏳️黄旗', green: '🟢绿旗', blue: '🔵蓝旗', purple: '🟣紫旗' };

      const xyCount = state.sales.orders.filter(o => (o.platform || 'xianyu') === 'xianyu').length;
      const tbCount = state.sales.orders.filter(o => o.platform === 'taobao').length;

      return `
        <div class="subnav-tabs">
          <button class="subnav-tab ${orderPlatFilter === 'ALL' ? 'active' : ''}" data-order-plat="ALL">全部平台订单 (${state.sales.orders.length})</button>
          <button class="subnav-tab ${orderPlatFilter === 'xianyu' ? 'active' : ''}" data-order-plat="xianyu">闲鱼订单管理 (${xyCount})</button>
          <button class="subnav-tab ${orderPlatFilter === 'taobao' ? 'active' : ''}" data-order-plat="taobao">淘宝订单管理 (${tbCount})</button>
        </div>
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${orderStatusFilter === 'ALL' ? 'active' : ''}" data-order-filter="ALL">全部 (${rawOrders.length})</button>
            <button class="filter-pill ${orderStatusFilter === 'pending_ship' ? 'active' : ''}" data-order-filter="pending_ship">待发货 (${state.sales.orders.filter(o => o.status === 'pending_ship').length})</button>
            <button class="filter-pill ${orderStatusFilter === 'shipped' ? 'active' : ''}" data-order-filter="shipped">已发货/待收货 (${state.sales.orders.filter(o => o.status === 'shipped').length})</button>
            <button class="filter-pill ${orderStatusFilter === 'completed' ? 'active' : ''}" data-order-filter="completed">已确认收货 (${state.sales.orders.filter(o => o.status === 'completed').length})</button>
            <button class="filter-pill ${orderStatusFilter === 'rated' ? 'active' : ''}" data-order-filter="rated">已好评 (${state.sales.orders.filter(o => o.status === 'rated').length})</button>
            <button class="filter-pill ${orderStatusFilter === 'refunded' ? 'active' : ''}" data-order-filter="refunded">退款/售后 (${state.sales.orders.filter(o => o.status === 'refunded').length})</button>
            <button class="filter-pill ${orderStatusFilter === 'blocked' ? 'active' : ''}" data-order-filter="blocked">风控拦截 (${state.sales.orders.filter(o => o.status === 'blocked').length})</button>
          </div>
          <div class="batch-bar">
            <button class="btn btn-sm" id="btn-export-orders-csv-inline">导出订单 CSV</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台 / 订单号</th>
                <th>商品与店铺</th>
                <th>买家昵称</th>
                <th>实付 / 数量</th>
                <th>订单状态</th>
                <th>付款后发货卡密</th>
                <th>收货后赠送 / 好评后赠送</th>
                <th>耗时 / 时间</th>
                <th>全流程操作 (闲管家订单工作台)</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(o => {
                const prod = state.sales.products.find(p => p.id === o.productId);
                const shop = state.sales.shops.find(s => s.id === o.shopId);
                const rule = state.kami.consignRules.find(r => r.productId === o.productId && r.enabled);
                const st = statusMap[o.status] || { label: o.status, dot: 'dot-warn' };
                const plat = o.platform || (shop && shop.platform) || 'xianyu';
                return `
                  <tr>
                    <td>
                      <div class="prod-meta-col">
                        <div>
                          <span class="plat-tag ${plat === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${plat === 'taobao' ? '淘宝' : '闲鱼'}</span>
                          <span class="mono" style="margin-left:4px;font-weight:600;">${esc(o.orderNo)}</span>
                        </div>
                        <span class="prod-sub-line">
                          ${o.flagColor ? `<span class="badge-tag">${esc(flagEmoji[o.flagColor] || o.flagColor)}</span> ` : ''}
                          ${esc(o.sellerRemark ? '备注: ' + o.sellerRemark : (o.deliveryModeLabel || '自动发货系统'))}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="prod-title-line">${esc(prod ? prod.title : '未关联商品')}</span>
                        <span class="prod-sub-line">${esc(shop ? shop.nick : '默认店铺')}</span>
                      </div>
                    </td>
                    <td class="mono">${esc(o.buyerNick)}</td>
                    <td class="mono">¥${Number(o.amount).toFixed(2)} × ${o.quantity || 1}</td>
                    <td><span class="status-cell"><span class="dot ${st.dot}"></span>${st.label}</span></td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="mono" title="${esc(o.deliveredMessage || '')}">${esc(o.deliveredCard || '—')}</span>
                        ${o.expressNo ? `<span class="prod-sub-line mono">物流: ${esc(o.expressCompany || '')} ${esc(o.expressNo)}</span>` : ''}
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        ${o.receiveGiftCard
                          ? `<span class="stage-pill stage-pill-receive" title="${esc(o.receiveGiftMessage || '')}">收货礼: ${esc(o.receiveGiftCard.slice(0, 18))}</span>`
                          : (rule && rule.receiveGiftEnabled ? `<span class="badge-tag">收货待触发赠礼</span>` : `<span class="prod-sub-line">收货礼: —</span>`)}
                        ${o.rateGiftCard
                          ? `<span class="stage-pill stage-pill-rate" title="${esc(o.rateGiftMessage || '')}">好评礼: ${esc(o.rateGiftCard.slice(0, 18))}</span>`
                          : (rule && rule.rateGiftEnabled ? `<span class="badge-tag">好评待触发返礼</span>` : `<span class="prod-sub-line">好评礼: —</span>`)}
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="mono">${o.latencyMs ? `${o.latencyMs}ms` : '—'}</span>
                        <span class="prod-sub-line mono">${esc((o.createdAt || '').slice(5, 16))}</span>
                      </div>
                    </td>
                    <td>
                      <div class="action-group">
                        ${o.status === 'pending_ship' || o.status === 'blocked'
                          ? `<button class="btn btn-sm btn-primary" data-deliver-order="${esc(o.id)}">付款秒发</button>`
                          : ''}
                        ${o.status === 'shipped'
                          ? `<button class="btn btn-sm btn-gold" data-receive-order="${esc(o.id)}" title="确认收货并自动触发收货后赠送">确认收货赠礼</button>`
                          : ''}
                        ${(o.status === 'shipped' || o.status === 'completed')
                          ? `<button class="btn btn-sm btn-success" data-rate-order="${esc(o.id)}" title="买家好评并自动触发好评后赠送">好评返礼</button>`
                          : ''}
                        ${o.deliveredCard
                          ? `<button class="btn btn-sm" data-swap-order="${esc(o.id)}" title="回收旧卡并换新卡重发">换卡重发</button>
                             <button class="btn btn-sm" data-resend-order="${esc(o.id)}">补发</button>
                             <button class="btn btn-sm" data-copy-order="${esc(o.id)}">复制</button>`
                          : `<button class="btn btn-sm" data-logistics-order="${esc(o.id)}">免物流/发货</button>`}
                        <button class="btn btn-sm" data-edit-order="${esc(o.id)}">改价/旗标</button>
                        <button class="btn btn-sm btn-danger" data-blacklist-order="${esc(o.id)}">拉黑</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="9" class="empty-cell">暂无订单数据，可通过「同步平台订单」拉取或点击右上角「+ 手动录单发卡」演练全流程</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 5. 销售管理 -> 售后退款 (Refunds)
    // ==========================================
    if (v === 'refunds') {
      let rawRefunds = filterByGlobalPlatform(state.sales.refunds);
      if (refundPlatFilter !== 'ALL') rawRefunds = rawRefunds.filter(r => (r.platform || 'xianyu') === refundPlatFilter);
      if (refundStatusFilter !== 'ALL') rawRefunds = rawRefunds.filter(r => r.status === refundStatusFilter);
      const list = filterList(rawRefunds, ['refundNo', 'orderNo', 'buyerNick', 'reason']);
      return `
        <div class="subnav-tabs">
          <button class="subnav-tab ${refundPlatFilter === 'ALL' ? 'active' : ''}" data-refund-plat="ALL">全部售后 (${state.sales.refunds.length})</button>
          <button class="subnav-tab ${refundPlatFilter === 'xianyu' ? 'active' : ''}" data-refund-plat="xianyu">闲鱼退款售后 (${state.sales.refunds.filter(r => (r.platform || 'xianyu') === 'xianyu').length})</button>
          <button class="subnav-tab ${refundPlatFilter === 'taobao' ? 'active' : ''}" data-refund-plat="taobao">淘宝退款纠纷 (${state.sales.refunds.filter(r => r.platform === 'taobao').length})</button>
        </div>
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${refundStatusFilter === 'ALL' ? 'active' : ''}" data-refund-filter="ALL">全部 (${state.sales.refunds.length})</button>
            <button class="filter-pill ${refundStatusFilter === 'pending' ? 'active' : ''}" data-refund-filter="pending">待处理 (${state.sales.refunds.filter(r => r.status === 'pending').length})</button>
            <button class="filter-pill ${refundStatusFilter === 'agreed' ? 'active' : ''}" data-refund-filter="agreed">已同意并回库 (${state.sales.refunds.filter(r => r.status === 'agreed').length})</button>
            <button class="filter-pill ${refundStatusFilter === 'rejected' ? 'active' : ''}" data-refund-filter="rejected">已拒绝 (${state.sales.refunds.filter(r => r.status === 'rejected').length})</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台</th>
                <th>售后单号</th>
                <th>关联订单</th>
                <th>买家</th>
                <th>退款金额</th>
                <th>退款原因</th>
                <th>卡密状态</th>
                <th>处理状态</th>
                <th>申请时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => `
                <tr>
                  <td><span class="plat-tag ${(r.platform || 'xianyu') === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${(r.platform || 'xianyu') === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                  <td class="mono">${esc(r.refundNo)}</td>
                  <td class="mono">${esc(r.orderNo)}</td>
                  <td>${esc(r.buyerNick)}</td>
                  <td class="mono">¥${Number(r.amount).toFixed(2)}</td>
                  <td>${esc(r.reason)}</td>
                  <td><span class="badge-tag ${r.cardStatus === 'returned' ? 'badge-ok' : ''}">${r.cardStatus === 'returned' ? '已退卡回库' : '已售出'}</span></td>
                  <td>
                    <span class="status-cell">
                      <span class="dot ${r.status === 'agreed' ? 'dot-ok' : r.status === 'rejected' ? 'dot-err' : 'dot-warn'}"></span>
                      ${r.status === 'agreed' ? '已同意' : r.status === 'rejected' ? '已拒绝' : '待处理'}
                    </span>
                  </td>
                  <td class="mono">${esc(r.createdAt)}</td>
                  <td>
                    ${r.status === 'pending'
                      ? `<button class="btn btn-sm btn-primary" data-agree-refund="${esc(r.id)}">同意并退卡回库</button>
                         <button class="btn btn-sm btn-danger" data-action="refund.reject" data-id="${esc(r.id)}">拒绝</button>`
                      : `<span class="mono">已闭环</span>`}
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="10" class="empty-cell">暂无售后申请</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 6. 卡密仓库 -> 发货设置 (Consign Settings: 闲鱼发货设置 + 淘宝发货设置 + 付款后发货/收货后赠送/好评后赠送 + 发货声明)
    // ==========================================
    if (v === 'consign') {
      const xyRulesCnt = state.kami.consignRules.filter(r => (r.platform || 'xianyu') === 'xianyu').length;
      const tbRulesCnt = state.kami.consignRules.filter(r => r.platform === 'taobao').length;

      if (consignSubTab === 'statement') {
        const xyStmt = (state.kami.statements && state.kami.statements.xianyu) || { enabled: true, position: 'bottom', content: '' };
        const tbStmt = (state.kami.statements && state.kami.statements.taobao) || { enabled: true, position: 'bottom', content: '' };
        return `
          <div class="subnav-tabs">
            <button class="subnav-tab" data-consign-tab="ALL">全部发货设置 (${state.kami.consignRules.length})</button>
            <button class="subnav-tab" data-consign-tab="xianyu">闲鱼发货设置 (${xyRulesCnt})</button>
            <button class="subnav-tab" data-consign-tab="taobao">淘宝发货设置 (${tbRulesCnt})</button>
            <button class="subnav-tab active" data-consign-tab="statement">发货声明设置 (闲鱼/淘宝)</button>
          </div>
          <div class="split-grid">
            <div class="panel">
              <div class="panel-header">
                <span>闲鱼全局发货声明 (/kam/send/statement)</span>
                <span class="badge-tag badge-ok">${xyStmt.enabled ? '已启用' : '已停用'}</span>
              </div>
              <div class="modal-body">
                <div class="field-row">
                  <span class="field-label">启用闲鱼声明</span>
                  <input type="checkbox" id="stmt-xy-enabled" ${xyStmt.enabled ? 'checked' : ''} />
                </div>
                <div class="field-row">
                  <span class="field-label">展示位置</span>
                  <select id="stmt-xy-pos" class="select-inline">
                    <option value="bottom" ${xyStmt.position === 'bottom' ? 'selected' : ''}>追加在发货消息底部</option>
                    <option value="top" ${xyStmt.position === 'top' ? 'selected' : ''}>置于发货消息顶部</option>
                  </select>
                </div>
                <textarea id="stmt-xy-content" class="textarea-block">${esc(xyStmt.content)}</textarea>
                <div style="display:flex; justify-content:flex-end;">
                  <button class="btn btn-primary" id="btn-save-xy-statement">保存闲鱼发货声明</button>
                </div>
              </div>
            </div>
            <div class="panel">
              <div class="panel-header">
                <span>淘宝全局发货声明 (/kam/send/tb-statement)</span>
                <span class="badge-tag badge-ok">${tbStmt.enabled ? '已启用' : '已停用'}</span>
              </div>
              <div class="modal-body">
                <div class="field-row">
                  <span class="field-label">启用淘宝声明</span>
                  <input type="checkbox" id="stmt-tb-enabled" ${tbStmt.enabled ? 'checked' : ''} />
                </div>
                <div class="field-row">
                  <span class="field-label">展示位置</span>
                  <select id="stmt-tb-pos" class="select-inline">
                    <option value="bottom" ${tbStmt.position === 'bottom' ? 'selected' : ''}>追加在发货消息底部</option>
                    <option value="top" ${tbStmt.position === 'top' ? 'selected' : ''}>置于发货消息顶部</option>
                  </select>
                </div>
                <textarea id="stmt-tb-content" class="textarea-block">${esc(tbStmt.content)}</textarea>
                <div style="display:flex; justify-content:flex-end;">
                  <button class="btn btn-primary" id="btn-save-tb-statement">保存淘宝发货声明</button>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      let rawRules = filterByGlobalPlatform(state.kami.consignRules);
      if (consignSubTab === 'xianyu' || consignSubTab === 'taobao') {
        rawRules = rawRules.filter(r => (r.platform || 'xianyu') === consignSubTab);
      }
      const list = filterList(rawRules, ['name', 'postscript', 'statement', 'id']);
      const contentModeMap = {
        kind: '卡密仓库卡种',
        group: '组合卡种打包',
        text: '固定文本/网盘',
        api: '自定义API直充'
      };
      const deliveryModeMap = {
        virtual_and_im: '自动改发货状态+聊天发卡',
        im_only: '仅聊天窗口发送卡密',
        status_only: '仅修改订单为已发货'
      };

      return `
        <div class="subnav-tabs">
          <button class="subnav-tab ${consignSubTab === 'ALL' ? 'active' : ''}" data-consign-tab="ALL">全部发货设置 (${state.kami.consignRules.length})</button>
          <button class="subnav-tab ${consignSubTab === 'xianyu' ? 'active' : ''}" data-consign-tab="xianyu">闲鱼发货设置 (${xyRulesCnt})</button>
          <button class="subnav-tab ${consignSubTab === 'taobao' ? 'active' : ''}" data-consign-tab="taobao">淘宝发货设置 (${tbRulesCnt})</button>
          <button class="subnav-tab ${consignSubTab === 'statement' ? 'active' : ''}" data-consign-tab="statement">发货声明设置 (闲鱼/淘宝)</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台 / ID</th>
                <th>规则名称与绑定商品</th>
                <th>内容方式 / 发货方式</th>
                <th>① 付款后发货</th>
                <th>② 收货后赠送</th>
                <th>③ 好评后赠送</th>
                <th>内容模板 / 发货附言 / 声明</th>
                <th>累计触发</th>
                <th>总开关</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => {
                const prod = state.sales.products.find(p => p.id === r.productId);
                const cMode = r.contentMode || r.targetType || 'kind';
                const targetObj = cMode === 'group'
                  ? state.kami.groups.find(g => g.id === r.targetId)
                  : cMode === 'text'
                    ? { name: `定文: ${(r.fixedText || '').slice(0, 14)}` }
                    : state.kami.kinds.find(k => k.id === r.targetId);
                const rcvKind = state.kami.kinds.find(k => k.id === r.receiveGiftTargetId) || state.kami.groups.find(g => g.id === r.receiveGiftTargetId);
                const rateKind = state.kami.kinds.find(k => k.id === r.rateGiftTargetId) || state.kami.groups.find(g => g.id === r.rateGiftTargetId);
                const tpl = state.kami.templates.find(t => t.id === r.templateId);
                const plat = r.platform || (prod && prod.platform) || 'xianyu';

                return `
                  <tr>
                    <td>
                      <div class="prod-meta-col">
                        <span class="plat-tag ${plat === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${plat === 'taobao' ? '淘宝' : '闲鱼'}</span>
                        <span class="mono prod-sub-line">${esc(r.id)}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="prod-title-line">${esc(r.name)}</span>
                        <span class="prod-sub-line">${esc(prod ? prod.title : (r.productId || '全部商品'))}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="badge-tag badge-accent">${esc(contentModeMap[cMode] || '卡密仓库卡种')}</span>
                        <span class="prod-sub-line">${esc(deliveryModeMap[r.deliveryMode || 'virtual_and_im'])} · ${r.quantityMode === 'fixed_one' ? '固定1份' : '按购买数量'}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <div style="display:flex;align-items:center;gap:6px;">
                          <button class="switch ${r.paidEnabled !== false ? 'on' : ''}" data-consign-stage-toggle="${esc(r.id)}" data-stage="paid"></button>
                          <span class="stage-pill stage-pill-paid">${r.paidEnabled !== false ? '付款秒发' : '已关'}</span>
                        </div>
                        <span class="prod-sub-line">${esc(targetObj ? targetObj.name : (r.targetId || '未绑卡种'))}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <div style="display:flex;align-items:center;gap:6px;">
                          <button class="switch ${r.receiveGiftEnabled ? 'on' : ''}" data-consign-stage-toggle="${esc(r.id)}" data-stage="receive"></button>
                          <span class="stage-pill ${r.receiveGiftEnabled ? 'stage-pill-receive' : 'badge-tag'}">${r.receiveGiftEnabled ? '收货赠送' : '未开启'}</span>
                        </div>
                        <span class="prod-sub-line">${r.receiveGiftEnabled ? esc(r.receiveGiftType === 'text' ? r.receiveGiftText : (rcvKind ? rcvKind.name : '赠品卡种')) : '确认收货后自动送'}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <div style="display:flex;align-items:center;gap:6px;">
                          <button class="switch ${r.rateGiftEnabled ? 'on' : ''}" data-consign-stage-toggle="${esc(r.id)}" data-stage="rate"></button>
                          <span class="stage-pill ${r.rateGiftEnabled ? 'stage-pill-rate' : 'badge-tag'}">${r.rateGiftEnabled ? '好评赠送' : '未开启'}</span>
                        </div>
                        <span class="prod-sub-line">${r.rateGiftEnabled ? esc(r.rateGiftType === 'text' ? r.rateGiftText : (rateKind ? rateKind.name : '福利卡种')) : '买家好评后自动送'}</span>
                      </div>
                    </td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="prod-title-line">${esc(tpl ? tpl.name : r.templateId)}</span>
                        <span class="prod-sub-line">附言: ${esc(r.postscript || '无')}</span>
                        ${r.statement ? `<span class="prod-sub-line">声明: ${esc(r.statement.slice(0, 18))}</span>` : ''}
                      </div>
                    </td>
                    <td class="mono">
                      <div>发卡 ${r.hitCount || 0}</div>
                      <div class="prod-sub-line">赠礼 ${(r.receiveGiftCount || 0) + (r.rateGiftCount || 0)}</div>
                    </td>
                    <td><button class="switch ${r.enabled ? 'on' : ''}" data-action="kami.consign.toggle" data-id="${esc(r.id)}"></button></td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm btn-primary" data-edit-consign="${esc(r.id)}">三阶段配置</button>
                        <button class="btn btn-sm" data-copy-consign="${esc(r.id)}">复制</button>
                        <button class="btn btn-sm" data-sync-postscript="${esc(r.id)}" title="将此附言同步应用到全部规则">同步附言</button>
                        <button class="btn btn-sm btn-danger" data-action="kami.consign.delete" data-id="${esc(r.id)}">删除</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="10" class="empty-cell">暂无发货设置，请点击右上角「+ 新建发货设置」配置付款后发货、收货后赠送、好评后赠送</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 7. 卡密仓库 -> 卡种管理与创建卡种 (Kinds)
    // ==========================================
    if (v === 'kinds') {
      let rawKinds = state.kami.kinds;
      if (kindCategoryFilter !== 'ALL') {
        rawKinds = rawKinds.filter(k => (k.category || '默认分类') === kindCategoryFilter);
      }
      const list = filterList(rawKinds, ['name', 'category', 'id', 'remark']);
      const typeLabel = {
        fixed: '固定卡密 (一单一卡)',
        cycle: '循环卡密 (重复发放)',
        text: '图文/固定口令',
        api: '自定义API接口'
      };
      const orderLabel = {
        fifo: '先进先出 (FIFO)',
        lifo: '后进先出 (LIFO)',
        random: '随机发卡'
      };
      const categories = state.kami.categories || ['默认分类'];

      return `
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${kindCategoryFilter === 'ALL' ? 'active' : ''}" data-kind-cat="ALL">全部分类 (${state.kami.kinds.length})</button>
            ${categories.map(cat => `
              <button class="filter-pill ${kindCategoryFilter === cat ? 'active' : ''}" data-kind-cat="${esc(cat)}">${esc(cat)}</button>
            `).join('')}
          </div>
          <div class="batch-bar">
            <button class="btn btn-sm" data-modal="manageCategory">管理卡种分类</button>
            <button class="btn btn-sm btn-primary" data-modal="newKind">+ 创建卡种</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>权重</th>
                <th>卡种ID</th>
                <th>卡种名称</th>
                <th>卡种类型</th>
                <th>所属分类</th>
                <th>发卡顺序</th>
                <th>去重过滤</th>
                <th>未售库存 / 预警</th>
                <th>已售数量</th>
                <th>单张成本</th>
                <th>备注说明</th>
                <th>卡密仓库操作 (加卡 / 查卡 / 提卡 / 编辑)</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(k => {
                const st = Engine.computeKindStats(state, k.id);
                return `
                  <tr>
                    <td class="mono">${k.sort != null ? k.sort : 10}</td>
                    <td class="mono">${esc(k.id)}</td>
                    <td style="font-weight:600;">${esc(k.name)}</td>
                    <td><span class="badge-tag badge-accent">${esc(typeLabel[k.type] || k.type)}</span></td>
                    <td><span class="badge-tag">${esc(k.category || '默认分类')}</span></td>
                    <td class="mono">${esc(orderLabel[k.dispatchOrder || 'fifo'] || '先进先出')}</td>
                    <td><span class="badge-tag ${k.dedup !== false ? 'badge-ok' : ''}">${k.dedup !== false ? '开启去重' : '允许重复'}</span></td>
                    <td class="mono">
                      <span style="font-weight:700;color:${st.lowStock ? 'var(--status-warn)' : 'var(--status-ok)'};">${st.unsold}</span>
                      <span class="prod-sub-line"> (预警≤${st.warnThreshold})</span>
                    </td>
                    <td class="mono">${st.sold}</td>
                    <td class="mono">¥${Number(k.cost || 0).toFixed(2)}</td>
                    <td class="prod-sub-line">${esc(k.remark || '—')}</td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm btn-primary" data-add-card-for-kind="${esc(k.id)}">+ 加卡</button>
                        <button class="btn btn-sm" data-manage-kind-stock="${esc(k.id)}">管理卡密</button>
                        <button class="btn btn-sm" data-take-kind-stock="${esc(k.id)}">提卡</button>
                        <button class="btn btn-sm" data-edit-kind="${esc(k.id)}">编辑卡种</button>
                        <button class="btn btn-sm btn-danger" data-action="kami.kind.delete" data-id="${esc(k.id)}">删除</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="12" class="empty-cell">暂无卡种，请点击右上角「+ 创建卡种」建立卡密分类与发卡规则</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 8. 卡密仓库 -> 卡密库存 (Stock / Manage Card)
    // ==========================================
    if (v === 'stock') {
      let rawStock = state.kami.stock;
      if (stockStatusFilter !== 'ALL') rawStock = rawStock.filter(s => s.status === stockStatusFilter);
      if (stockKindFilter !== 'ALL') rawStock = rawStock.filter(s => s.kindId === stockKindFilter);
      const list = filterList(rawStock, ['cardNo', 'cardPwd', 'orderNo', 'buyerNick', 'status']);
      return `
        <div class="filter-bar">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <div class="filter-pills">
              <button class="filter-pill ${stockStatusFilter === 'ALL' ? 'active' : ''}" data-stock-filter="ALL">全部 (${state.kami.stock.length})</button>
              <button class="filter-pill ${stockStatusFilter === 'unsold' ? 'active' : ''}" data-stock-filter="unsold">未售库存 (${state.kami.stock.filter(s => s.status === 'unsold').length})</button>
              <button class="filter-pill ${stockStatusFilter === 'sold' ? 'active' : ''}" data-stock-filter="sold">已售卡密 (${state.kami.stock.filter(s => s.status === 'sold').length})</button>
            </div>
            <select class="select-inline" id="stock-kind-filter">
              <option value="ALL">全部卡种</option>
              ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${stockKindFilter === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
            </select>
          </div>
          <div class="batch-bar">
            <button class="btn btn-sm" data-modal="copyStock">复制迁移卡密</button>
            <button class="btn btn-sm" id="btn-clear-sold-stock">清理已售卡密</button>
            <button class="btn btn-sm" data-modal="takeStock">手动提卡出库</button>
            <button class="btn btn-sm" id="btn-export-stock-inline">导出当前库存</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>所属卡种</th>
                <th>卡号 / 链接</th>
                <th>卡密 / 提取码</th>
                <th>状态</th>
                <th>优先发卡</th>
                <th>MD5去重指纹</th>
                <th>关联订单 / 买家</th>
                <th>入库 / 售出时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(s => {
                const kind = state.kami.kinds.find(k => k.id === s.kindId);
                return `
                  <tr>
                    <td class="mono">${esc(s.id)}</td>
                    <td><span class="badge-tag badge-accent">${esc(kind ? kind.name : s.kindId)}</span></td>
                    <td class="mono">${esc(s.cardNo)}</td>
                    <td class="mono">${esc(s.cardPwd)}</td>
                    <td>
                      <span class="status-cell">
                        <span class="dot ${s.status === 'unsold' ? 'dot-ok' : 'dot-warn'}"></span>
                        ${s.status === 'unsold' ? '未售' : '已售'}
                      </span>
                    </td>
                    <td><button class="switch ${s.priority ? 'on' : ''}" data-action="kami.stock.togglePriority" data-id="${esc(s.id)}"></button></td>
                    <td class="mono">${esc((s.md5 || '').slice(0, 10))}</td>
                    <td class="mono">${esc(s.orderNo ? `${s.orderNo} (${s.buyerNick || ''})` : '—')}</td>
                    <td class="mono">${esc(s.soldAt || s.createdAt || '—')}</td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm" data-action="kami.stock.toggleStatus" data-id="${esc(s.id)}">${s.status === 'unsold' ? '标已售' : '标未售'}</button>
                        <button class="btn btn-sm btn-danger" data-action="kami.stock.recycle" data-id="${esc(s.id)}">移入回收站</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="10" class="empty-cell">暂无卡密库存，请点击右上角「+ 批量加卡入库」导入卡密</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 9. 卡密仓库 -> 组合卡种 (Groups)
    // ==========================================
    if (v === 'groups') {
      const list = filterList(state.kami.groups, ['name', 'id']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>组合ID</th>
                <th>组合卡种名称</th>
                <th>多卡种配比明细 (下单自动按配比打包发卡)</th>
                <th>累计发放套数</th>
                <th>启用状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(g => {
                const summary = g.items.map(it => {
                  const k = state.kami.kinds.find(x => x.id === it.kindId);
                  return `${k ? k.name : it.kindId} ×${it.count}`;
                }).join(' ＋ ');
                return `
                  <tr>
                    <td class="mono">${esc(g.id)}</td>
                    <td style="font-weight:600;">${esc(g.name)}</td>
                    <td><span class="badge-tag badge-accent">${esc(summary || '未配置子卡种')}</span></td>
                    <td class="mono">${g.dispatchedCount} 套</td>
                    <td><button class="switch ${g.enabled ? 'on' : ''}" data-action="kami.group.toggle" data-id="${esc(g.id)}"></button></td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm" data-edit-group="${esc(g.id)}">编辑配比</button>
                        <button class="btn btn-sm btn-danger" data-action="kami.group.delete" data-id="${esc(g.id)}">删除</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="6" class="empty-cell">暂无组合卡种，点击右上角「+ 新建组合卡种」可将主卡与赠品卡打包发放</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 10. 卡密仓库 -> 卡密模板与商品模板 (Templates)
    // ==========================================
    if (v === 'templates') {
      let rawTpls = state.kami.templates;
      if (templateTypeFilter !== 'ALL') {
        rawTpls = rawTpls.filter(t => (t.type || 'message') === templateTypeFilter);
      }
      const list = filterList(rawTpls, ['name', 'content', 'type', 'scene']);
      const typeLabelMap = {
        message: '卡密内容模板',
        description: '商品详情模板',
        shipping: '运费发货模板',
        autorate: '自动评价模板'
      };
      const sceneLabelMap = {
        paid: '付款后发货',
        receive_gift: '收货后赠送',
        rate_gift: '好评后赠送',
        product: '商品详情',
        logistics: '物流包邮',
        rate: '交易回评'
      };
      return `
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${templateTypeFilter === 'ALL' ? 'active' : ''}" data-tpl-filter="ALL">全部模板 (${state.kami.templates.length})</button>
            <button class="filter-pill ${templateTypeFilter === 'message' ? 'active' : ''}" data-tpl-filter="message">卡密内容模板 (付款/收货礼/好评礼)</button>
            <button class="filter-pill ${templateTypeFilter === 'description' ? 'active' : ''}" data-tpl-filter="description">商品详情模板</button>
            <button class="filter-pill ${templateTypeFilter === 'shipping' ? 'active' : ''}" data-tpl-filter="shipping">运费发货模板</button>
            <button class="filter-pill ${templateTypeFilter === 'autorate' ? 'active' : ''}" data-tpl-filter="autorate">自动评价模板</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>模板分类 / 场景</th>
                <th>模板名称</th>
                <th>模板变量格式内容</th>
                <th>实时示例渲染预览</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(t => {
                const tType = t.type || 'message';
                const preview = Engine.renderTemplate(t.content, {
                  order_no: 'XY20261108001',
                  item_title: '终身黑胶VIP年卡',
                  card_no: 'VIP-8899-001',
                  card_pwd: 'PWD-6688',
                  buyer_nick: '悟空买家',
                  price: '29.90',
                  quantity: '1'
                });
                return `
                  <tr>
                    <td class="mono">${esc(t.id)}</td>
                    <td>
                      <div class="prod-meta-col">
                        <span class="badge-tag ${t.isDefault ? 'badge-accent' : ''}">${esc(typeLabelMap[tType] || '卡密内容模板')}${t.isDefault ? ' · 默认' : ''}</span>
                        <span class="prod-sub-line">${esc(sceneLabelMap[t.scene || 'paid'] || '通用场景')}</span>
                      </div>
                    </td>
                    <td style="font-weight:600;">${esc(t.name)}</td>
                    <td class="mono">${esc(t.content)}</td>
                    <td class="mono" style="color:var(--text-secondary);">${esc(preview)}</td>
                    <td><button class="switch ${t.enabled !== false ? 'on' : ''}" data-action="kami.template.toggle" data-id="${esc(t.id)}"></button></td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-sm" data-edit-template="${esc(t.id)}">编辑</button>
                        <button class="btn btn-sm" data-action="kami.template.copy" data-id="${esc(t.id)}">复制</button>
                        ${!t.isDefault ? `<button class="btn btn-sm" data-action="kami.template.setDefault" data-id="${esc(t.id)}">设为默认</button>` : ''}
                        ${tType === 'description' ? `<button class="btn btn-sm btn-primary" data-apply-desc-tpl="${esc(t.id)}">套用至商品</button>` : ''}
                        <button class="btn btn-sm btn-danger" data-action="kami.template.delete" data-id="${esc(t.id)}">删除</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="7" class="empty-cell">暂无模板</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 11. 卡密仓库 -> 发卡与赠礼记录 (Records)
    // ==========================================
    if (v === 'records') {
      let rawRecords = state.kami.records;
      if (recordStageFilter !== 'ALL') {
        rawRecords = rawRecords.filter(r => (r.stage || 'paid') === recordStageFilter);
      }
      const list = filterList(rawRecords, ['orderNo', 'buyerNick', 'productTitle', 'cardSummary', 'trigger', 'kindName']);
      return `
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${recordStageFilter === 'ALL' ? 'active' : ''}" data-rec-filter="ALL">全部流水 (${state.kami.records.length})</button>
            <button class="filter-pill ${recordStageFilter === 'paid' ? 'active' : ''}" data-rec-filter="paid">付款后发货</button>
            <button class="filter-pill ${recordStageFilter === 'receive_gift' ? 'active' : ''}" data-rec-filter="receive_gift">收货后赠送</button>
            <button class="filter-pill ${recordStageFilter === 'rate_gift' ? 'active' : ''}" data-rec-filter="rate_gift">好评后赠送</button>
            <button class="filter-pill ${recordStageFilter === 'manual' ? 'active' : ''}" data-rec-filter="manual">手动提卡</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>流水ID</th>
                <th>订单号</th>
                <th>买家昵称</th>
                <th>商品名称</th>
                <th>卡种 / 组合</th>
                <th>出库卡密 / 赠礼内容</th>
                <th>触发阶段</th>
                <th>耗时</th>
                <th>发放时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => {
                const stCls = r.stage === 'receive_gift' ? 'stage-pill-receive' : r.stage === 'rate_gift' ? 'stage-pill-rate' : 'stage-pill-paid';
                return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td class="mono">${esc(r.orderNo)}</td>
                  <td>${esc(r.buyerNick)}</td>
                  <td>${esc(r.productTitle)}</td>
                  <td>${esc(r.kindName)}</td>
                  <td class="mono">${esc(r.cardSummary)}</td>
                  <td><span class="stage-pill ${stCls}">${esc(r.trigger)}</span></td>
                  <td class="mono">${r.latencyMs}ms</td>
                  <td class="mono">${esc(r.createdAt)}</td>
                  <td>
                    <button class="btn btn-sm" data-copy-record="${esc(r.id)}">复制卡密</button>
                  </td>
                </tr>
              `}).join('') : `<tr><td colspan="10" class="empty-cell">暂无发卡与赠礼流水记录</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 12. 卡密仓库 -> 回收站 (Recycle Bin)
    // ==========================================
    if (v === 'recycle') {
      const list = filterList(state.kami.recycle, ['cardNo', 'cardPwd', 'reason']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>原卡种</th>
                <th>卡号</th>
                <th>卡密</th>
                <th>回收原因</th>
                <th>移入时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => {
                const kind = state.kami.kinds.find(k => k.id === r.kindId);
                return `
                  <tr>
                    <td class="mono">${esc(r.id)}</td>
                    <td>${esc(kind ? kind.name : r.kindId)}</td>
                    <td class="mono">${esc(r.cardNo)}</td>
                    <td class="mono">${esc(r.cardPwd)}</td>
                    <td>${esc(r.reason)}</td>
                    <td class="mono">${esc(r.deletedAt)}</td>
                    <td>
                      <button class="btn btn-sm btn-primary" data-action="kami.recycle.restore" data-id="${esc(r.id)}">恢复入库</button>
                      <button class="btn btn-sm btn-danger" data-action="kami.recycle.deletePermanent" data-id="${esc(r.id)}">彻底删除</button>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="7" class="empty-cell">回收站为空</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 13. 常用功能 -> 智能自动回复 (Auto Reply)
    // ==========================================
    if (v === 'autoreply') {
      let rawAr = state.common.autoReplies;
      if (autoReplySceneFilter !== 'ALL') {
        rawAr = rawAr.filter(r => (r.scene || 'consult') === autoReplySceneFilter);
      }
      const list = filterList(rawAr, ['keyword', 'reply', 'scene']);
      const sceneMap = {
        consult: '买家咨询时',
        unpaid: '拍下未付款',
        paid: '付款后',
        received: '确认收货/好评引导',
        aftersale: '催单与售后'
      };
      const matchMap = {
        contains: '包含关键词',
        exact: '精确匹配',
        regex: '正则匹配'
      };
      return `
        <div class="panel" style="margin-bottom: 14px;">
          <div class="panel-header">
            <div style="display:flex; gap:12px; align-items:center;">
              <span>IM 智能客服回复校验台</span>
              <span class="status-cell">
                <span>总开关</span>
                <button class="switch ${state.common.automation.autoReplyEnabled !== false ? 'on' : ''}" data-action="common.automation.toggle" data-key="autoReplyEnabled"></button>
              </span>
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <select id="ar-test-scene" class="select-inline" style="height:26px;">
                <option value="consult" ${autoReplyTestScene === 'consult' ? 'selected' : ''}>场景：咨询时</option>
                <option value="unpaid" ${autoReplyTestScene === 'unpaid' ? 'selected' : ''}>场景：拍下未付款</option>
                <option value="paid" ${autoReplyTestScene === 'paid' ? 'selected' : ''}>场景：付款后</option>
                <option value="received" ${autoReplyTestScene === 'received' ? 'selected' : ''}>场景：收货/好评引导</option>
                <option value="aftersale" ${autoReplyTestScene === 'aftersale' ? 'selected' : ''}>场景：催单与售后</option>
              </select>
              <input id="ar-test-input" class="input-inline" style="width:240px;height:26px;" placeholder="输入买家消息回车测试" value="${esc(autoReplyTestInput)}" />
              <button class="btn btn-sm btn-primary" id="ar-test-btn">匹配校验</button>
              <span class="mono">${autoReplyTestResult ? (autoReplyTestResult.matched ? '命中: ' + esc(autoReplyTestResult.reply) : '未命中') : ''}</span>
            </div>
          </div>
        </div>
        <div class="filter-bar">
          <div class="filter-pills">
            <button class="filter-pill ${autoReplySceneFilter === 'ALL' ? 'active' : ''}" data-ar-filter="ALL">全部规则 (${state.common.autoReplies.length})</button>
            <button class="filter-pill ${autoReplySceneFilter === 'consult' ? 'active' : ''}" data-ar-filter="consult">买家咨询时</button>
            <button class="filter-pill ${autoReplySceneFilter === 'unpaid' ? 'active' : ''}" data-ar-filter="unpaid">拍下未付款</button>
            <button class="filter-pill ${autoReplySceneFilter === 'received' ? 'active' : ''}" data-ar-filter="received">收货与好评引导</button>
            <button class="filter-pill ${autoReplySceneFilter === 'aftersale' ? 'active' : ''}" data-ar-filter="aftersale">催单与售后</button>
          </div>
          <div class="batch-bar">
            <button class="btn btn-sm" id="btn-import-ar-presets-inline">一键导入闲管家高频回复话术</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>触发场景</th>
                <th>触发词</th>
                <th>匹配模式</th>
                <th>自动回复内容</th>
                <th>适用店铺</th>
                <th>命中次数</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => {
                const shop = state.sales.shops.find(s => s.id === r.shopId);
                return `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td><span class="badge-tag badge-accent">${esc(sceneMap[r.scene || 'consult'] || '买家咨询时')}</span></td>
                  <td class="mono">${esc(r.keyword)}</td>
                  <td>${esc(matchMap[r.matchType] || '包含关键词')}</td>
                  <td>${esc(r.reply)}</td>
                  <td class="mono">${esc(r.shopId === 'ALL' ? '全部店铺' : (shop ? shop.nick : r.shopId))}</td>
                  <td class="mono">${r.hitCount}</td>
                  <td><button class="switch ${r.enabled ? 'on' : ''}" data-action="common.autoreply.toggle" data-id="${esc(r.id)}"></button></td>
                  <td><button class="btn btn-sm btn-danger" data-action="common.autoreply.delete" data-id="${esc(r.id)}">删除</button></td>
                </tr>
              `}).join('') : `<tr><td colspan="9" class="empty-cell">暂无自动回复规则，可点击「一键导入闲管家高频回复话术」或「+ 新建自动回复」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    // ==========================================
    // 14. 常用功能 -> 买家限购 / 黑名单 / 自动任务 / 备份
    // ==========================================
    if (v === 'buylimit') {
      const list = filterList(state.common.buyLimits, ['productId', 'id']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>限购商品</th>
                <th>统计周期(天)</th>
                <th>单买家上限(件)</th>
                <th>已拦截次数</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(b => {
                const prod = state.sales.products.find(p => p.id === b.productId);
                return `
                  <tr>
                    <td class="mono">${esc(b.id)}</td>
                    <td>${esc(prod ? prod.title : b.productId)}</td>
                    <td class="mono">${b.periodDays} 天</td>
                    <td class="mono">${b.maxQuantity} 件</td>
                    <td class="mono">${b.interceptedCount}</td>
                    <td><button class="switch ${b.enabled ? 'on' : ''}" data-action="common.buylimit.toggle" data-id="${esc(b.id)}"></button></td>
                    <td><button class="btn btn-sm btn-danger" data-action="common.buylimit.delete" data-id="${esc(b.id)}">删除</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="7" class="empty-cell">暂无商品限购规则</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'blacklist') {
      const list = filterList(state.common.blacklist, ['buyerNick', 'reason']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>风控买家昵称</th>
                <th>拉黑原因</th>
                <th>已拦截单数</th>
                <th>录入时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(b => `
                <tr>
                  <td class="mono">${esc(b.id)}</td>
                  <td class="mono">${esc(b.buyerNick)}</td>
                  <td>${esc(b.reason)}</td>
                  <td class="mono">${b.interceptedCount}</td>
                  <td class="mono">${esc(b.createdAt)}</td>
                  <td><button class="btn btn-sm btn-danger" data-action="common.blacklist.delete" data-id="${esc(b.id)}">移除</button></td>
                </tr>
              `).join('') : `<tr><td colspan="6" class="empty-cell">暂无黑名单记录</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'automation') {
      const a = state.common.automation;
      return `
        <div class="setting-list">
          <div class="setting-row">
            <span class="setting-name">每日定时自动擦亮在售宝贝 (${esc(a.autoPolishCron)})</span>
            <div style="display:flex; gap:10px; align-items:center;">
              <span class="mono">${esc(a.lastPolishedAt)}</span>
              <button class="btn btn-sm" data-action="common.automation.polishNow">立即擦亮</button>
              <button class="switch ${a.autoPolishEnabled ? 'on' : ''}" data-action="common.automation.toggle" data-key="autoPolishEnabled"></button>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-name">宝贝售罄后根据卡密余量自动补货上架</span>
            <button class="switch ${a.restockOnSoldOut ? 'on' : ''}" data-action="common.automation.toggle" data-key="restockOnSoldOut"></button>
          </div>
          <div class="setting-row">
            <span class="setting-name">未发卡订单申请仅退款自动同意</span>
            <button class="switch ${a.autoAgreeUnshippedRefund ? 'on' : ''}" data-action="common.automation.toggle" data-key="autoAgreeUnshippedRefund"></button>
          </div>
          <div class="setting-row">
            <span class="setting-name">命中黑名单买家自动拦截发卡</span>
            <button class="switch ${a.blockRiskBuyerDelivery ? 'on' : ''}" data-action="common.automation.toggle" data-key="blockRiskBuyerDelivery"></button>
          </div>
          <div class="setting-row">
            <span class="setting-name">买家确认收货/好评后自动回评并触发赠礼</span>
            <button class="switch ${a.autoRateOnComplete !== false ? 'on' : ''}" data-action="common.automation.toggle" data-key="autoRateOnComplete"></button>
          </div>
          <div class="setting-row">
            <span class="setting-name">虚拟商品默认免物流全国包邮发货</span>
            <button class="switch ${a.autoFreeShipping !== false ? 'on' : ''}" data-action="common.automation.toggle" data-key="autoFreeShipping"></button>
          </div>
        </div>
      `;
    }

    if (v === 'portability') {
      const a = state.common.automation;
      const selfTest = Engine.runSelfTest();
      return `
        <div class="setting-list">
          <div class="setting-row">
            <span class="setting-name">GitHub 同步仓库</span>
            <span class="mono">${esc(a.githubRepo)}</span>
          </div>
          <div class="setting-row">
            <span class="setting-name">版本与热更新状态</span>
            <div style="display:flex; gap:10px; align-items:center;">
              <span class="mono">当前 v${esc(a.currentVersion)} / 远端 v${esc(a.latestRemoteVersion)}</span>
              <button class="btn btn-sm btn-primary" id="btn-check-ota">检查同步更新</button>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-name">全量工作台数据 JSON / 卡密 CSV 备份</span>
            <div style="display:flex; gap:8px;">
              <button class="btn btn-sm" id="btn-export-json">导出 JSON</button>
              <button class="btn btn-sm" id="btn-export-csv">导出卡密 CSV</button>
              <button class="btn btn-sm btn-danger" id="btn-reset-state">重置初始数据</button>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-name">AX 核心状态机全功能自检</span>
            <span class="status-cell mono"><span class="dot ${selfTest.passed ? 'dot-ok' : 'dot-err'}"></span>${selfTest.passed ? `${Object.keys(selfTest.checks).length}/${Object.keys(selfTest.checks).length} 项全部通过` : '异常'}</span>
          </div>
        </div>
      `;
    }

    return '';
  }

  function renderConsignModalForm(rule = null) {
    const isEdit = Boolean(rule);
    const defaultProdId = rule ? rule.productId : (preselectedProductIdForConsign || (state.sales.products[0] && state.sales.products[0].id) || '');
    const selectedProd = state.sales.products.find(p => p.id === defaultProdId);
    const plat = rule ? (rule.platform || 'xianyu') : ((selectedProd && selectedProd.platform) || (consignSubTab === 'taobao' ? 'taobao' : 'xianyu'));
    const cMode = rule ? (rule.contentMode || rule.targetType || 'kind') : 'kind';
    const dMode = rule ? (rule.deliveryMode || 'virtual_and_im') : 'virtual_and_im';
    const qMode = rule ? (rule.quantityMode || 'match_buy') : 'match_buy';
    const paidEnabled = rule ? rule.paidEnabled !== false : true;
    const rcvEnabled = rule ? Boolean(rule.receiveGiftEnabled) : false;
    const rateEnabled = rule ? Boolean(rule.rateGiftEnabled) : false;
    const msgTemplates = state.kami.templates.filter(t => (t.type || 'message') === 'message');

    const kindAndGroupOptions = (selectedId) => [
      ...state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${selectedId === k.id ? 'selected' : ''}>[卡种] ${esc(k.name)} (余${Engine.computeKindStats(state, k.id).unsold})</option>`),
      ...state.kami.groups.map(g => `<option value="${esc(g.id)}" ${selectedId === g.id ? 'selected' : ''}>[组合] ${esc(g.name)}</option>`)
    ].join('');

    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-card modal-lg">
          <div class="modal-header">
            <span>${isEdit ? `编辑发货设置 · ${esc(rule.id)}` : '新建闲管家标准发货设置（付款后发货 / 收货后赠送 / 好评后赠送）'}</span>
            <button class="btn btn-sm" id="modal-close">关闭</button>
          </div>
          <div class="modal-body">
            <div class="field-grid-2">
              <div class="field-row">
                <span class="field-label">所属平台</span>
                <select id="m-cs-platform" class="select-inline">
                  <option value="xianyu" ${plat === 'xianyu' ? 'selected' : ''}>闲鱼发货设置</option>
                  <option value="taobao" ${plat === 'taobao' ? 'selected' : ''}>淘宝发货设置</option>
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">规则名称</span>
                <input id="m-cs-name" class="input-inline" placeholder="输入发货设置名称" value="${esc(rule ? rule.name : (selectedProd ? selectedProd.title.slice(0, 14) + '自动发' : '标准三阶段自动发货'))}" />
              </div>
            </div>

            <div class="field-row">
              <span class="field-label">关联在售商品</span>
              <select id="m-cs-productId" class="select-inline">
                ${state.sales.products.map(p => `<option value="${esc(p.id)}" ${defaultProdId === p.id ? 'selected' : ''}>[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)} (¥${p.price})</option>`).join('')}
              </select>
            </div>

            <div class="field-grid-2">
              <div class="field-row">
                <span class="field-label">发货方式</span>
                <select id="m-cs-deliveryMode" class="select-inline">
                  <option value="virtual_and_im" ${dMode === 'virtual_and_im' ? 'selected' : ''}>自动改变订单发货状态 + 聊天窗发卡</option>
                  <option value="im_only" ${dMode === 'im_only' ? 'selected' : ''}>仅聊天窗口发送卡密 (不改订单状态)</option>
                  <option value="status_only" ${dMode === 'status_only' ? 'selected' : ''}>仅修改订单状态为已发货</option>
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">发卡数量规则</span>
                <select id="m-cs-quantityMode" class="select-inline">
                  <option value="match_buy" ${qMode === 'match_buy' ? 'selected' : ''}>按买家购买数量倍增发卡</option>
                  <option value="fixed_one" ${qMode === 'fixed_one' ? 'selected' : ''}>无论买几件固定发 1 份</option>
                </select>
              </div>
            </div>

            <!-- 阶段一：付款后发货 -->
            <div class="stage-card stage-active">
              <div class="stage-card-header">
                <div class="stage-title">
                  <span class="stage-pill stage-pill-paid">阶段一</span>
                  <span>付款后发货（买家付款后秒级自动触发）</span>
                </div>
                <label class="status-cell">
                  <span>启用付款后发货</span>
                  <input type="checkbox" id="m-cs-paidEnabled" ${paidEnabled ? 'checked' : ''} />
                </label>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">内容方式</span>
                  <select id="m-cs-contentMode" class="select-inline">
                    <option value="kind" ${cMode === 'kind' ? 'selected' : ''}>卡密仓库卡种 (单卡种出库)</option>
                    <option value="group" ${cMode === 'group' ? 'selected' : ''}>组合卡种 (多卡种配比打包)</option>
                    <option value="text" ${cMode === 'text' ? 'selected' : ''}>固定文本 / 网盘链接 / 激活口令</option>
                    <option value="api" ${cMode === 'api' ? 'selected' : ''}>自定义 API 接口实时取卡</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">绑定卡种/组合</span>
                  <select id="m-cs-targetId" class="select-inline">
                    ${kindAndGroupOptions(rule ? rule.targetId : (selectedProd ? selectedProd.kindId : ''))}
                  </select>
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">内容模板</span>
                  <select id="m-cs-templateId" class="select-inline">
                    ${msgTemplates.map(t => `<option value="${esc(t.id)}" ${(rule ? rule.templateId : 'TP-01') === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">固定文本/API</span>
                  <input id="m-cs-fixedText" class="input-inline" placeholder="当内容方式选固定文本或API时填写" value="${esc(rule ? rule.fixedText || '' : '')}" />
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">发货附言</span>
                  <input id="m-cs-postscript" class="input-inline" placeholder="选填：追加在消息末尾的使用提示" value="${esc(rule ? rule.postscript || '' : '')}" />
                </div>
                <div class="field-row">
                  <span class="field-label">发货声明</span>
                  <input id="m-cs-statement" class="input-inline" placeholder="选填：如 虚拟商品发出后不支持退换" value="${esc(rule ? rule.statement || '' : '')}" />
                </div>
              </div>
            </div>

            <!-- 阶段二：收货后赠送 -->
            <div class="stage-card">
              <div class="stage-card-header">
                <div class="stage-title">
                  <span class="stage-pill stage-pill-receive">阶段二</span>
                  <span>收货后赠送（买家确认收货后自动发放福利卡密/赠品）</span>
                </div>
                <label class="status-cell">
                  <span>启用收货后赠送</span>
                  <input type="checkbox" id="m-cs-receiveGiftEnabled" ${rcvEnabled ? 'checked' : ''} />
                </label>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">赠送内容方式</span>
                  <select id="m-cs-receiveGiftType" class="select-inline">
                    <option value="kind" ${(rule && rule.receiveGiftType) === 'kind' ? 'selected' : ''}>卡密仓库赠品卡种</option>
                    <option value="group" ${(rule && rule.receiveGiftType) === 'group' ? 'selected' : ''}>组合卡种礼包</option>
                    <option value="text" ${(rule && rule.receiveGiftType) === 'text' ? 'selected' : ''}>固定文本 / 网盘福利口令</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">赠送卡种/组合</span>
                  <select id="m-cs-receiveGiftTargetId" class="select-inline">
                    ${kindAndGroupOptions(rule ? rule.receiveGiftTargetId : '')}
                  </select>
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">收货赠送模板</span>
                  <select id="m-cs-receiveGiftTemplateId" class="select-inline">
                    ${msgTemplates.map(t => `<option value="${esc(t.id)}" ${(rule && rule.receiveGiftTemplateId ? rule.receiveGiftTemplateId : 'TP-05') === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">固定赠礼/附言</span>
                  <input id="m-cs-receiveGiftPostscript" class="input-inline" placeholder="选填：收货赠送附言或固定福利链接" value="${esc(rule ? (rule.receiveGiftPostscript || rule.receiveGiftText || '') : '')}" />
                </div>
              </div>
            </div>

            <!-- 阶段三：好评后赠送 -->
            <div class="stage-card">
              <div class="stage-card-header">
                <div class="stage-title">
                  <span class="stage-pill stage-pill-rate">阶段三</span>
                  <span>好评后赠送（买家给出好评后自动触发返礼/福利卡密）</span>
                </div>
                <label class="status-cell">
                  <span>启用好评后赠送</span>
                  <input type="checkbox" id="m-cs-rateGiftEnabled" ${rateEnabled ? 'checked' : ''} />
                </label>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">好评内容方式</span>
                  <select id="m-cs-rateGiftType" class="select-inline">
                    <option value="kind" ${(rule && rule.rateGiftType) === 'kind' ? 'selected' : ''}>卡密仓库福利卡种</option>
                    <option value="group" ${(rule && rule.rateGiftType) === 'group' ? 'selected' : ''}>组合卡种礼包</option>
                    <option value="text" ${(rule && rule.rateGiftType) === 'text' ? 'selected' : ''}>固定文本 / 复购优惠口令</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">好评赠送卡种</span>
                  <select id="m-cs-rateGiftTargetId" class="select-inline">
                    ${kindAndGroupOptions(rule ? rule.rateGiftTargetId : '')}
                  </select>
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">好评赠送模板</span>
                  <select id="m-cs-rateGiftTemplateId" class="select-inline">
                    ${msgTemplates.map(t => `<option value="${esc(t.id)}" ${(rule && rule.rateGiftTemplateId ? rule.rateGiftTemplateId : 'TP-06') === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">好评赠送附言</span>
                  <input id="m-cs-rateGiftPostscript" class="input-inline" placeholder="选填：好评返礼附言或固定福利文本" value="${esc(rule ? (rule.rateGiftPostscript || rule.rateGiftText || '') : '')}" />
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn" id="modal-close-2">取消</button>
            <button class="btn btn-primary" id="${isEdit ? 'modal-submit-edit-consign' : 'modal-submit-consign'}">保存三阶段发货设置</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderModal() {
    if (!activeModal) return '';

    if (activeModal === 'cmd') {
      const commands = [
        { label: '扫码登录绑定：闲鱼店铺 (passport.goofish.com)', act: () => { activeModal = 'qrLogin'; qrModalState.shopId = ''; initQrSession('xianyu'); } },
        { label: '扫码登录绑定：淘宝店铺 (login.taobao.com)', act: () => { activeModal = 'qrLogin'; qrModalState.shopId = ''; initQrSession('taobao'); } },
        { label: '同步全部闲鱼与淘宝店铺商品/订单', act: () => { activeModal = null; syncShopWithRemote('ALL'); } },
        { label: '新建三阶段发货设置 (付款后发货 / 收货后赠送 / 好评后赠送)', act: () => { activeModal = 'newConsign'; render(); } },
        { label: '创建卡种 (固定卡密 / 循环卡密 / 图文 / API)', act: () => { activeModal = 'newKind'; render(); } },
        { label: '手动录单并触发自动发货', act: () => { activeModal = 'newOrder'; render(); } },
        { label: '批量导入卡密 (MD5自动去重)', act: () => { activeModal = 'importStock'; render(); } },
        { label: '跳转：销售管理 -> 闲鱼/淘宝订单', act: () => { execDispatch('nav.set', { section: 'sales', view: 'orders' }); activeModal = null; render(); } },
        { label: '跳转：卡密仓库 -> 发货设置', act: () => { execDispatch('nav.set', { section: 'kami', view: 'consign' }); activeModal = null; render(); } },
        { label: '切换深色 / 浅色主题', act: () => { execDispatch('theme.toggle'); activeModal = null; render(); } }
      ];
      window.__CMD_ACTIONS__ = commands;
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>快捷命令面板</span><span class="mono">ESC</span></div>
            <div class="cmd-list">
              ${commands.map((c, idx) => `<button class="cmd-item" data-cmd-idx="${idx}"><span>${esc(c.label)}</span><span class="mono">↵</span></button>`).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newConsign') {
      return renderConsignModalForm(null);
    }

    if (activeModal === 'editConsign') {
      const rule = state.kami.consignRules.find(r => r.id === editingConsignId);
      if (!rule) return '';
      return renderConsignModalForm(rule);
    }

    if (activeModal === 'newOrder') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>手动录单并触发自动发货</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">选购商品</span>
                <select id="m-productId" class="select-inline">
                  ${state.sales.products.map(p => `<option value="${esc(p.id)}">[${p.platform === 'taobao' ? '淘宝' : '闲鱼'}] ${esc(p.title)} (¥${p.price})</option>`).join('')}
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">平台订单号</span>
                <input id="m-orderNo" class="input-inline" placeholder="选填：如留空则自动生成流水单号" value="" />
              </div>
              <div class="field-row">
                <span class="field-label">买家昵称</span>
                <input id="m-buyerNick" class="input-inline" placeholder="输入买家闲鱼/淘宝昵称" value="" />
              </div>
              <div class="field-row">
                <span class="field-label">购买数量</span>
                <input id="m-quantity" type="number" class="input-inline" value="1" min="1" max="50" />
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-order">创建订单并执行发卡</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'importStock') {
      const defaultKId = stockKindFilter !== 'ALL' ? stockKindFilter : ((state.kami.kinds[0] && state.kami.kinds[0].id) || '');
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>批量加卡入库 (支持智能分隔与MD5去重)</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">目标卡种</span>
                <select id="m-kindId" class="select-inline">
                  ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${defaultKId === k.id ? 'selected' : ''}>${esc(k.name)} (余 ${Engine.computeKindStats(state, k.id).unsold})</option>`).join('')}
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">优先发卡</span>
                <label class="status-cell"><input type="checkbox" id="m-import-priority" /> <span>将本批导入卡密设为优先发放</span></label>
              </div>
              <textarea id="m-rawText" class="textarea-block" style="min-height:130px;" placeholder="每行一张卡密，支持空格、Tab、逗号、竖线或 ---- 分隔卡号与卡密：\nCARD001 PASS001\nCARD002----PASS002\n或直接粘贴单行网盘提取链接"></textarea>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-import">MD5校验去重并入库</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'copyStock') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>复制/迁移未售卡密到其它卡种</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">源卡种</span>
                <select id="m-copy-src-kind" class="select-inline">
                  ${state.kami.kinds.map(k => `<option value="${esc(k.id)}">${esc(k.name)} (未售 ${Engine.computeKindStats(state, k.id).unsold})</option>`).join('')}
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">目标卡种</span>
                <select id="m-copy-dst-kind" class="select-inline">
                  ${state.kami.kinds.map((k, idx) => `<option value="${esc(k.id)}" ${idx === 1 ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-copy-stock">立即复制入库</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'manageCategory') {
      const cats = state.kami.categories || [];
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>卡种分类管理 (/v1/kami/category)</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">新增分类名</span>
                <div style="display:flex;gap:8px;">
                  <input id="m-new-cat-name" class="input-inline" style="flex:1;" placeholder="输入新卡种分类名称" />
                  <button class="btn btn-primary" id="btn-add-category">+ 添加分类</button>
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:6px;">
                ${cats.map(c => `
                  <span class="badge-tag badge-accent" style="height:26px;padding:0 10px;gap:6px;">
                    <span>${esc(c)}</span>
                    ${c !== '默认分类' ? `<button class="btn btn-sm btn-danger" style="height:18px;padding:0 4px;border:none;" data-del-cat="${esc(c)}">×</button>` : ''}
                  </span>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newKind' || activeModal === 'editKind') {
      const isEdit = activeModal === 'editKind';
      const k = isEdit ? state.kami.kinds.find(x => x.id === editingKindId) : null;
      const cats = state.kami.categories || ['默认分类'];
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>${isEdit ? `编辑卡种 · ${esc(k ? k.id : '')}` : '创建卡种 (闲管家卡密仓库标准)'}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">卡种名称</span>
                <input id="m-name" class="input-inline" placeholder="输入卡种名称（如 黑胶VIP年卡）" value="${esc(k ? k.name : '')}" />
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">卡种类型</span>
                  <select id="m-type" class="select-inline">
                    <option value="fixed" ${(!k || k.type === 'fixed') ? 'selected' : ''}>固定卡密 (一单一卡)</option>
                    <option value="cycle" ${(k && k.type === 'cycle') ? 'selected' : ''}>循环卡密 (重复使用)</option>
                    <option value="text" ${(k && k.type === 'text') ? 'selected' : ''}>图文/固定口令</option>
                    <option value="api" ${(k && k.type === 'api') ? 'selected' : ''}>自定义 API 接口</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">所属分类</span>
                  <select id="m-category" class="select-inline">
                    ${cats.map(c => `<option value="${esc(c)}" ${(k && k.category === c) ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">发卡顺序</span>
                  <select id="m-dispatchOrder" class="select-inline">
                    <option value="fifo" ${(!k || k.dispatchOrder === 'fifo') ? 'selected' : ''}>先进先出 (按最早入库)</option>
                    <option value="lifo" ${(k && k.dispatchOrder === 'lifo') ? 'selected' : ''}>后进先出 (按最新入库)</option>
                    <option value="random" ${(k && k.dispatchOrder === 'random') ? 'selected' : ''}>随机顺序发卡</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">去重过滤</span>
                  <select id="m-dedup" class="select-inline">
                    <option value="true" ${(!k || k.dedup !== false) ? 'selected' : ''}>开启重复卡密过滤</option>
                    <option value="false" ${(k && k.dedup === false) ? 'selected' : ''}>允许导入重复卡密</option>
                  </select>
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">单张成本(元)</span>
                  <input id="m-cost" type="number" class="input-inline" placeholder="0.00" value="${k ? Number(k.cost || 0) : 0}" />
                </div>
                <div class="field-row">
                  <span class="field-label">库存预警阈值</span>
                  <input id="m-warnThreshold" type="number" class="input-inline" value="${k && k.warnThreshold != null ? k.warnThreshold : 5}" />
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">排序权重</span>
                  <input id="m-sort" type="number" class="input-inline" value="${k && k.sort != null ? k.sort : 10}" />
                </div>
                <div class="field-row">
                  <span class="field-label">备注说明</span>
                  <input id="m-remark" class="input-inline" placeholder="选填：供货商或卡种说明" value="${esc(k ? k.remark || '' : '')}" />
                </div>
              </div>
              <div class="field-row">
                <span class="field-label">固定内容/API</span>
                <input id="m-kind-fixedText" class="input-inline" placeholder="选填：当类型为图文口令或API接口时填写内容/URL" value="${esc(k ? (k.fixedText || k.apiUrl || '') : '')}" />
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="${isEdit ? 'modal-submit-edit-kind' : 'modal-submit-kind'}">保存卡种</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newShop') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>创建闲鱼 / 淘宝店铺</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">所属平台</span>
                <select id="m-platform" class="select-inline">
                  <option value="xianyu">闲鱼 (Goofish)</option>
                  <option value="taobao">淘宝 (Taobao)</option>
                </select>
              </div>
              <div class="field-row"><span class="field-label">店铺名称</span><input id="m-nick" class="input-inline" placeholder="输入真实店铺名称（或从Cookie提取）" value="" /></div>
              <div class="field-row"><span class="field-label">卖家账号</span><input id="m-memberId" class="input-inline" placeholder="输入卖家会员名 / 账号" value="" /></div>
              <div class="field-row"><span class="field-label">卖家UID</span><input id="m-sellerId" class="input-inline" placeholder="选填：卖家数字ID (unb)" value="" /></div>
              <div class="field-row"><span class="field-label">Cookie凭证</span><input id="m-cookies" class="input-inline" placeholder="选填：cookie2=...; _m_h5_tk=..." /></div>
            </div>
            <div class="modal-footer">
              <button class="btn" id="modal-switch-to-qr">切换扫码登录</button>
              <button class="btn btn-primary" id="modal-submit-shop" data-ax="submit-create-shop">创建并同步店铺</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'qrLogin') {
      const isTaobao = qrModalState.platform === 'taobao';
      let qrVisual = '<div style="width:216px;height:216px;display:flex;align-items:center;justify-content:center;color:#8a8f98;font-size:12px;text-align:center;padding:16px;">正在获取官方安全二维码...</div>';
      if (qrModalState.session && qrModalState.session.qrDataUrl) {
        qrVisual = `<img src="${qrModalState.session.qrDataUrl}" width="216" height="216" alt="扫码登录二维码" style="display:block;width:216px;height:216px;border-radius:2px;" />`;
      } else if (qrModalState.session && qrModalState.session.qrSvg) {
        qrVisual = qrModalState.session.qrSvg;
      }
      const lgToken = (qrModalState.session && qrModalState.session.lgToken) || '—';
      const dotClass = qrModalState.qrCodeStatus === 'CONFIRMED'
        ? 'dot-ok'
        : qrModalState.qrCodeStatus === 'EXPIRED'
          ? 'dot-err'
          : 'dot-warn';

      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card" style="width: 560px;">
            <div class="modal-header">
              <span>${isTaobao ? '淘宝店铺扫码登录与同步' : '闲鱼店铺扫码登录与同步'}</span>
              <button class="btn btn-sm" id="modal-close">关闭</button>
            </div>
            <div class="modal-body">
              <div class="seg-tabs">
                <button class="seg-tab ${!isTaobao ? 'active' : ''}" data-qr-plat="xianyu">闲鱼 APP 扫码</button>
                <button class="seg-tab ${isTaobao ? 'active' : ''}" data-qr-plat="taobao">手机淘宝 扫码</button>
              </div>
              <div class="seg-tabs">
                <button class="seg-tab ${qrModalState.mode === 'qr' ? 'active' : ''}" data-qr-mode="qr">官方二维码授权</button>
                <button class="seg-tab ${qrModalState.mode === 'cookie' ? 'active' : ''}" data-qr-mode="cookie">Cookie / API密钥接入</button>
              </div>
              ${qrModalState.mode === 'qr' ? `
                <div class="qr-panel">
                  <div class="qr-svg-wrap">${qrVisual}</div>
                  <div class="qr-meta">
                    <div class="status-cell">
                      <span class="dot ${dotClass}"></span>
                      <span>${esc(qrModalState.statusText)}</span>
                    </div>
                    <div class="mono" style="color:var(--text-secondary);">lgToken: ${esc(lgToken.slice(0, 18))}</div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                      <button class="btn btn-sm btn-primary" id="btn-native-auth-win">打开官方登录窗自动抓取</button>
                      <button class="btn btn-sm" id="btn-refresh-qr">刷新二维码</button>
                      <button class="btn btn-sm" id="btn-open-oauth">浏览器授权页</button>
                    </div>
                    <div class="field-row" style="grid-template-columns: 72px 1fr;">
                      <span class="field-label">店铺昵称</span>
                      <input id="qr-shop-nick" class="input-inline" placeholder="扫码后自动识别或手动备注" value="${esc(qrModalState.nick)}" />
                    </div>
                    <div class="field-row" style="grid-template-columns: 72px 1fr;">
                      <span class="field-label">卖家账号</span>
                      <input id="qr-shop-member" class="input-inline" placeholder="扫码后自动获取卖家ID" value="${esc(qrModalState.memberId)}" />
                    </div>
                  </div>
                </div>
              ` : `
                <div class="field-row">
                  <span class="field-label">店铺名称</span>
                  <input id="qr-shop-nick" class="input-inline" placeholder="输入店铺名称（粘贴Cookie后自动识别）" value="${esc(qrModalState.nick)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">卖家账号</span>
                  <input id="qr-shop-member" class="input-inline" placeholder="输入卖家会员名或UID" value="${esc(qrModalState.memberId)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">AppKey</span>
                  <input id="qr-shop-appkey" class="input-inline" placeholder="选填：卖家接口 AppKey" value="${esc(qrModalState.appKey)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">AppSecret</span>
                  <input id="qr-shop-appsecret" type="password" class="input-inline" placeholder="选填：卖家接口 AppSecret" value="${esc(qrModalState.appSecret)}" />
                </div>
                <textarea id="qr-shop-cookies" class="textarea-block" style="min-height:84px;" placeholder="粘贴 ${isTaobao ? 'taobao.com' : 'goofish.com'} 登录后的完整 Cookie（含 _m_h5_tk、cookie2、unb、tracknick）">${esc(qrModalState.cookies)}</textarea>
              `}
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-qr-auth" data-ax="confirm-qr-auth">
                ${qrModalState.mode === 'qr' ? '检测扫码状态并同步店铺' : '验证凭证并同步店铺数据'}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'editShop') {
      const shop = state.sales.shops.find(s => s.id === editingShopId);
      if (!shop) return '';
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>店铺凭证与参数配置 · ${esc(shop.nick)}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">所属平台</span>
                <select id="m-edit-shop-plat" class="select-inline">
                  <option value="xianyu" ${shop.platform !== 'taobao' ? 'selected' : ''}>闲鱼 (Goofish)</option>
                  <option value="taobao" ${shop.platform === 'taobao' ? 'selected' : ''}>淘宝 (Taobao)</option>
                </select>
              </div>
              <div class="field-row"><span class="field-label">店铺名称</span><input id="m-edit-shop-nick" class="input-inline" value="${esc(shop.nick)}" /></div>
              <div class="field-row"><span class="field-label">卖家账号</span><input id="m-edit-shop-member" class="input-inline" value="${esc(shop.memberId)}" /></div>
              <div class="field-row"><span class="field-label">卖家UID</span><input id="m-edit-shop-sellerId" class="input-inline" value="${esc(shop.sellerId || '')}" placeholder="卖家数字UID (unb)" /></div>
              <div class="field-row"><span class="field-label">AppKey</span><input id="m-edit-shop-appkey" class="input-inline" value="${esc(shop.appKey || '')}" /></div>
              <div class="field-row"><span class="field-label">AppSecret</span><input id="m-edit-shop-appsecret" type="password" class="input-inline" value="${esc(shop.appSecret || '')}" /></div>
              <textarea id="m-edit-shop-cookies" class="textarea-block" style="min-height:80px;" placeholder="店铺登录 Cookie">${esc(shop.cookies || '')}</textarea>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-edit-shop">保存并立即同步</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newProduct') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>发布/新建在售商品</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">商品标题</span><input id="m-title" class="input-inline" placeholder="输入在售商品标题" value="" /></div>
              <div class="field-row"><span class="field-label">平台宝贝ID</span><input id="m-xianyuItemId" class="input-inline" placeholder="选填：闲鱼或淘宝商品 itemId" value="" /></div>
              <div class="field-grid-2">
                <div class="field-row"><span class="field-label">销售价格</span><input id="m-price" type="number" class="input-inline" placeholder="0.00" value="" /></div>
                <div class="field-row"><span class="field-label">原价</span><input id="m-originalPrice" type="number" class="input-inline" placeholder="0.00" value="" /></div>
              </div>
              <div class="field-grid-2">
                <div class="field-row"><span class="field-label">初始库存</span><input id="m-stock" type="number" class="input-inline" value="100" /></div>
                <div class="field-row"><span class="field-label">主图链接</span><input id="m-picUrl" class="input-inline" placeholder="选填：商品主图 URL" value="" /></div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">所属店铺</span>
                  <select id="m-shopId" class="select-inline">${state.sales.shops.map(s => `<option value="${esc(s.id)}">${esc(s.nick)}</option>`).join('')}</select>
                </div>
                <div class="field-row">
                  <span class="field-label">绑定卡种</span>
                  <select id="m-kindId" class="select-inline">
                    <option value="">暂不绑定</option>
                    ${state.kami.kinds.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <textarea id="m-desc" class="textarea-block" style="min-height:76px;" placeholder="输入商品详情文案（如：24小时自动发货，拍下秒出卡密）"></textarea>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-product">保存商品</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'editProduct') {
      const prod = state.sales.products.find(p => p.id === editingProductId);
      if (!prod) return '';
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>编辑商品 · ${esc(prod.id)}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">商品标题</span><input id="m-edit-prod-title" class="input-inline" value="${esc(prod.title)}" /></div>
              <div class="field-row"><span class="field-label">平台宝贝ID</span><input id="m-edit-prod-itemId" class="input-inline" value="${esc(prod.xianyuItemId || '')}" /></div>
              <div class="field-grid-2">
                <div class="field-row"><span class="field-label">销售价格</span><input id="m-edit-prod-price" type="number" class="input-inline" value="${Number(prod.price || 0)}" /></div>
                <div class="field-row"><span class="field-label">原价</span><input id="m-edit-prod-oriPrice" type="number" class="input-inline" value="${Number(prod.originalPrice || 0)}" /></div>
              </div>
              <div class="field-grid-2">
                <div class="field-row"><span class="field-label">库存数量</span><input id="m-edit-prod-stock" type="number" class="input-inline" value="${Number(prod.stock || 0)}" /></div>
                <div class="field-row"><span class="field-label">主图URL</span><input id="m-edit-prod-picUrl" class="input-inline" value="${esc(prod.picUrl || '')}" /></div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">所属店铺</span>
                  <select id="m-edit-prod-shopId" class="select-inline">
                    ${state.sales.shops.map(s => `<option value="${esc(s.id)}" ${prod.shopId === s.id ? 'selected' : ''}>${esc(s.nick)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">绑定卡种</span>
                  <select id="m-edit-prod-kindId" class="select-inline">
                    <option value="">未绑定</option>
                    ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${prod.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <textarea id="m-edit-prod-desc" class="textarea-block" style="min-height:84px;" placeholder="商品详情描述">${esc(prod.desc || '')}</textarea>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-edit-prod">保存并同步至平台</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'takeStock') {
      const defK = stockKindFilter !== 'ALL' ? stockKindFilter : ((state.kami.kinds[0] && state.kami.kinds[0].id) || '');
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>手动提卡出库 (/v1/kami/storage/take)</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">选择卡种</span>
                <select id="m-take-kindId" class="select-inline">
                  ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${defK === k.id ? 'selected' : ''}>${esc(k.name)} (余 ${Engine.computeKindStats(state, k.id).unsold})</option>`).join('')}
                </select>
              </div>
              <div class="field-row"><span class="field-label">提卡张数</span><input id="m-take-count" type="number" class="input-inline" value="1" min="1" max="50" /></div>
              <div class="field-row"><span class="field-label">接收对象</span><input id="m-take-buyer" class="input-inline" placeholder="选填：买家昵称或渠道名" value="手动提取" /></div>
              <div class="field-row"><span class="field-label">用途备注</span><input id="m-take-remark" class="input-inline" placeholder="选填：如 线下补发 / 客服自提" value="客服手动提卡" /></div>
              ${lastTakenCardsText ? `<textarea class="textarea-block" readonly style="min-height:74px;">${esc(lastTakenCardsText)}</textarea>` : ''}
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-take-stock">立即提卡并复制</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'editOrder') {
      const ord = state.sales.orders.find(o => o.id === editingOrderId);
      if (!ord) return '';
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>订单改价、旗标与备注 · ${esc(ord.orderNo)}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">订单金额(元)</span><input id="m-edit-ord-amount" type="number" class="input-inline" value="${Number(ord.amount || 0)}" /></div>
              <div class="field-row">
                <span class="field-label">备注旗标</span>
                <select id="m-edit-ord-flag" class="select-inline">
                  <option value="" ${!ord.flagColor ? 'selected' : ''}>无旗标</option>
                  <option value="red" ${ord.flagColor === 'red' ? 'selected' : ''}>🚩 红旗 (紧急/重点)</option>
                  <option value="yellow" ${ord.flagColor === 'yellow' ? 'selected' : ''}>🏳️ 黄旗 (待跟进)</option>
                  <option value="green" ${ord.flagColor === 'green' ? 'selected' : ''}>🟢 绿旗 (正常完成)</option>
                  <option value="blue" ${ord.flagColor === 'blue' ? 'selected' : ''}>🔵 蓝旗 (已赠礼)</option>
                  <option value="purple" ${ord.flagColor === 'purple' ? 'selected' : ''}>🟣 紫旗 (VIP客户)</option>
                </select>
              </div>
              <div class="field-row"><span class="field-label">卖家备注</span><input id="m-edit-ord-remark" class="input-inline" value="${esc(ord.sellerRemark || '')}" placeholder="输入内部卖家订单备注" /></div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-danger" id="modal-cancel-order">关闭订单</button>
              <button class="btn" id="modal-complete-order">确认收货并触发赠礼</button>
              <button class="btn btn-primary" id="modal-submit-edit-order">保存修改</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'logisticsOrder') {
      const ord = state.sales.orders.find(o => o.id === editingOrderId);
      if (!ord) return '';
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>免物流虚拟发货 / 快递单号发货 · ${esc(ord.orderNo)}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">发货类型</span>
                <select id="m-ship-company" class="select-inline">
                  <option value="免物流虚拟发货">免物流虚拟发货 (无需快递单号)</option>
                  <option value="顺丰速运">顺丰速运</option>
                  <option value="中通快递">中通快递</option>
                  <option value="圆通速递">圆通速递</option>
                  <option value="韵达快递">韵达快递</option>
                  <option value="申通快递">申通快递</option>
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">运单号</span>
                <input id="m-ship-no" class="input-inline" placeholder="免物流可留空；实物请填快递单号" value="${esc(ord.expressNo || '')}" />
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-logistics">确认同步平台发货状态</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newRefund') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>登记售后申请单</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">关联订单号</span><input id="m-rf-orderNo" class="input-inline" placeholder="输入关联订单号" value="${esc((state.sales.orders[0] && state.sales.orders[0].orderNo) || '')}" /></div>
              <div class="field-row"><span class="field-label">买家昵称</span><input id="m-rf-buyerNick" class="input-inline" placeholder="输入买家昵称" value="" /></div>
              <div class="field-row"><span class="field-label">退款金额</span><input id="m-rf-amount" type="number" class="input-inline" value="9.90" /></div>
              <div class="field-row"><span class="field-label">退款原因</span><input id="m-rf-reason" class="input-inline" value="拍错/多拍/申请退卡" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-refund">保存售后单</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newGroup' || activeModal === 'editGroup') {
      const isEdit = activeModal === 'editGroup';
      const grp = isEdit ? state.kami.groups.find(g => g.id === editingGroupId) : null;
      const item0 = grp && grp.items && grp.items[0] ? grp.items[0] : { kindId: (state.kami.kinds[0] && state.kami.kinds[0].id) || '', count: 1 };
      const item1 = grp && grp.items && grp.items[1] ? grp.items[1] : { kindId: (state.kami.kinds[1] && state.kami.kinds[1].id) || '', count: 1 };
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>${isEdit ? '编辑组合卡种配比' : '新建组合卡种 (主卡+赠品打包)'}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">组合名称</span><input id="m-name" class="input-inline" placeholder="输入组合卡种名称" value="${esc(grp ? grp.name : '')}" /></div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">子卡种一</span>
                  <select id="m-grp-kind1" class="select-inline">
                    ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${item0.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">每次发放数量</span>
                  <input id="m-grp-count1" type="number" class="input-inline" value="${item0.count || 1}" min="1" />
                </div>
              </div>
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">子卡种二(选填)</span>
                  <select id="m-grp-kind2" class="select-inline">
                    <option value="">不附加第二卡种</option>
                    ${state.kami.kinds.map(k => `<option value="${esc(k.id)}" ${item1.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">每次发放数量</span>
                  <input id="m-grp-count2" type="number" class="input-inline" value="${item1.count || 1}" min="1" />
                </div>
              </div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="${isEdit ? 'modal-submit-edit-group' : 'modal-submit-group'}">保存组合卡种</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newTemplate' || activeModal === 'editTemplate') {
      const isEdit = activeModal === 'editTemplate';
      const tpl = isEdit ? state.kami.templates.find(t => t.id === editingTemplateId) : null;
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>${isEdit ? '编辑卡密/详情模板' : '新建卡密内容模板 / 店铺模板'}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-grid-2">
                <div class="field-row">
                  <span class="field-label">模板类型</span>
                  <select id="m-tpl-type" class="select-inline">
                    <option value="message" ${(!tpl || tpl.type === 'message') ? 'selected' : ''}>卡密内容模板</option>
                    <option value="description" ${(tpl && tpl.type === 'description') ? 'selected' : ''}>商品详情模板</option>
                    <option value="shipping" ${(tpl && tpl.type === 'shipping') ? 'selected' : ''}>运费发货模板</option>
                    <option value="autorate" ${(tpl && tpl.type === 'autorate') ? 'selected' : ''}>自动评价模板</option>
                  </select>
                </div>
                <div class="field-row">
                  <span class="field-label">适用阶段</span>
                  <select id="m-tpl-scene" class="select-inline">
                    <option value="paid" ${(!tpl || tpl.scene === 'paid') ? 'selected' : ''}>付款后发货</option>
                    <option value="receive_gift" ${(tpl && tpl.scene === 'receive_gift') ? 'selected' : ''}>收货后赠送</option>
                    <option value="rate_gift" ${(tpl && tpl.scene === 'rate_gift') ? 'selected' : ''}>好评后赠送</option>
                    <option value="product" ${(tpl && tpl.scene === 'product') ? 'selected' : ''}>商品详情/其它</option>
                  </select>
                </div>
              </div>
              <div class="field-row"><span class="field-label">模板名称</span><input id="m-name" class="input-inline" placeholder="输入模板名称" value="${esc(tpl ? tpl.name : '')}" /></div>
              <div class="var-chip-bar">
                <span class="field-label">点击插入变量:</span>
                <button type="button" class="var-chip" data-insert-var="{card_no}">{card_no} 卡号</button>
                <button type="button" class="var-chip" data-insert-var="{card_pwd}">{card_pwd} 卡密</button>
                <button type="button" class="var-chip" data-insert-var="{order_no}">{order_no} 订单号</button>
                <button type="button" class="var-chip" data-insert-var="{item_title}">{item_title} 商品标题</button>
                <button type="button" class="var-chip" data-insert-var="{buyer_nick}">{buyer_nick} 买家昵称</button>
                <button type="button" class="var-chip" data-insert-var="{price}">{price} 金额</button>
                <button type="button" class="var-chip" data-insert-var="{quantity}">{quantity} 数量</button>
                <button type="button" class="var-chip" data-insert-var="{send_time}">{send_time} 时间</button>
              </div>
              <textarea id="m-content" class="textarea-block" style="min-height:110px;">${esc(tpl ? tpl.content : '订单 {order_no}｜{item_title}｜卡号：{card_no}｜卡密：{card_pwd}')}</textarea>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="${isEdit ? 'modal-submit-edit-template' : 'modal-submit-template'}">保存模板</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newAutoReply') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建智能客服自动回复</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">触发场景</span>
                <select id="m-ar-scene" class="select-inline">
                  <option value="consult">买家咨询时</option>
                  <option value="unpaid">拍下未付款</option>
                  <option value="paid">买家付款后</option>
                  <option value="received">确认收货/好评引导</option>
                  <option value="aftersale">催单与售后</option>
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">匹配方式</span>
                <select id="m-ar-matchType" class="select-inline">
                  <option value="contains">包含关键词</option>
                  <option value="exact">精确匹配</option>
                  <option value="regex">正则表达式</option>
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">适用店铺</span>
                <select id="m-ar-shopId" class="select-inline">
                  <option value="ALL">全部店铺通用</option>
                  ${state.sales.shops.map(s => `<option value="${esc(s.id)}">${esc(s.nick)}</option>`).join('')}
                </select>
              </div>
              <div class="field-row"><span class="field-label">触发关键词</span><input id="m-keyword" class="input-inline" placeholder="多个关键词用 | 分隔" value="" /></div>
              <div class="field-row"><span class="field-label">回复内容</span><input id="m-reply" class="input-inline" placeholder="输入自动回复内容" value="" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-autoreply">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newBuyLimit') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建买家限购规则</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">绑定商品</span>
                <select id="m-productId" class="select-inline">${state.sales.products.map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select>
              </div>
              <div class="field-row"><span class="field-label">周期(天)</span><input id="m-periodDays" type="number" class="input-inline" value="7" /></div>
              <div class="field-row"><span class="field-label">限购件数</span><input id="m-maxQuantity" type="number" class="input-inline" value="2" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-buylimit">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newBlacklist') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>添加风控黑名单买家</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">买家昵称</span><input id="m-buyerNick" class="input-inline" placeholder="输入需拦截的买家昵称" value="" /></div>
              <div class="field-row"><span class="field-label">风控原因</span><input id="m-reason" class="input-inline" placeholder="输入拉黑原因" value="" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-blacklist">保存</button></div>
          </div>
        </div>
      `;
    }

    return '';
  }

  function renderSidebarShopCard() {
    const primaryShop = state.sales.shops[0];
    if (!primaryShop) {
      return `
        <div class="sidebar-shop-card">
          <div class="sidebar-shop-top">
            <span class="sidebar-shop-name">未接入平台店铺</span>
            <span class="dot dot-warn"></span>
          </div>
          <div class="sidebar-shop-sub">
            <span>支持闲鱼/淘宝扫码</span>
            <button class="btn btn-sm btn-primary" id="btn-sidebar-qr">扫码授权</button>
          </div>
        </div>
      `;
    }
    const prodCount = state.sales.products.filter(p => p.shopId === primaryShop.id && p.online).length || primaryShop.onSaleCount || 0;
    return `
      <div class="sidebar-shop-card">
        <div class="sidebar-shop-top">
          <div class="sidebar-shop-meta">
            ${primaryShop.avatar ? `<img class="shop-avatar" style="width:26px;height:26px;" src="${esc(primaryShop.avatar)}" alt="" />` : `<span class="shop-avatar" style="width:26px;height:26px;">${esc((primaryShop.nick || '店').slice(0, 1))}</span>`}
            <span class="sidebar-shop-name">${esc(primaryShop.nick)}</span>
            ${primaryShop.shopLevel ? `<span class="badge-tag badge-accent">${esc(primaryShop.shopLevel)}</span>` : ''}
          </div>
          <span class="dot ${primaryShop.online ? 'dot-ok' : 'dot-err'}"></span>
        </div>
        <div class="sidebar-shop-sub">
          <span class="mono">在售 ${prodCount} · 共 ${state.sales.shops.length} 店</span>
          <button class="btn btn-sm" id="btn-sidebar-sync">同步</button>
        </div>
      </div>
    `;
  }

  function render() {
    document.documentElement.setAttribute('data-theme', state.meta.theme || 'dark');
    const root = document.getElementById('app');
    if (!root) return;

    const { sectionLabel, viewLabel } = currentSectionAndViewLabel();
    const pScope = state.meta.platformScope || 'ALL';

    const sidebarHtml = NAV_TREE.map(group => `
      <div class="nav-group">
        <div class="nav-group-label">${esc(group.label)}</div>
        ${group.items.map(it => `
          <button
            class="nav-item ${state.meta.activeView === it.view ? 'active' : ''}"
            data-nav-section="${esc(group.section)}"
            data-nav-view="${esc(it.view)}"
            data-ax="nav-${esc(it.view)}"
          >
            <span class="nav-item-left">
              ${renderNavIcon(it.view)}
              <span>${esc(it.label)}</span>
            </span>
            <span class="nav-count">${esc(it.countFn(state))}</span>
          </button>
        `).join('')}
      </div>
    `).join('');

    root.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="brand-bar">
            <div class="brand-Identity">
              ${renderBrandLogoSvg(34)}
              <div class="brand-text-col">
                <span class="brand-title">闲宝自动管家</span>
                <span class="brand-subtitle">XIANBAO AUTO BUTLER</span>
              </div>
            </div>
            <button class="cmd-trigger mono" id="btn-cmd" title="快捷键 ⌘K">⌘K</button>
          </div>
          ${renderSidebarShopCard()}
          ${sidebarHtml}
          <div class="sidebar-footer">
            <span class="mono">v${esc(state.meta.version)}</span>
            <span class="status-cell" title="${esc(statusNotice)}"><span class="dot dot-ok"></span>${esc(statusNotice.slice(0, 14))}</span>
          </div>
        </aside>
        <main class="workspace">
          <header class="topbar">
            <div class="topbar-left">
              <div class="view-breadcrumb">
                <span class="view-sec-tag">${esc(sectionLabel)}</span>
                <span class="view-title">${esc(viewLabel)}</span>
              </div>
              <div class="platform-switcher">
                <button class="plat-switch-btn ${pScope === 'ALL' ? 'active' : ''}" data-global-plat="ALL">全部平台</button>
                <button class="plat-switch-btn ${pScope === 'xianyu' ? 'active-xy' : ''}" data-global-plat="xianyu">闲鱼专管</button>
                <button class="plat-switch-btn ${pScope === 'taobao' ? 'active-tb' : ''}" data-global-plat="taobao">淘宝专管</button>
              </div>
              <input id="global-search" class="input-inline" style="width:180px;" placeholder="搜索订单/商品/卡密..." value="${esc(searchQuery)}" />
            </div>
            <div class="topbar-right">
              ${renderTopbarActions()}
            </div>
          </header>
          <section class="content-area">
            ${renderViewContent()}
          </section>
        </main>
      </div>
      ${renderModal()}
    `;

    bindEvents();
  }

  function collectConsignFormPayload() {
    const getVal = id => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const getChk = id => {
      const el = document.getElementById(id);
      return el ? Boolean(el.checked) : false;
    };
    const rcvPost = getVal('m-cs-receiveGiftPostscript');
    const ratePost = getVal('m-cs-rateGiftPostscript');
    return {
      platform: getVal('m-cs-platform') || 'xianyu',
      name: getVal('m-cs-name'),
      productId: getVal('m-cs-productId'),
      deliveryMode: getVal('m-cs-deliveryMode') || 'virtual_and_im',
      quantityMode: getVal('m-cs-quantityMode') || 'match_buy',
      paidEnabled: getChk('m-cs-paidEnabled'),
      contentMode: getVal('m-cs-contentMode') || 'kind',
      targetType: getVal('m-cs-contentMode') || 'kind',
      targetId: getVal('m-cs-targetId'),
      templateId: getVal('m-cs-templateId') || 'TP-01',
      fixedText: getVal('m-cs-fixedText'),
      postscript: getVal('m-cs-postscript'),
      statement: getVal('m-cs-statement'),
      receiveGiftEnabled: getChk('m-cs-receiveGiftEnabled'),
      receiveGiftType: getVal('m-cs-receiveGiftType') || 'kind',
      receiveGiftTargetId: getVal('m-cs-receiveGiftTargetId'),
      receiveGiftTemplateId: getVal('m-cs-receiveGiftTemplateId') || 'TP-05',
      receiveGiftPostscript: rcvPost,
      receiveGiftText: rcvPost,
      rateGiftEnabled: getChk('m-cs-rateGiftEnabled'),
      rateGiftType: getVal('m-cs-rateGiftType') || 'kind',
      rateGiftTargetId: getVal('m-cs-rateGiftTargetId'),
      rateGiftTemplateId: getVal('m-cs-rateGiftTemplateId') || 'TP-06',
      rateGiftPostscript: ratePost,
      rateGiftText: ratePost
    };
  }

  function bindEvents() {
    document.querySelectorAll('[data-nav-view]').forEach(btn => {
      btn.onclick = () => {
        execDispatch('nav.set', {
          section: btn.getAttribute('data-nav-section'),
          view: btn.getAttribute('data-nav-view')
        });
      };
    });

    document.querySelectorAll('[data-quick-nav]').forEach(btn => {
      btn.onclick = () => {
        const [sec, vw] = btn.getAttribute('data-quick-nav').split(':');
        execDispatch('nav.set', { section: sec, view: vw });
      };
    });

    document.querySelectorAll('[data-global-plat]').forEach(btn => {
      btn.onclick = () => {
        execDispatch('nav.set', { platformScope: btn.getAttribute('data-global-plat') });
      };
    });

    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.onclick = () => {
        const action = btn.getAttribute('data-action');
        const id = btn.getAttribute('data-id');
        const key = btn.getAttribute('data-key');
        execDispatch(action, { id, key });
      };
    });

    document.querySelectorAll('[data-modal]').forEach(btn => {
      btn.onclick = () => {
        preselectedProductIdForConsign = '';
        activeModal = btn.getAttribute('data-modal');
        render();
      };
    });

    const btnOpenQrTop = document.getElementById('btn-open-qr-top');
    if (btnOpenQrTop) {
      btnOpenQrTop.onclick = () => {
        activeModal = 'qrLogin';
        qrModalState.shopId = '';
        initQrSession('xianyu');
      };
    }

    const btnSidebarQr = document.getElementById('btn-sidebar-qr');
    if (btnSidebarQr) {
      btnSidebarQr.onclick = () => {
        activeModal = 'qrLogin';
        qrModalState.shopId = '';
        initQrSession('xianyu');
      };
    }

    const btnSidebarSync = document.getElementById('btn-sidebar-sync');
    if (btnSidebarSync) {
      btnSidebarSync.onclick = () => syncShopWithRemote('ALL');
    }

    document.querySelectorAll('[data-qr-shop]').forEach(btn => {
      btn.onclick = () => {
        const shopId = btn.getAttribute('data-qr-shop');
        const shop = state.sales.shops.find(s => s.id === shopId);
        activeModal = 'qrLogin';
        initQrSession(shop ? shop.platform : 'xianyu', shop);
      };
    });

    document.querySelectorAll('[data-sync-shop]').forEach(btn => {
      btn.onclick = () => {
        syncShopWithRemote(btn.getAttribute('data-sync-shop'));
      };
    });

    document.querySelectorAll('[data-edit-shop]').forEach(btn => {
      btn.onclick = () => {
        editingShopId = btn.getAttribute('data-edit-shop');
        activeModal = 'editShop';
        render();
      };
    });

    const btnSyncAllShops = document.getElementById('btn-sync-all-shops');
    if (btnSyncAllShops) btnSyncAllShops.onclick = () => syncShopWithRemote('ALL');
    const btnSyncProds = document.getElementById('btn-sync-products');
    if (btnSyncProds) btnSyncProds.onclick = () => syncShopWithRemote('ALL');
    const btnSyncOrders = document.getElementById('btn-sync-orders');
    if (btnSyncOrders) btnSyncOrders.onclick = () => syncShopWithRemote('ALL');
    const btnSyncRefunds = document.getElementById('btn-sync-refunds');
    if (btnSyncRefunds) btnSyncRefunds.onclick = () => syncShopWithRemote('ALL');

    document.querySelectorAll('[data-bind-kind-prod]').forEach(sel => {
      sel.onchange = e => {
        const prodId = sel.getAttribute('data-bind-kind-prod');
        const kindId = e.target.value;
        execDispatch('product.bindKind', { id: prodId, kindId });
        statusNotice = '已更新商品绑定卡种与自动发货设置';
        render();
      };
    });

    document.querySelectorAll('[data-config-prod-consign]').forEach(btn => {
      btn.onclick = () => {
        const prodId = btn.getAttribute('data-config-prod-consign');
        const existingRule = state.kami.consignRules.find(r => r.productId === prodId);
        if (existingRule) {
          editingConsignId = existingRule.id;
          activeModal = 'editConsign';
        } else {
          preselectedProductIdForConsign = prodId;
          activeModal = 'newConsign';
        }
        render();
      };
    });

    document.querySelectorAll('[data-polish-prod]').forEach(btn => {
      btn.onclick = async () => {
        const prodId = btn.getAttribute('data-polish-prod');
        const prod = state.sales.products.find(p => p.id === prodId);
        const shop = prod ? state.sales.shops.find(s => s.id === prod.shopId) : null;
        if (Platform && shop && prod) {
          try { await Platform.polishRemoteItem(shop, prod); } catch (_) {}
        }
        execDispatch('product.polishOne', { id: prodId });
        statusNotice = `已擦亮商品 [${prod ? prod.title.slice(0, 14) : prodId}]`;
        render();
      };
    });

    document.querySelectorAll('[data-edit-prod]').forEach(btn => {
      btn.onclick = () => {
        editingProductId = btn.getAttribute('data-edit-prod');
        activeModal = 'editProduct';
        render();
      };
    });

    // Order actions
    document.querySelectorAll('[data-deliver-order]').forEach(btn => {
      btn.onclick = async () => {
        const ordId = btn.getAttribute('data-deliver-order');
        const dOut = execDispatch('order.deliverManual', { id: ordId });
        if (dOut && dOut.ok && dOut.order) {
          const shop = state.sales.shops.find(s => s.id === dOut.order.shopId);
          if (Platform && shop) {
            try { await Platform.deliverRemoteOrder(shop, dOut.order, dOut.order.deliveredMessage); } catch (_) {}
          }
          statusNotice = `订单 [${dOut.order.orderNo}] 付款后发货已完成`;
        } else if (dOut && dOut.reason) {
          statusNotice = dOut.reason;
        }
        render();
      };
    });

    document.querySelectorAll('[data-receive-order]').forEach(btn => {
      btn.onclick = async () => {
        const ordId = btn.getAttribute('data-receive-order');
        const out = execDispatch('order.confirmReceive', { id: ordId });
        if (out && out.ok) {
          if (out.receiveGift && out.receiveGift.ok) {
            statusNotice = `订单 [${out.order.orderNo}] 已确认收货，并自动发放收货赠礼：${out.receiveGift.cardSummary}`;
          } else {
            statusNotice = `订单 [${out.order.orderNo}] 已确认收货`;
          }
          render();
        }
      };
    });

    document.querySelectorAll('[data-rate-order]').forEach(btn => {
      btn.onclick = async () => {
        const ordId = btn.getAttribute('data-rate-order');
        const out = execDispatch('order.confirmRate', { id: ordId, rateText: '买家五星好评' });
        if (out && out.ok) {
          if (out.rateGift && out.rateGift.ok) {
            statusNotice = `订单 [${out.order.orderNo}] 已完成好评，并自动发放好评返礼：${out.rateGift.cardSummary}`;
          } else {
            statusNotice = `订单 [${out.order.orderNo}] 已完成好评与自动回评`;
          }
          render();
        }
      };
    });

    document.querySelectorAll('[data-swap-order]').forEach(btn => {
      btn.onclick = () => {
        const ordId = btn.getAttribute('data-swap-order');
        const out = execDispatch('order.swapCard', { id: ordId });
        if (out && out.ok) {
          statusNotice = `订单 [${out.order.orderNo}] 已换卡重发：${out.order.deliveredCard}`;
        } else {
          statusNotice = (out && out.reason) || '换卡失败，请检查对应卡种库存';
        }
        render();
      };
    });

    document.querySelectorAll('[data-logistics-order]').forEach(btn => {
      btn.onclick = () => {
        editingOrderId = btn.getAttribute('data-logistics-order');
        activeModal = 'logisticsOrder';
        render();
      };
    });

    document.querySelectorAll('[data-resend-order]').forEach(btn => {
      btn.onclick = async () => {
        const ordId = btn.getAttribute('data-resend-order');
        const rOut = execDispatch('order.resendMessage', { id: ordId });
        if (rOut && rOut.ok && rOut.order) {
          const shop = state.sales.shops.find(s => s.id === rOut.order.shopId);
          if (Platform && shop) {
            try { await Platform.deliverRemoteOrder(shop, rOut.order, rOut.order.deliveredMessage); } catch (_) {}
          }
          statusNotice = `已向买家 [${rOut.order.buyerNick}] 补发卡密消息`;
          render();
        }
      };
    });

    document.querySelectorAll('[data-copy-order]').forEach(btn => {
      btn.onclick = () => {
        const ordId = btn.getAttribute('data-copy-order');
        const ord = state.sales.orders.find(o => o.id === ordId);
        if (ord && ord.deliveredMessage) {
          if (navigator.clipboard) navigator.clipboard.writeText(ord.deliveredMessage).catch(() => {});
          statusNotice = `已复制订单 [${ord.orderNo}] 发货内容`;
          render();
        }
      };
    });

    document.querySelectorAll('[data-blacklist-order]').forEach(btn => {
      btn.onclick = () => {
        const ordId = btn.getAttribute('data-blacklist-order');
        const out = execDispatch('order.blacklistBuyer', { id: ordId });
        if (out && out.ok) {
          statusNotice = `已将买家 [${out.buyerNick}] 加入风控黑名单`;
          render();
        }
      };
    });

    document.querySelectorAll('[data-agree-refund]').forEach(btn => {
      btn.onclick = async () => {
        const rfId = btn.getAttribute('data-agree-refund');
        const rfOut = execDispatch('refund.agreeAndReturnCard', { id: rfId });
        if (rfOut && rfOut.ok && rfOut.refund) {
          const shop = state.sales.shops.find(s => s.id === rfOut.refund.shopId) || state.sales.shops[0];
          if (Platform && shop) {
            try { await Platform.agreeRemoteRefund(shop, rfOut.refund); } catch (_) {}
          }
          statusNotice = `已同意退款并自动退回 ${rfOut.returnedCards || 0} 张卡密至未售库`;
          render();
        }
      };
    });

    const cmdBtn = document.getElementById('btn-cmd');
    if (cmdBtn) {
      cmdBtn.onclick = () => {
        activeModal = 'cmd';
        render();
      };
    }

    const closeBtn = document.getElementById('modal-close');
    if (closeBtn) {
      closeBtn.onclick = () => {
        stopQrPolling();
        activeModal = null;
        render();
      };
    }
    const closeBtn2 = document.getElementById('modal-close-2');
    if (closeBtn2) {
      closeBtn2.onclick = () => {
        activeModal = null;
        render();
      };
    }

    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      backdrop.onclick = e => {
        if (e.target === backdrop) {
          stopQrPolling();
          activeModal = null;
          render();
        }
      };
    }

    document.querySelectorAll('[data-cmd-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-cmd-idx'));
        if (window.__CMD_ACTIONS__ && window.__CMD_ACTIONS__[idx]) {
          window.__CMD_ACTIONS__[idx].act();
        }
      };
    });

    const searchInput = document.getElementById('global-search');
    if (searchInput) {
      searchInput.oninput = e => {
        searchQuery = e.target.value;
        render();
        const nextInput = document.getElementById('global-search');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(searchQuery.length, searchQuery.length);
        }
      };
    }

    const arInput = document.getElementById('ar-test-input');
    const arSceneSel = document.getElementById('ar-test-scene');
    const arBtn = document.getElementById('ar-test-btn');
    if (arSceneSel) {
      arSceneSel.onchange = e => {
        autoReplyTestScene = e.target.value;
      };
    }
    if (arInput && arBtn) {
      arBtn.onclick = () => {
        autoReplyTestInput = arInput.value;
        autoReplyTestResult = Engine.dispatch(state, 'common.autoreply.match', {
          message: autoReplyTestInput,
          scene: autoReplyTestScene
        });
        saveState();
        render();
      };
    }

    // Modal submits
    const subOrd = document.getElementById('modal-submit-order');
    if (subOrd) {
      subOrd.onclick = async () => {
        const productId = document.getElementById('m-productId').value;
        const orderNoEl = document.getElementById('m-orderNo');
        const orderNo = orderNoEl ? orderNoEl.value.trim() : '';
        const buyerNick = document.getElementById('m-buyerNick').value;
        const quantity = Number(document.getElementById('m-quantity').value || 1);
        activeModal = null;
        const res = execDispatch('order.create', { productId, orderNo, buyerNick, quantity });
        if (res && res.ok && res.order && res.autoDelivery && res.autoDelivery.ok) {
          const shop = state.sales.shops.find(s => s.id === res.order.shopId);
          if (Platform && shop) {
            try { await Platform.deliverRemoteOrder(shop, res.order, res.order.deliveredMessage); } catch (_) {}
          }
          statusNotice = `已创建订单 [${res.order.orderNo}] 并完成付款后秒发`;
          render();
        }
      };
    }

    const subImp = document.getElementById('modal-submit-import');
    if (subImp) {
      subImp.onclick = () => {
        const kindId = document.getElementById('m-kindId').value;
        const rawText = document.getElementById('m-rawText').value;
        const prioEl = document.getElementById('m-import-priority');
        const priority = prioEl && prioEl.checked ? 1 : 0;
        activeModal = null;
        const out = execDispatch('kami.stock.import', { kindId, rawText, priority });
        statusNotice = `成功入库 ${out.importedCount || 0} 张卡密（过滤重复 ${out.duplicateCount || 0} 张）`;
        render();
      };
    }

    const subCopyStock = document.getElementById('modal-submit-copy-stock');
    if (subCopyStock) {
      subCopyStock.onclick = () => {
        const sourceKindId = document.getElementById('m-copy-src-kind').value;
        const targetKindId = document.getElementById('m-copy-dst-kind').value;
        activeModal = null;
        const out = execDispatch('kami.stock.copyToKind', { sourceKindId, targetKindId });
        if (out && out.ok) {
          statusNotice = `成功复制 ${out.importedCount || 0} 张卡密到目标卡种`;
        } else {
          statusNotice = (out && out.error) || '复制失败';
        }
        render();
      };
    }

    const btnAddCat = document.getElementById('btn-add-category');
    if (btnAddCat) {
      btnAddCat.onclick = () => {
        const nameEl = document.getElementById('m-new-cat-name');
        const name = nameEl ? nameEl.value.trim() : '';
        if (name) {
          execDispatch('kami.category.create', { name });
        }
      };
    }
    document.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.onclick = () => {
        execDispatch('kami.category.delete', { name: btn.getAttribute('data-del-cat') });
      };
    });

    const subShop = document.getElementById('modal-submit-shop');
    if (subShop) {
      subShop.onclick = async () => {
        const platform = document.getElementById('m-platform').value;
        const nick = document.getElementById('m-nick').value;
        const memberId = document.getElementById('m-memberId').value;
        const sellerIdEl = document.getElementById('m-sellerId');
        const sellerId = sellerIdEl ? sellerIdEl.value.trim() : '';
        const cookies = document.getElementById('m-cookies').value;
        activeModal = null;
        let remote = { cookies, remoteProfile: {}, remoteItems: [], remoteOrders: [], remoteRefunds: [] };
        if (Platform && (cookies || nick || memberId || sellerId)) {
          try { remote = await Platform.fetchShopRemoteData({ platform, nick, memberId, sellerId, cookies }); } catch (_) {}
        }
        const out = execDispatch('shop.create', {
          platform,
          nick: (remote.remoteProfile && remote.remoteProfile.nick) || nick,
          memberId: (remote.remoteProfile && remote.remoteProfile.memberId) || memberId,
          sellerId: (remote.remoteProfile && remote.remoteProfile.sellerId) || sellerId,
          cookies: remote.cookies || cookies,
          mtopToken: (remote.remoteProfile && remote.remoteProfile.mtopToken) || '',
          remoteProfile: remote.remoteProfile,
          remoteItems: remote.remoteItems,
          remoteOrders: remote.remoteOrders,
          remoteRefunds: remote.remoteRefunds
        });
        if (out && out.ok && out.sync) {
          await pushAutoDeliveredOrders(out.shop, out.sync.autoDeliveredList);
        }
      };
    }

    const subEditShop = document.getElementById('modal-submit-edit-shop');
    if (subEditShop) {
      subEditShop.onclick = async () => {
        const platform = document.getElementById('m-edit-shop-plat').value;
        const nick = document.getElementById('m-edit-shop-nick').value;
        const memberId = document.getElementById('m-edit-shop-member').value;
        const sellerId = document.getElementById('m-edit-shop-sellerId').value;
        const appKey = document.getElementById('m-edit-shop-appkey').value;
        const appSecret = document.getElementById('m-edit-shop-appsecret').value;
        const cookies = document.getElementById('m-edit-shop-cookies').value;
        const id = editingShopId;
        activeModal = null;
        execDispatch('shop.update', { id, platform, nick, memberId, sellerId, appKey, appSecret, cookies });
        await syncShopWithRemote(id);
      };
    }

    const subEditProd = document.getElementById('modal-submit-edit-prod');
    if (subEditProd) {
      subEditProd.onclick = () => {
        const title = document.getElementById('m-edit-prod-title').value;
        const xianyuItemId = document.getElementById('m-edit-prod-itemId').value;
        const price = Number(document.getElementById('m-edit-prod-price').value || 0);
        const originalPrice = Number(document.getElementById('m-edit-prod-oriPrice').value || 0);
        const stock = Number(document.getElementById('m-edit-prod-stock').value || 0);
        const picUrl = document.getElementById('m-edit-prod-picUrl').value;
        const shopId = document.getElementById('m-edit-prod-shopId').value;
        const kindId = document.getElementById('m-edit-prod-kindId').value;
        const desc = document.getElementById('m-edit-prod-desc').value;
        const id = editingProductId;
        activeModal = null;
        execDispatch('product.update', { id, title, xianyuItemId, price, originalPrice, stock, picUrl, shopId, kindId, desc });
      };
    }

    const switchToQrBtn = document.getElementById('modal-switch-to-qr');
    if (switchToQrBtn) {
      switchToQrBtn.onclick = () => {
        const platEl = document.getElementById('m-platform');
        const plat = platEl ? platEl.value : 'xianyu';
        activeModal = 'qrLogin';
        initQrSession(plat);
      };
    }

    document.querySelectorAll('[data-qr-plat]').forEach(btn => {
      btn.onclick = () => {
        initQrSession(btn.getAttribute('data-qr-plat'));
      };
    });

    document.querySelectorAll('[data-qr-mode]').forEach(btn => {
      btn.onclick = () => {
        qrModalState.mode = btn.getAttribute('data-qr-mode');
        render();
      };
    });

    const qrCookieInput = document.getElementById('qr-shop-cookies');
    if (qrCookieInput && Platform) {
      qrCookieInput.oninput = e => {
        qrModalState.cookies = e.target.value;
        const prof = Platform.extractProfileFromCookies(qrModalState.cookies, qrModalState.platform);
        const nickEl = document.getElementById('qr-shop-nick');
        const memberEl = document.getElementById('qr-shop-member');
        if (prof.nick && nickEl && !nickEl.value.trim()) {
          qrModalState.nick = prof.nick;
          nickEl.value = prof.nick;
        }
        if (prof.userId && memberEl && !memberEl.value.trim()) {
          qrModalState.memberId = prof.userId;
          memberEl.value = prof.userId;
        }
      };
    }

    const btnRefreshQr = document.getElementById('btn-refresh-qr');
    if (btnRefreshQr) {
      btnRefreshQr.onclick = () => {
        initQrSession(qrModalState.platform);
      };
    }

    const btnNativeAuthWin = document.getElementById('btn-native-auth-win');
    if (btnNativeAuthWin && Platform) {
      btnNativeAuthWin.onclick = async () => {
        qrModalState.statusText = '正在打开官方安全登录窗口...';
        render();
        const res = await Platform.openNativeAuthWindow(qrModalState.platform);
        if (res && res.ok && res.cookies) {
          qrModalState.qrCodeStatus = 'CONFIRMED';
          qrModalState.cookies = res.cookies;
          if (res.profile && res.profile.nick) qrModalState.nick = res.profile.nick;
          if (res.profile && res.profile.userId) qrModalState.memberId = res.profile.userId;
          await completeQrAuthorizationAndSync();
        } else if (res && res.unsupported && res.url) {
          window.open(res.url, '_blank');
          qrModalState.mode = 'cookie';
          render();
        } else if (res && res.error) {
          qrModalState.statusText = res.error;
          render();
        }
      };
    }

    const btnOpenOauth = document.getElementById('btn-open-oauth');
    if (btnOpenOauth) {
      btnOpenOauth.onclick = () => {
        const url = (qrModalState.session && qrModalState.session.oauthUrl) ||
          (qrModalState.platform === 'taobao'
            ? 'https://oauth.taobao.com/authorize?force_auth=true&response_type=code&client_id=28189801'
            : 'https://open.api.goofish.com/authorize?sp=xianyu&force_auth=true&response_type=code&client_id=28189801');
        window.open(url, '_blank');
      };
    }

    const btnSubmitQrAuth = document.getElementById('modal-submit-qr-auth');
    if (btnSubmitQrAuth) {
      btnSubmitQrAuth.onclick = async () => {
        await completeQrAuthorizationAndSync();
      };
    }

    const subProd = document.getElementById('modal-submit-product');
    if (subProd) {
      subProd.onclick = () => {
        const title = document.getElementById('m-title').value;
        const xianyuItemIdEl = document.getElementById('m-xianyuItemId');
        const xianyuItemId = xianyuItemIdEl ? xianyuItemIdEl.value.trim() : '';
        const price = Number(document.getElementById('m-price').value || 0);
        const oriEl = document.getElementById('m-originalPrice');
        const originalPrice = Number((oriEl && oriEl.value) || 0);
        const stockEl = document.getElementById('m-stock');
        const stock = Number((stockEl && stockEl.value) || 100);
        const picUrlEl = document.getElementById('m-picUrl');
        const picUrl = picUrlEl ? picUrlEl.value.trim() : '';
        const descEl = document.getElementById('m-desc');
        const desc = descEl ? descEl.value.trim() : '';
        const shopId = document.getElementById('m-shopId').value;
        const kindId = document.getElementById('m-kindId').value;
        activeModal = null;
        execDispatch('product.create', { title, xianyuItemId, price, originalPrice, stock, picUrl, desc, shopId, kindId });
      };
    }

    const subKind = document.getElementById('modal-submit-kind');
    if (subKind) {
      subKind.onclick = () => {
        const name = document.getElementById('m-name').value;
        const type = document.getElementById('m-type').value;
        const category = document.getElementById('m-category').value;
        const dispatchOrder = (document.getElementById('m-dispatchOrder') || {}).value || 'fifo';
        const dedup = ((document.getElementById('m-dedup') || {}).value || 'true') === 'true';
        const cost = Number(document.getElementById('m-cost').value || 0);
        const warnThreshold = Number((document.getElementById('m-warnThreshold') || {}).value || 5);
        const sort = Number((document.getElementById('m-sort') || {}).value || 10);
        const remark = (document.getElementById('m-remark') || {}).value || '';
        const fixedText = (document.getElementById('m-kind-fixedText') || {}).value || '';
        activeModal = null;
        execDispatch('kami.kind.create', { name, type, category, dispatchOrder, dedup, cost, warnThreshold, sort, remark, fixedText, apiUrl: fixedText });
      };
    }

    const subEditKind = document.getElementById('modal-submit-edit-kind');
    if (subEditKind) {
      subEditKind.onclick = () => {
        const name = document.getElementById('m-name').value;
        const type = document.getElementById('m-type').value;
        const category = document.getElementById('m-category').value;
        const dispatchOrder = (document.getElementById('m-dispatchOrder') || {}).value || 'fifo';
        const dedup = ((document.getElementById('m-dedup') || {}).value || 'true') === 'true';
        const cost = Number(document.getElementById('m-cost').value || 0);
        const warnThreshold = Number((document.getElementById('m-warnThreshold') || {}).value || 5);
        const sort = Number((document.getElementById('m-sort') || {}).value || 10);
        const remark = (document.getElementById('m-remark') || {}).value || '';
        const fixedText = (document.getElementById('m-kind-fixedText') || {}).value || '';
        const id = editingKindId;
        activeModal = null;
        execDispatch('kami.kind.update', { id, name, type, category, dispatchOrder, dedup, cost, warnThreshold, sort, remark, fixedText, apiUrl: fixedText });
      };
    }

    document.querySelectorAll('[data-edit-kind]').forEach(btn => {
      btn.onclick = () => {
        editingKindId = btn.getAttribute('data-edit-kind');
        activeModal = 'editKind';
        render();
      };
    });

    document.querySelectorAll('[data-add-card-for-kind]').forEach(btn => {
      btn.onclick = () => {
        stockKindFilter = btn.getAttribute('data-add-card-for-kind');
        activeModal = 'importStock';
        render();
      };
    });

    document.querySelectorAll('[data-manage-kind-stock]').forEach(btn => {
      btn.onclick = () => {
        stockKindFilter = btn.getAttribute('data-manage-kind-stock');
        execDispatch('nav.set', { section: 'kami', view: 'stock' });
      };
    });

    document.querySelectorAll('[data-take-kind-stock]').forEach(btn => {
      btn.onclick = () => {
        stockKindFilter = btn.getAttribute('data-take-kind-stock');
        activeModal = 'takeStock';
        render();
      };
    });

    const subConsign = document.getElementById('modal-submit-consign');
    if (subConsign) {
      subConsign.onclick = () => {
        const payload = collectConsignFormPayload();
        activeModal = null;
        execDispatch('kami.consign.saveForProduct', payload);
        statusNotice = `已保存 [${payload.name}] 三阶段发货设置`;
        render();
      };
    }

    const subEditConsign = document.getElementById('modal-submit-edit-consign');
    if (subEditConsign) {
      subEditConsign.onclick = () => {
        const payload = collectConsignFormPayload();
        payload.id = editingConsignId;
        activeModal = null;
        execDispatch('kami.consign.update', payload);
        statusNotice = `已更新 [${payload.name}] 三阶段发货设置`;
        render();
      };
    }

    document.querySelectorAll('[data-consign-stage-toggle]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-consign-stage-toggle');
        const stage = btn.getAttribute('data-stage');
        execDispatch('kami.consign.toggle', { id, stage });
      };
    });

    document.querySelectorAll('[data-copy-consign]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-copy-consign');
        execDispatch('kami.consign.copy', { id });
        statusNotice = '已复制发货设置规则';
        render();
      };
    });

    document.querySelectorAll('[data-sync-postscript]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-sync-postscript');
        const rule = state.kami.consignRules.find(r => r.id === id);
        if (rule) {
          const out = execDispatch('kami.consign.syncPostscript', { postscript: rule.postscript, platform: rule.platform || 'ALL' });
          statusNotice = `已将附言同步至 ${out.updatedCount || 0} 条发货规则`;
          render();
        }
      };
    });

    const btnOpenStmtTab = document.getElementById('btn-open-statement-tab');
    if (btnOpenStmtTab) {
      btnOpenStmtTab.onclick = () => {
        consignSubTab = 'statement';
        render();
      };
    }

    const btnSaveXyStmt = document.getElementById('btn-save-xy-statement');
    if (btnSaveXyStmt) {
      btnSaveXyStmt.onclick = () => {
        const enabled = document.getElementById('stmt-xy-enabled').checked;
        const position = document.getElementById('stmt-xy-pos').value;
        const content = document.getElementById('stmt-xy-content').value;
        execDispatch('kami.statement.save', { platform: 'xianyu', enabled, position, content });
        statusNotice = '已保存闲鱼全局发货声明';
        render();
      };
    }

    const btnSaveTbStmt = document.getElementById('btn-save-tb-statement');
    if (btnSaveTbStmt) {
      btnSaveTbStmt.onclick = () => {
        const enabled = document.getElementById('stmt-tb-enabled').checked;
        const position = document.getElementById('stmt-tb-pos').value;
        const content = document.getElementById('stmt-tb-content').value;
        execDispatch('kami.statement.save', { platform: 'taobao', enabled, position, content });
        statusNotice = '已保存淘宝全局发货声明';
        render();
      };
    }

    const collectGroupItems = () => {
      const k1 = (document.getElementById('m-grp-kind1') || {}).value;
      const c1 = Number((document.getElementById('m-grp-count1') || {}).value || 1);
      const k2 = (document.getElementById('m-grp-kind2') || {}).value;
      const c2 = Number((document.getElementById('m-grp-count2') || {}).value || 1);
      const items = [];
      if (k1) items.push({ kindId: k1, count: c1 });
      if (k2) items.push({ kindId: k2, count: c2 });
      return items;
    };

    const subGroup = document.getElementById('modal-submit-group');
    if (subGroup) {
      subGroup.onclick = () => {
        const name = document.getElementById('m-name').value;
        const items = collectGroupItems();
        activeModal = null;
        execDispatch('kami.group.create', { name, items });
      };
    }

    const subEditGroup = document.getElementById('modal-submit-edit-group');
    if (subEditGroup) {
      subEditGroup.onclick = () => {
        const name = document.getElementById('m-name').value;
        const items = collectGroupItems();
        const id = editingGroupId;
        activeModal = null;
        execDispatch('kami.group.update', { id, name, items });
      };
    }

    document.querySelectorAll('[data-edit-group]').forEach(btn => {
      btn.onclick = () => {
        editingGroupId = btn.getAttribute('data-edit-group');
        activeModal = 'editGroup';
        render();
      };
    });

    document.querySelectorAll('[data-insert-var]').forEach(btn => {
      btn.onclick = () => {
        const vToken = btn.getAttribute('data-insert-var');
        const area = document.getElementById('m-content');
        if (area) {
          area.value = `${area.value}${vToken}`;
          area.focus();
        }
      };
    });

    const subTpl = document.getElementById('modal-submit-template');
    if (subTpl) {
      subTpl.onclick = () => {
        const typeEl = document.getElementById('m-tpl-type');
        const sceneEl = document.getElementById('m-tpl-scene');
        const type = typeEl ? typeEl.value : 'message';
        const scene = sceneEl ? sceneEl.value : 'paid';
        const name = document.getElementById('m-name').value;
        const content = document.getElementById('m-content').value;
        activeModal = null;
        execDispatch('kami.template.create', { type, scene, name, content });
      };
    }

    const subEditTpl = document.getElementById('modal-submit-edit-template');
    if (subEditTpl) {
      subEditTpl.onclick = () => {
        const type = (document.getElementById('m-tpl-type') || {}).value || 'message';
        const scene = (document.getElementById('m-tpl-scene') || {}).value || 'paid';
        const name = document.getElementById('m-name').value;
        const content = document.getElementById('m-content').value;
        const id = editingTemplateId;
        activeModal = null;
        execDispatch('kami.template.update', { id, type, scene, name, content });
      };
    }

    document.querySelectorAll('[data-edit-template]').forEach(btn => {
      btn.onclick = () => {
        editingTemplateId = btn.getAttribute('data-edit-template');
        activeModal = 'editTemplate';
        render();
      };
    });

    const subAr = document.getElementById('modal-submit-autoreply');
    if (subAr) {
      subAr.onclick = () => {
        const sceneEl = document.getElementById('m-ar-scene');
        const matchTypeEl = document.getElementById('m-ar-matchType');
        const shopIdEl = document.getElementById('m-ar-shopId');
        const scene = sceneEl ? sceneEl.value : 'consult';
        const matchType = matchTypeEl ? matchTypeEl.value : 'contains';
        const shopId = shopIdEl ? shopIdEl.value : 'ALL';
        const keyword = document.getElementById('m-keyword').value;
        const reply = document.getElementById('m-reply').value;
        activeModal = null;
        execDispatch('common.autoreply.create', { scene, matchType, shopId, keyword, reply });
      };
    }

    const subBl = document.getElementById('modal-submit-buylimit');
    if (subBl) {
      subBl.onclick = () => {
        const productId = document.getElementById('m-productId').value;
        const periodDays = Number(document.getElementById('m-periodDays').value || 7);
        const maxQuantity = Number(document.getElementById('m-maxQuantity').value || 2);
        activeModal = null;
        execDispatch('common.buylimit.create', { productId, periodDays, maxQuantity });
      };
    }

    const subBk = document.getElementById('modal-submit-blacklist');
    if (subBk) {
      subBk.onclick = () => {
        const buyerNick = document.getElementById('m-buyerNick').value;
        const reason = document.getElementById('m-reason').value;
        activeModal = null;
        execDispatch('common.blacklist.create', { buyerNick, reason });
      };
    }

    const btnExportJson = document.getElementById('btn-export-json');
    if (btnExportJson) {
      btnExportJson.onclick = () => {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `xianbao-backup-${Date.now()}.json`;
        a.click();
      };
    }

    const exportStockCsvFn = () => {
      const rows = ['id,kindId,cardNo,cardPwd,status,orderNo,md5'];
      for (const s of state.kami.stock) {
        rows.push(`${s.id},${s.kindId},"${s.cardNo}","${s.cardPwd}",${s.status},${s.orderNo},${s.md5}`);
      }
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xianbao-stock-${Date.now()}.csv`;
      a.click();
    };

    const btnExportCsv = document.getElementById('btn-export-csv');
    if (btnExportCsv) btnExportCsv.onclick = exportStockCsvFn;
    const btnExportStockInline = document.getElementById('btn-export-stock-inline');
    if (btnExportStockInline) btnExportStockInline.onclick = exportStockCsvFn;

    const btnClearSold = document.getElementById('btn-clear-sold-stock');
    if (btnClearSold) {
      btnClearSold.onclick = () => {
        const out = execDispatch('kami.stock.clearSold', { kindId: stockKindFilter });
        statusNotice = `已清理 ${out.count || 0} 张已售卡密至回收站`;
        render();
      };
    }

    const btnReset = document.getElementById('btn-reset-state');
    if (btnReset) {
      btnReset.onclick = () => {
        state = Engine.createInitialState();
        saveState();
        render();
      };
    }

    const btnCheckOta = document.getElementById('btn-check-ota');
    if (btnCheckOta) {
      btnCheckOta.onclick = async () => {
        await window.__XIANBAO_AGENT__.checkGitHubUpdate();
      };
    }

    // Filter tabs & pills
    document.querySelectorAll('[data-shop-plat]').forEach(btn => {
      btn.onclick = () => { shopPlatFilter = btn.getAttribute('data-shop-plat'); render(); };
    });
    document.querySelectorAll('[data-prod-plat]').forEach(btn => {
      btn.onclick = () => { prodPlatFilter = btn.getAttribute('data-prod-plat'); render(); };
    });
    document.querySelectorAll('[data-prod-filter]').forEach(btn => {
      btn.onclick = () => { prodStatusFilter = btn.getAttribute('data-prod-filter'); render(); };
    });

    const prodShopFilterSel = document.getElementById('prod-shop-filter');
    if (prodShopFilterSel) {
      prodShopFilterSel.onchange = e => { prodShopFilter = e.target.value; render(); };
    }

    document.querySelectorAll('[data-batch-prod]').forEach(btn => {
      btn.onclick = () => {
        const batchType = btn.getAttribute('data-batch-prod');
        if (batchType === 'applyTemplate') {
          const descTpl = state.kami.templates.find(t => t.type === 'description') || state.kami.templates[0];
          if (descTpl) {
            const out = execDispatch('product.batchAction', { batchType: 'applyTemplate', templateId: descTpl.id });
            statusNotice = `已将详情模板套用至 ${out.affected || 0} 件商品`;
            render();
          }
          return;
        }
        const out = execDispatch('product.batchAction', { batchType });
        statusNotice = `已批量处理 ${out.affected || 0} 件商品`;
        render();
      };
    });

    document.querySelectorAll('[data-order-plat]').forEach(btn => {
      btn.onclick = () => { orderPlatFilter = btn.getAttribute('data-order-plat'); render(); };
    });
    document.querySelectorAll('[data-order-filter]').forEach(btn => {
      btn.onclick = () => { orderStatusFilter = btn.getAttribute('data-order-filter'); render(); };
    });

    document.querySelectorAll('[data-refund-plat]').forEach(btn => {
      btn.onclick = () => { refundPlatFilter = btn.getAttribute('data-refund-plat'); render(); };
    });
    document.querySelectorAll('[data-refund-filter]').forEach(btn => {
      btn.onclick = () => { refundStatusFilter = btn.getAttribute('data-refund-filter'); render(); };
    });

    document.querySelectorAll('[data-kind-cat]').forEach(btn => {
      btn.onclick = () => { kindCategoryFilter = btn.getAttribute('data-kind-cat'); render(); };
    });

    document.querySelectorAll('[data-stock-filter]').forEach(btn => {
      btn.onclick = () => { stockStatusFilter = btn.getAttribute('data-stock-filter'); render(); };
    });

    const stockKindSel = document.getElementById('stock-kind-filter');
    if (stockKindSel) {
      stockKindSel.onchange = e => { stockKindFilter = e.target.value; render(); };
    }

    document.querySelectorAll('[data-consign-tab]').forEach(btn => {
      btn.onclick = () => { consignSubTab = btn.getAttribute('data-consign-tab'); render(); };
    });

    document.querySelectorAll('[data-rec-filter]').forEach(btn => {
      btn.onclick = () => { recordStageFilter = btn.getAttribute('data-rec-filter'); render(); };
    });

    document.querySelectorAll('[data-copy-record]').forEach(btn => {
      btn.onclick = () => {
        const rec = state.kami.records.find(r => r.id === btn.getAttribute('data-copy-record'));
        if (rec && rec.cardSummary) {
          if (navigator.clipboard) navigator.clipboard.writeText(rec.cardSummary).catch(() => {});
          statusNotice = `已复制流水 [${rec.id}] 卡密内容`;
          render();
        }
      };
    });

    document.querySelectorAll('[data-tpl-filter]').forEach(btn => {
      btn.onclick = () => { templateTypeFilter = btn.getAttribute('data-tpl-filter'); render(); };
    });

    document.querySelectorAll('[data-apply-desc-tpl]').forEach(btn => {
      btn.onclick = () => {
        const templateId = btn.getAttribute('data-apply-desc-tpl');
        const out = execDispatch('product.batchAction', { batchType: 'applyTemplate', templateId });
        statusNotice = `已套用商品详情模板至 ${out.affected || 0} 件商品`;
        render();
      };
    });

    document.querySelectorAll('[data-ar-filter]').forEach(btn => {
      btn.onclick = () => { autoReplySceneFilter = btn.getAttribute('data-ar-filter'); render(); };
    });

    const importPresetsHandler = () => {
      const out = execDispatch('common.autoreply.importPresets');
      statusNotice = `已导入 ${out.addedCount || 0} 条闲管家高频自动回复话术`;
      render();
    };
    const btnImportArTop = document.getElementById('btn-import-ar-presets');
    if (btnImportArTop) btnImportArTop.onclick = importPresetsHandler;
    const btnImportArInline = document.getElementById('btn-import-ar-presets-inline');
    if (btnImportArInline) btnImportArInline.onclick = importPresetsHandler;

    document.querySelectorAll('[data-edit-consign]').forEach(btn => {
      btn.onclick = () => {
        editingConsignId = btn.getAttribute('data-edit-consign');
        activeModal = 'editConsign';
        render();
      };
    });

    const subTakeStock = document.getElementById('modal-submit-take-stock');
    if (subTakeStock) {
      subTakeStock.onclick = () => {
        const kindId = document.getElementById('m-take-kindId').value;
        const count = Number(document.getElementById('m-take-count').value || 1);
        const buyerNick = document.getElementById('m-take-buyer').value;
        const remark = document.getElementById('m-take-remark').value;
        const out = execDispatch('kami.stock.take', { kindId, count, buyerNick, remark });
        if (out && out.ok) {
          lastTakenCardsText = out.text;
          if (navigator.clipboard) {
            navigator.clipboard.writeText(out.text).catch(() => {});
          }
          statusNotice = `已手动提取 ${out.cards.length} 张卡密并复制到剪贴板`;
          activeModal = null;
          render();
        } else if (out && out.reason) {
          statusNotice = out.reason;
          render();
        }
      };
    }

    document.querySelectorAll('[data-edit-order]').forEach(btn => {
      btn.onclick = () => {
        editingOrderId = btn.getAttribute('data-edit-order');
        activeModal = 'editOrder';
        render();
      };
    });

    const subEditOrder = document.getElementById('modal-submit-edit-order');
    if (subEditOrder) {
      subEditOrder.onclick = () => {
        const amount = Number(document.getElementById('m-edit-ord-amount').value || 0);
        const flagColor = (document.getElementById('m-edit-ord-flag') || {}).value || '';
        const sellerRemark = document.getElementById('m-edit-ord-remark').value;
        const id = editingOrderId;
        activeModal = null;
        execDispatch('order.updateRemark', { id, amount, flagColor, sellerRemark });
      };
    }

    const btnCompleteOrd = document.getElementById('modal-complete-order');
    if (btnCompleteOrd) {
      btnCompleteOrd.onclick = () => {
        const id = editingOrderId;
        activeModal = null;
        execDispatch('order.confirmReceive', { id });
      };
    }

    const btnCancelOrd = document.getElementById('modal-cancel-order');
    if (btnCancelOrd) {
      btnCancelOrd.onclick = () => {
        const id = editingOrderId;
        activeModal = null;
        execDispatch('order.cancel', { id, reason: '卖家手动关闭订单' });
      };
    }

    const subLogistics = document.getElementById('modal-submit-logistics');
    if (subLogistics) {
      subLogistics.onclick = () => {
        const expressCompany = document.getElementById('m-ship-company').value;
        const expressNo = document.getElementById('m-ship-no').value;
        const id = editingOrderId;
        activeModal = null;
        execDispatch('order.virtualShip', { id, expressCompany, expressNo });
        statusNotice = `已同步订单物流/免物流发货状态 (${expressCompany})`;
        render();
      };
    }

    const subNewRefund = document.getElementById('modal-submit-refund');
    if (subNewRefund) {
      subNewRefund.onclick = () => {
        const orderNo = document.getElementById('m-rf-orderNo').value;
        const buyerNick = document.getElementById('m-rf-buyerNick').value;
        const amount = Number(document.getElementById('m-rf-amount').value || 0);
        const reason = document.getElementById('m-rf-reason').value;
        activeModal = null;
        execDispatch('refund.create', { orderNo, buyerNick, amount, reason });
      };
    }

    const exportOrdersCsvFn = () => {
      const rows = ['orderNo,platform,buyerNick,amount,status,deliveredCard,receiveGiftCard,rateGiftCard,createdAt'];
      for (const o of state.sales.orders) {
        rows.push(`${o.orderNo},${o.platform || 'xianyu'},"${o.buyerNick}",${o.amount},${o.status},"${o.deliveredCard || ''}","${o.receiveGiftCard || ''}","${o.rateGiftCard || ''}",${o.createdAt}`);
      }
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xianbao-orders-${Date.now()}.csv`;
      a.click();
    };
    const btnExportOrdersCsv = document.getElementById('btn-export-orders-csv');
    if (btnExportOrdersCsv) btnExportOrdersCsv.onclick = exportOrdersCsvFn;
    const btnExportOrdersCsvInline = document.getElementById('btn-export-orders-csv-inline');
    if (btnExportOrdersCsvInline) btnExportOrdersCsvInline.onclick = exportOrdersCsvFn;

    const btnExportRecordsCsv = document.getElementById('btn-export-records-csv');
    if (btnExportRecordsCsv) {
      btnExportRecordsCsv.onclick = () => {
        const rows = ['id,orderNo,buyerNick,productTitle,kindName,trigger,cardSummary,createdAt'];
        for (const r of state.kami.records) {
          rows.push(`${r.id},${r.orderNo},"${r.buyerNick}","${r.productTitle}","${r.kindName}","${r.trigger}","${r.cardSummary}",${r.createdAt}`);
        }
        const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `xianbao-records-${Date.now()}.csv`;
        a.click();
      };
    }
  }

  window.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      activeModal = activeModal === 'cmd' ? null : 'cmd';
      render();
    } else if (e.key === 'Escape' && activeModal) {
      activeModal = null;
      render();
    }
  });

  // Expose AX (Agent Experience) programmatic interface
  window.__XIANBAO_AGENT__ = {
    version: Engine.APP_VERSION,
    getState: () => JSON.parse(JSON.stringify(state)),
    getMetrics: () => Engine.getOverviewMetrics(state),
    dispatch: (action, payload) => execDispatch(action, payload),
    navigate: (section, view) => execDispatch('nav.set', { section, view }),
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
