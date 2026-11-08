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
          if (parsed.common.automation) {
            parsed.common.automation.currentVersion = Engine.APP_VERSION;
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
  let statusNotice = '就绪';
  let autoReplyTestInput = '';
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
        { view: 'overview', label: '概览', countFn: s => `${Engine.getOverviewMetrics(s).deliveredOrders}` },
        { view: 'shops', label: '店铺', countFn: s => `${s.sales.shops.filter(x => x.online).length}/${s.sales.shops.length}` },
        { view: 'products', label: '商品', countFn: s => `${s.sales.products.length}` },
        { view: 'orders', label: '订单', countFn: s => `${s.sales.orders.length}` },
        { view: 'refunds', label: '售后', countFn: s => `${s.sales.refunds.filter(x => x.status === 'pending').length}` }
      ]
    },
    {
      section: 'kami',
      label: '卡密仓库',
      items: [
        { view: 'kinds', label: '卡种', countFn: s => `${s.kami.kinds.length}` },
        { view: 'stock', label: '库存', countFn: s => `${s.kami.stock.filter(x => x.status === 'unsold').length}` },
        { view: 'consign', label: '自动发货', countFn: s => `${s.kami.consignRules.filter(x => x.enabled).length}` },
        { view: 'groups', label: '组合卡种', countFn: s => `${s.kami.groups.length}` },
        { view: 'templates', label: '消息模板', countFn: s => `${s.kami.templates.length}` },
        { view: 'records', label: '发卡记录', countFn: s => `${s.kami.records.length}` },
        { view: 'recycle', label: '回收站', countFn: s => `${s.kami.recycle.length}` }
      ]
    },
    {
      section: 'common',
      label: '常用功能',
      items: [
        { view: 'autoreply', label: '自动回复', countFn: s => `${s.common.autoReplies.filter(x => x.enabled).length}` },
        { view: 'buylimit', label: '限购规则', countFn: s => `${s.common.buyLimits.filter(x => x.enabled).length}` },
        { view: 'blacklist', label: '黑名单', countFn: s => `${s.common.blacklist.length}` },
        { view: 'automation', label: '自动任务', countFn: () => '4' },
        { view: 'portability', label: '数据同步', countFn: s => `v${s.meta.version}` }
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

  function currentViewLabel() {
    for (const grp of NAV_TREE) {
      for (const item of grp.items) {
        if (item.view === state.meta.activeView) return item.label;
      }
    }
    return '概览';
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
      btns.push(`<button class="btn btn-primary" data-modal="newOrder" data-ax="create-order">+ 手动录单发卡</button>`);
    }
    if (v === 'shops') {
      btns.push(`<button class="btn" id="btn-sync-all-shops" data-ax="sync-all-shops">同步全部店铺</button>`);
      btns.push(`<button class="btn" data-modal="newShop" data-ax="open-create-shop">+ 创建店铺</button>`);
      btns.push(`<button class="btn btn-primary" id="btn-open-qr-top" data-ax="open-qr-login">+ 扫码登录绑定</button>`);
    }
    if (v === 'products') {
      btns.push(`<button class="btn" id="btn-sync-products" data-ax="sync-products">同步平台商品</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newProduct">+ 新建商品</button>`);
    }
    if (v === 'orders') {
      btns.push(`<button class="btn" id="btn-sync-orders" data-ax="sync-orders">同步平台订单</button>`);
      btns.push(`<button class="btn btn-primary" data-modal="newOrder" data-ax="create-order">+ 手动录单发卡</button>`);
    }
    if (v === 'refunds') {
      btns.push(`<button class="btn" id="btn-sync-refunds" data-ax="sync-refunds">同步平台售后</button>`);
    }
    if (v === 'kinds') {
      btns.push(`<button class="btn btn-primary" data-modal="newKind">+ 新建卡种</button>`);
    }
    if (v === 'stock') {
      btns.push(`<button class="btn btn-primary" data-modal="importStock" data-ax="import-stock">+ 批量导卡</button>`);
    }
    if (v === 'consign') {
      btns.push(`<button class="btn btn-primary" data-modal="newConsign">+ 新建发货规则</button>`);
    }
    if (v === 'groups') {
      btns.push(`<button class="btn btn-primary" data-modal="newGroup">+ 新建组合卡种</button>`);
    }
    if (v === 'templates') {
      btns.push(`<button class="btn btn-primary" data-modal="newTemplate">+ 新建模板</button>`);
    }
    if (v === 'autoreply') {
      btns.push(`<button class="btn btn-primary" data-modal="newAutoReply">+ 新建自动回复</button>`);
    }
    if (v === 'buylimit') {
      btns.push(`<button class="btn btn-primary" data-modal="newBuyLimit">+ 新建限购</button>`);
    }
    if (v === 'blacklist') {
      btns.push(`<button class="btn btn-primary" data-modal="newBlacklist">+ 添加黑名单</button>`);
    }

    const themeLabel = state.meta.theme === 'dark' ? '浅色' : '深色';
    btns.push(`<button class="btn" data-action="theme.toggle" data-ax="theme-toggle">${themeLabel}</button>`);
    return btns.join('');
  }

  function renderViewContent() {
    const v = state.meta.activeView;

    if (v === 'overview') {
      const m = Engine.getOverviewMetrics(state);
      const shopRows = state.sales.shops.length ? state.sales.shops.map(s => `
        <tr>
          <td><span class="plat-tag ${s.platform === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
          <td>${esc(s.nick)}</td>
          <td class="mono">${esc(s.memberId)}</td>
          <td><span class="status-cell"><span class="dot ${s.online ? 'dot-ok' : 'dot-err'}"></span>${s.online ? '在线' : '离线'}</span></td>
          <td class="mono">${s.todayOrders}</td>
          <td class="mono">¥${Number(s.todayRevenue).toFixed(2)}</td>
        </tr>
      `).join('') : `<tr><td colspan="6" class="empty-cell">暂无已绑定店铺，请点击右上角「扫码绑定店铺」接入闲鱼或淘宝账号</td></tr>`;

      const recentRecords = state.kami.records.length ? state.kami.records.slice(0, 6).map(r => `
        <tr>
          <td class="mono">${esc(r.orderNo)}</td>
          <td>${esc(r.buyerNick)}</td>
          <td class="mono">${esc(r.cardSummary)}</td>
          <td class="mono">${r.latencyMs}ms</td>
        </tr>
      `).join('') : `<tr><td colspan="4" class="empty-cell">暂无出库流水</td></tr>`;

      return `
        <div class="kpi-grid">
          <div class="kpi-cell"><span class="kpi-label">今日成交额</span><span class="kpi-value">¥${m.totalRevenue.toFixed(2)}</span></div>
          <div class="kpi-cell"><span class="kpi-label">已发卡订单</span><span class="kpi-value">${m.deliveredOrders}</span></div>
          <div class="kpi-cell"><span class="kpi-label">可用卡密库存</span><span class="kpi-value">${m.unsoldCards}</span></div>
          <div class="kpi-cell"><span class="kpi-label">平均发卡耗时</span><span class="kpi-value">${m.avgLatency}ms</span></div>
          <div class="kpi-cell"><span class="kpi-label">待处理售后</span><span class="kpi-value">${m.pendingRefunds}</span></div>
        </div>
        <div class="split-grid">
          <div class="panel">
            <div class="panel-header"><span>实时出库流水</span><span class="mono">${state.kami.records.length}</span></div>
            <table class="data-table">
              <thead><tr><th>订单号</th><th>买家</th><th>卡密</th><th>耗时</th></tr></thead>
              <tbody>${recentRecords}</tbody>
            </table>
          </div>
          <div class="panel">
            <div class="panel-header"><span>店铺产出</span><span class="mono">${state.sales.shops.length}</span></div>
            <table class="data-table">
              <thead><tr><th>平台</th><th>店铺</th><th>卖家账号</th><th>状态</th><th>今日单量</th><th>今日成交</th></tr></thead>
              <tbody>${shopRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (v === 'shops') {
      const list = filterList(state.sales.shops, ['nick', 'memberId', 'id', 'platform']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>平台</th>
                <th>店铺名称</th>
                <th>卖家账号</th>
                <th>MTOP授权态</th>
                <th>最近同步</th>
                <th>自动发货</th>
                <th>自动擦亮</th>
                <th>今日单量</th>
                <th>今日营收</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(s => `
                <tr>
                  <td class="mono">${esc(s.id)}</td>
                  <td><span class="plat-tag ${s.platform === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${s.platform === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                  <td>${esc(s.nick)}</td>
                  <td class="mono">${esc(s.memberId)}</td>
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
                    <button class="btn btn-sm btn-primary" data-qr-shop="${esc(s.id)}">扫码登录</button>
                    <button class="btn btn-sm" data-sync-shop="${esc(s.id)}">同步</button>
                    <button class="btn btn-sm" data-edit-shop="${esc(s.id)}">配置</button>
                    <button class="btn btn-sm" data-action="shop.toggleOnline" data-id="${esc(s.id)}">${s.online ? '下线' : '上线'}</button>
                    <button class="btn btn-sm btn-danger" data-action="shop.delete" data-id="${esc(s.id)}">解绑</button>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="11" class="empty-cell">暂无店铺，请点击「+ 扫码登录绑定」或「+ 创建店铺」接入真实店铺</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'products') {
      const list = filterList(state.sales.products, ['title', 'xianyuItemId', 'id', 'platform']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台</th>
                <th>平台宝贝ID</th>
                <th>商品标题</th>
                <th>店铺</th>
                <th>价格</th>
                <th>库存</th>
                <th>绑定卡种</th>
                <th>自动擦亮</th>
                <th>售罄补货</th>
                <th>在售</th>
                <th>累计销量</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(p => {
                const shop = state.sales.shops.find(s => s.id === p.shopId);
                const plat = p.platform || (shop && shop.platform) || 'xianyu';
                const kindOptions = `<option value="">未绑定卡种</option>` + state.kami.kinds.map(k =>
                  `<option value="${esc(k.id)}" ${p.kindId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`
                ).join('');
                return `
                  <tr>
                    <td><span class="plat-tag ${plat === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${plat === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                    <td class="mono">${esc(p.xianyuItemId || '—')}</td>
                    <td>${esc(p.title)}</td>
                    <td>${esc(shop ? shop.nick : (p.shopId || '—'))}</td>
                    <td class="mono">¥${Number(p.price).toFixed(2)}</td>
                    <td class="mono">${p.stock}</td>
                    <td><select class="select-inline" style="height:24px; width:142px;" data-bind-kind-prod="${esc(p.id)}">${kindOptions}</select></td>
                    <td><button class="switch ${p.autoPolish ? 'on' : ''}" data-action="product.togglePolish" data-id="${esc(p.id)}"></button></td>
                    <td><button class="switch ${p.autoRestock ? 'on' : ''}" data-action="product.toggleRestock" data-id="${esc(p.id)}"></button></td>
                    <td><button class="switch ${p.online ? 'on' : ''}" data-action="product.toggleOnline" data-id="${esc(p.id)}"></button></td>
                    <td class="mono">${p.sales}</td>
                    <td>
                      <button class="btn btn-sm" data-polish-prod="${esc(p.id)}">擦亮</button>
                      <button class="btn btn-sm" data-edit-prod="${esc(p.id)}">编辑</button>
                      <button class="btn btn-sm btn-danger" data-action="product.delete" data-id="${esc(p.id)}">删除</button>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="12" class="empty-cell">暂无商品，绑定店铺后可点击「同步平台商品」或「+ 新建商品」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'orders') {
      const list = filterList(state.sales.orders, ['orderNo', 'buyerNick', 'deliveredCard', 'status', 'platform']);
      const statusMap = {
        shipped: { label: '已发卡', dot: 'dot-ok' },
        completed: { label: '已完成', dot: 'dot-ok' },
        pending_ship: { label: '待发卡', dot: 'dot-warn' },
        blocked: { label: '风控拦截', dot: 'dot-err' },
        refunded: { label: '已退卡退款', dot: 'dot-err' }
      };
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>平台</th>
                <th>订单号</th>
                <th>买家</th>
                <th>商品</th>
                <th>金额</th>
                <th>状态</th>
                <th>交付卡密</th>
                <th>耗时</th>
                <th>时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(o => {
                const prod = state.sales.products.find(p => p.id === o.productId);
                const shop = state.sales.shops.find(s => s.id === o.shopId);
                const plat = o.platform || (shop && shop.platform) || (prod && prod.platform) || 'xianyu';
                const st = statusMap[o.status] || { label: o.status, dot: 'dot-warn' };
                return `
                  <tr>
                    <td><span class="plat-tag ${plat === 'taobao' ? 'plat-taobao' : 'plat-xianyu'}">${plat === 'taobao' ? '淘宝' : '闲鱼'}</span></td>
                    <td class="mono">${esc(o.orderNo)}</td>
                    <td>${esc(o.buyerNick)}</td>
                    <td>${esc(prod ? prod.title : o.productId)}</td>
                    <td class="mono">¥${Number(o.amount).toFixed(2)}</td>
                    <td><span class="status-cell"><span class="dot ${st.dot}"></span>${st.label}</span></td>
                    <td class="mono">${esc(o.deliveredCard || '—')}</td>
                    <td class="mono">${o.latencyMs ? o.latencyMs + 'ms' : '—'}</td>
                    <td class="mono">${esc(o.createdAt)}</td>
                    <td>
                      ${o.status === 'pending_ship'
                        ? `<button class="btn btn-sm btn-primary" data-deliver-order="${esc(o.id)}">立即发卡</button>`
                        : `<button class="btn btn-sm" data-resend-order="${esc(o.id)}">补发</button>
                           <button class="btn btn-sm" data-copy-order="${esc(o.id)}">复制</button>`}
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="10" class="empty-cell">暂无订单数据，可通过「同步平台订单」拉取或「+ 手动录单发卡」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'refunds') {
      const list = filterList(state.sales.refunds, ['refundNo', 'orderNo', 'buyerNick', 'reason']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>售后单号</th>
                <th>关联订单</th>
                <th>买家</th>
                <th>退款金额</th>
                <th>原因</th>
                <th>卡密状态</th>
                <th>处理状态</th>
                <th>申请时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => `
                <tr>
                  <td class="mono">${esc(r.refundNo)}</td>
                  <td class="mono">${esc(r.orderNo)}</td>
                  <td>${esc(r.buyerNick)}</td>
                  <td class="mono">¥${Number(r.amount).toFixed(2)}</td>
                  <td>${esc(r.reason)}</td>
                  <td class="mono">${r.cardStatus === 'returned' ? '已回库' : '已售出'}</td>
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
              `).join('') : `<tr><td colspan="9" class="empty-cell">暂无售后申请</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'kinds') {
      const list = filterList(state.kami.kinds, ['name', 'category', 'id']);
      const typeLabel = { fixed: '固定卡密', cycle: '循环卡密', api: 'API直充' };
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>卡种ID</th>
                <th>卡种名称</th>
                <th>类型</th>
                <th>分类</th>
                <th>未售库存</th>
                <th>已售数量</th>
                <th>单张成本</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(k => {
                const st = Engine.computeKindStats(state, k.id);
                return `
                  <tr>
                    <td class="mono">${esc(k.id)}</td>
                    <td>${esc(k.name)}</td>
                    <td>${typeLabel[k.type] || k.type}</td>
                    <td>${esc(k.category)}</td>
                    <td class="mono">${st.unsold}</td>
                    <td class="mono">${st.sold}</td>
                    <td class="mono">¥${Number(k.cost).toFixed(2)}</td>
                    <td>
                      <button class="btn btn-sm btn-danger" data-action="kami.kind.delete" data-id="${esc(k.id)}">删除</button>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="8" class="empty-cell">暂无卡种，请点击右上角「+ 新建卡种」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'stock') {
      const list = filterList(state.kami.stock, ['cardNo', 'cardPwd', 'orderNo', 'buyerNick', 'status']);
      return `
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
                <th>MD5校验</th>
                <th>关联订单</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(s => {
                const kind = state.kami.kinds.find(k => k.id === s.kindId);
                return `
                  <tr>
                    <td class="mono">${esc(s.id)}</td>
                    <td>${esc(kind ? kind.name : s.kindId)}</td>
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
                    <td class="mono">${esc(s.orderNo || '—')}</td>
                    <td><button class="btn btn-sm btn-danger" data-action="kami.stock.recycle" data-id="${esc(s.id)}">回收站</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="9" class="empty-cell">暂无卡密库存，请先创建卡种后点击「+ 批量导卡」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'consign') {
      const list = filterList(state.kami.consignRules, ['name', 'postscript', 'id']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>规则ID</th>
                <th>规则名称</th>
                <th>绑定商品</th>
                <th>发货目标</th>
                <th>消息模板</th>
                <th>触发时机</th>
                <th>附言</th>
                <th>累计触发</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => {
                const prod = state.sales.products.find(p => p.id === r.productId);
                const target = r.targetType === 'group'
                  ? state.kami.groups.find(g => g.id === r.targetId)
                  : state.kami.kinds.find(k => k.id === r.targetId);
                const tpl = state.kami.templates.find(t => t.id === r.templateId);
                return `
                  <tr>
                    <td class="mono">${esc(r.id)}</td>
                    <td>${esc(r.name)}</td>
                    <td>${esc(prod ? prod.title : r.productId)}</td>
                    <td>${esc(target ? target.name : r.targetId)}</td>
                    <td>${esc(tpl ? tpl.name : r.templateId)}</td>
                    <td>${r.trigger === 'paid' ? '已付款秒发' : '关键词触发'}</td>
                    <td>${esc(r.postscript || '—')}</td>
                    <td class="mono">${r.hitCount}</td>
                    <td><button class="switch ${r.enabled ? 'on' : ''}" data-action="kami.consign.toggle" data-id="${esc(r.id)}"></button></td>
                    <td><button class="btn btn-sm btn-danger" data-action="kami.consign.delete" data-id="${esc(r.id)}">删除</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="10" class="empty-cell">暂无自动发货规则，请点击「+ 新建发货规则」</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'groups') {
      const list = filterList(state.kami.groups, ['name', 'id']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>组合ID</th>
                <th>组合名称</th>
                <th>卡种配比明细</th>
                <th>已发放套数</th>
                <th>启用</th>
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
                    <td>${esc(g.name)}</td>
                    <td>${esc(summary)}</td>
                    <td class="mono">${g.dispatchedCount}</td>
                    <td><button class="switch ${g.enabled ? 'on' : ''}" data-action="kami.group.toggle" data-id="${esc(g.id)}"></button></td>
                    <td><button class="btn btn-sm btn-danger" data-action="kami.group.delete" data-id="${esc(g.id)}">删除</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="6" class="empty-cell">暂无组合卡种</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'templates') {
      const list = filterList(state.kami.templates, ['name', 'content']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>模板名称</th>
                <th>模板格式</th>
                <th>渲染预览</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(t => {
                const preview = Engine.renderTemplate(t.content, {
                  order_no: '{订单号}',
                  item_title: '{商品标题}',
                  card_no: '{卡号}',
                  card_pwd: '{卡密}',
                  buyer_nick: '{买家昵称}'
                });
                return `
                  <tr>
                    <td class="mono">${esc(t.id)}</td>
                    <td>${esc(t.name)}</td>
                    <td class="mono">${esc(t.content)}</td>
                    <td class="mono">${esc(preview)}</td>
                    <td><button class="btn btn-sm btn-danger" data-action="kami.template.delete" data-id="${esc(t.id)}">删除</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="5" class="empty-cell">暂无消息模板</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'records') {
      const list = filterList(state.kami.records, ['orderNo', 'buyerNick', 'productTitle', 'cardSummary']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>流水ID</th>
                <th>订单号</th>
                <th>买家</th>
                <th>商品</th>
                <th>卡种</th>
                <th>出库卡密</th>
                <th>方式</th>
                <th>耗时</th>
                <th>时间</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td class="mono">${esc(r.orderNo)}</td>
                  <td>${esc(r.buyerNick)}</td>
                  <td>${esc(r.productTitle)}</td>
                  <td>${esc(r.kindName)}</td>
                  <td class="mono">${esc(r.cardSummary)}</td>
                  <td>${esc(r.trigger)}</td>
                  <td class="mono">${r.latencyMs}ms</td>
                  <td class="mono">${esc(r.createdAt)}</td>
                </tr>
              `).join('') : `<tr><td colspan="9" class="empty-cell">暂无发卡记录</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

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

    if (v === 'autoreply') {
      const list = filterList(state.common.autoReplies, ['keyword', 'reply']);
      return `
        <div class="panel" style="margin-bottom: 14px;">
          <div class="panel-header">
            <span>IM 消息匹配校验</span>
            <div style="display:flex; gap:8px; align-items:center;">
              <input id="ar-test-input" class="input-inline" style="width:240px;" placeholder="输入买家消息回车测试" value="${esc(autoReplyTestInput)}" />
              <button class="btn btn-sm btn-primary" id="ar-test-btn">匹配</button>
              <span class="mono">${autoReplyTestResult ? (autoReplyTestResult.matched ? '命中: ' + esc(autoReplyTestResult.reply) : '未命中') : ''}</span>
            </div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>触发词</th>
                <th>模式</th>
                <th>回复内容</th>
                <th>适用店铺</th>
                <th>命中次数</th>
                <th>启用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(r => `
                <tr>
                  <td class="mono">${esc(r.id)}</td>
                  <td class="mono">${esc(r.keyword)}</td>
                  <td>${r.matchType === 'exact' ? '精确' : '包含'}</td>
                  <td>${esc(r.reply)}</td>
                  <td class="mono">${esc(r.shopId)}</td>
                  <td class="mono">${r.hitCount}</td>
                  <td><button class="switch ${r.enabled ? 'on' : ''}" data-action="common.autoreply.toggle" data-id="${esc(r.id)}"></button></td>
                  <td><button class="btn btn-sm btn-danger" data-action="common.autoreply.delete" data-id="${esc(r.id)}">删除</button></td>
                </tr>
              `).join('') : `<tr><td colspan="8" class="empty-cell">暂无自动回复规则</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    if (v === 'buylimit') {
      const list = filterList(state.common.buyLimits, ['productId', 'id']);
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>商品</th>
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
                    <td class="mono">${b.periodDays}</td>
                    <td class="mono">${b.maxQuantity}</td>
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
                <th>闲鱼买家昵称</th>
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
            <span class="setting-name">全量工作台数据 JSON</span>
            <div style="display:flex; gap:8px;">
              <button class="btn btn-sm" id="btn-export-json">导出 JSON</button>
              <button class="btn btn-sm" id="btn-export-csv">导出卡密 CSV</button>
              <button class="btn btn-sm btn-danger" id="btn-reset-state">重置初始数据</button>
            </div>
          </div>
          <div class="setting-row">
            <span class="setting-name">AX 核心状态机自检</span>
            <span class="status-cell mono"><span class="dot ${selfTest.passed ? 'dot-ok' : 'dot-err'}"></span>${selfTest.passed ? `${Object.keys(selfTest.checks).length}/${Object.keys(selfTest.checks).length} 通过` : '异常'}</span>
          </div>
        </div>
      `;
    }

    return '';
  }

  function renderModal() {
    if (!activeModal) return '';

    if (activeModal === 'cmd') {
      const commands = [
        { label: '扫码登录绑定：闲鱼店铺 (passport.goofish.com)', act: () => { activeModal = 'qrLogin'; qrModalState.shopId = ''; initQrSession('xianyu'); } },
        { label: '扫码登录绑定：淘宝店铺 (login.taobao.com)', act: () => { activeModal = 'qrLogin'; qrModalState.shopId = ''; initQrSession('taobao'); } },
        { label: '同步全部闲鱼与淘宝店铺商品/订单', act: () => { activeModal = null; syncShopWithRemote('ALL'); } },
        { label: '手动录单并触发自动发货', act: () => { activeModal = 'newOrder'; render(); } },
        { label: '批量导入卡密 (MD5自动去重)', act: () => { activeModal = 'importStock'; render(); } },
        { label: '跳转：销售管理 -> 订单', act: () => { execDispatch('nav.set', { section: 'sales', view: 'orders' }); activeModal = null; render(); } },
        { label: '跳转：卡密仓库 -> 库存', act: () => { execDispatch('nav.set', { section: 'kami', view: 'stock' }); activeModal = null; render(); } },
        { label: '跳转：卡密仓库 -> 自动发货规则', act: () => { execDispatch('nav.set', { section: 'kami', view: 'consign' }); activeModal = null; render(); } },
        { label: '跳转：常用功能 -> 自动回复', act: () => { execDispatch('nav.set', { section: 'common', view: 'autoreply' }); activeModal = null; render(); } },
        { label: '切换深色 / 浅色主题 (Linear / Apple Notes)', act: () => { execDispatch('theme.toggle'); activeModal = null; render(); } }
      ];
      window.__CMD_ACTIONS__ = commands;
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>命令面板</span><span class="mono">ESC</span></div>
            <div class="cmd-list">
              ${commands.map((c, idx) => `<button class="cmd-item" data-cmd-idx="${idx}"><span>${esc(c.label)}</span><span class="mono">↵</span></button>`).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newOrder') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>手动录单并发货</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">选购商品</span>
                <select id="m-productId" class="select-inline">
                  ${state.sales.products.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (¥${p.price})</option>`).join('')}
                </select>
              </div>
              <div class="field-row">
                <span class="field-label">平台订单号</span>
                <input id="m-orderNo" class="input-inline" placeholder="选填：如留空则生成流水单号" value="" />
              </div>
              <div class="field-row">
                <span class="field-label">买家昵称</span>
                <input id="m-buyerNick" class="input-inline" placeholder="输入买家闲鱼/淘宝昵称" value="" />
              </div>
              <div class="field-row">
                <span class="field-label">购买数量</span>
                <input id="m-quantity" type="number" class="input-inline" value="1" min="1" max="10" />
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
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>批量导卡</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">目标卡种</span>
                <select id="m-kindId" class="select-inline">
                  ${state.kami.kinds.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}
                </select>
              </div>
              <textarea id="m-rawText" class="textarea-block" placeholder="每行一张：卡号 卡密（或单行激活码/网盘链接）"></textarea>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-import">校验去重并入库</button>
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
          <div class="modal-card" style="width: 540px;">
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
                    <div class="field-row" style="grid-template-columns: 76px 1fr;">
                      <span class="field-label">店铺名称</span>
                      <input id="qr-shop-nick" class="input-inline" value="${esc(qrModalState.nick)}" />
                    </div>
                    <div class="field-row" style="grid-template-columns: 76px 1fr;">
                      <span class="field-label">卖家账号</span>
                      <input id="qr-shop-member" class="input-inline" value="${esc(qrModalState.memberId)}" />
                    </div>
                    <div class="field-row" style="grid-template-columns: 76px 1fr;">
                      <span class="field-label">lgToken</span>
                      <span class="mono">${esc(String(lgToken).slice(0, 24))}</span>
                    </div>
                    <div style="display:flex; gap:8px;">
                      <button class="btn btn-sm" id="btn-refresh-qr">刷新二维码</button>
                      <button class="btn btn-sm btn-primary" id="btn-native-auth-win">安全登录窗</button>
                      <button class="btn btn-sm" id="btn-open-oauth">官方OAuth页</button>
                    </div>
                  </div>
                </div>
              ` : `
                <div class="field-row">
                  <span class="field-label">店铺名称</span>
                  <input id="qr-shop-nick" class="input-inline" value="${esc(qrModalState.nick)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">卖家账号</span>
                  <input id="qr-shop-member" class="input-inline" value="${esc(qrModalState.memberId)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">AppKey</span>
                  <input id="qr-shop-appkey" class="input-inline" placeholder="选填：卖家接口 AppKey" value="${esc(qrModalState.appKey)}" />
                </div>
                <div class="field-row">
                  <span class="field-label">AppSecret</span>
                  <input id="qr-shop-appsecret" class="input-inline" placeholder="选填：卖家接口 AppSecret" value="${esc(qrModalState.appSecret)}" />
                </div>
                <textarea id="qr-shop-cookies" class="textarea-block" style="height: 84px;" placeholder="粘贴${isTaobao ? '淘宝' : '闲鱼'} Cookie (含 cookie2 / _m_h5_tk / unb / tracknick)">${esc(qrModalState.cookies)}</textarea>
              `}
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-qr-auth" data-ax="confirm-qr-auth">完成授权并同步店铺数据</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newProduct') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建商品</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">商品标题</span><input id="m-title" class="input-inline" placeholder="输入商品标题" value="" /></div>
              <div class="field-row"><span class="field-label">平台宝贝ID</span><input id="m-xianyuItemId" class="input-inline" placeholder="选填：闲鱼或淘宝 itemId" value="" /></div>
              <div class="field-row"><span class="field-label">售价</span><input id="m-price" type="number" class="input-inline" placeholder="0.00" value="" /></div>
              <div class="field-row"><span class="field-label">库存</span><input id="m-stock" type="number" class="input-inline" placeholder="100" value="100" /></div>
              <div class="field-row">
                <span class="field-label">所属店铺</span>
                <select id="m-shopId" class="select-inline">${state.sales.shops.map(s => `<option value="${esc(s.id)}">${esc(s.nick)}</option>`).join('')}</select>
              </div>
              <div class="field-row">
                <span class="field-label">绑定卡种</span>
                <select id="m-kindId" class="select-inline"><option value="">未绑定</option>${state.kami.kinds.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}</select>
              </div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-product">保存</button></div>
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
            <div class="modal-header"><span>店铺配置 · ${esc(shop.nick)}</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row">
                <span class="field-label">所属平台</span>
                <select id="m-edit-platform" class="select-inline">
                  <option value="xianyu" ${shop.platform !== 'taobao' ? 'selected' : ''}>闲鱼 (Goofish)</option>
                  <option value="taobao" ${shop.platform === 'taobao' ? 'selected' : ''}>淘宝 (Taobao)</option>
                </select>
              </div>
              <div class="field-row"><span class="field-label">店铺名称</span><input id="m-edit-nick" class="input-inline" value="${esc(shop.nick)}" /></div>
              <div class="field-row"><span class="field-label">卖家账号</span><input id="m-edit-memberId" class="input-inline" value="${esc(shop.memberId)}" /></div>
              <div class="field-row"><span class="field-label">卖家UID</span><input id="m-edit-sellerId" class="input-inline" value="${esc(shop.sellerId || '')}" /></div>
              <div class="field-row"><span class="field-label">AppKey</span><input id="m-edit-appKey" class="input-inline" value="${esc(shop.appKey || '')}" placeholder="选填：卖家接口 AppKey" /></div>
              <div class="field-row"><span class="field-label">AppSecret</span><input id="m-edit-appSecret" class="input-inline" value="${esc(shop.appSecret || '')}" placeholder="选填：卖家接口 AppSecret" /></div>
              <textarea id="m-edit-cookies" class="textarea-block" style="height: 80px;" placeholder="店铺登录 Cookie 凭证">${esc(shop.cookies || '')}</textarea>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-edit-shop">保存并同步店铺</button>
            </div>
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
              <div class="field-row"><span class="field-label">售价</span><input id="m-edit-prod-price" type="number" class="input-inline" value="${Number(prod.price || 0)}" /></div>
              <div class="field-row"><span class="field-label">库存</span><input id="m-edit-prod-stock" type="number" class="input-inline" value="${Number(prod.stock || 0)}" /></div>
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
            <div class="modal-footer">
              <button class="btn btn-primary" id="modal-submit-edit-prod">保存并同步至平台</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newKind') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建卡种</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">卡种名称</span><input id="m-name" class="input-inline" placeholder="输入卡种名称" value="" /></div>
              <div class="field-row">
                <span class="field-label">类型</span>
                <select id="m-type" class="select-inline">
                  <option value="fixed">固定卡密</option>
                  <option value="cycle">循环卡密</option>
                  <option value="api">API直充</option>
                </select>
              </div>
              <div class="field-row"><span class="field-label">分类</span><input id="m-category" class="input-inline" placeholder="选填：如 激活码 / 会员" value="" /></div>
              <div class="field-row"><span class="field-label">成本</span><input id="m-cost" type="number" class="input-inline" placeholder="0.00" value="" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-kind">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newConsign') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建自动发货规则</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">规则名称</span><input id="m-name" class="input-inline" placeholder="输入发货规则名称" value="" /></div>
              <div class="field-row">
                <span class="field-label">绑定商品</span>
                <select id="m-productId" class="select-inline">${state.sales.products.map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select>
              </div>
              <div class="field-row">
                <span class="field-label">绑定卡种</span>
                <select id="m-targetId" class="select-inline">${state.kami.kinds.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}</select>
              </div>
              <div class="field-row"><span class="field-label">附言</span><input id="m-postscript" class="input-inline" placeholder="选填：发货附言" value="" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-consign">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newGroup') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建组合卡种</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">组合名称</span><input id="m-name" class="input-inline" placeholder="输入组合卡种名称" value="" /></div>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-group">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newTemplate') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建消息模板</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
              <div class="field-row"><span class="field-label">模板名称</span><input id="m-name" class="input-inline" placeholder="输入模板名称" value="" /></div>
              <textarea id="m-content" class="textarea-block">订单 {order_no}｜{item_title}｜卡号：{card_no}｜卡密：{card_pwd}</textarea>
            </div>
            <div class="modal-footer"><button class="btn btn-primary" id="modal-submit-template">保存</button></div>
          </div>
        </div>
      `;
    }

    if (activeModal === 'newAutoReply') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <div class="modal-header"><span>新建自动回复</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
            <div class="modal-body">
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
            <div class="modal-header"><span>新建限购规则</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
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
            <div class="modal-header"><span>添加黑名单买家</span><button class="btn btn-sm" id="modal-close">关闭</button></div>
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

  function render() {
    document.documentElement.setAttribute('data-theme', state.meta.theme || 'dark');
    const root = document.getElementById('app');
    if (!root) return;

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
            <span>${esc(it.label)}</span>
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
              <span class="brand-dot"></span>
              <span>闲宝自动管家</span>
            </div>
            <button class="cmd-trigger mono" id="btn-cmd">⌘K</button>
          </div>
          ${sidebarHtml}
          <div class="sidebar-footer">
            <span class="mono">v${esc(state.meta.version)}</span>
            <span class="status-cell" title="${esc(statusNotice)}"><span class="dot dot-ok"></span>${esc(statusNotice.slice(0, 14))}</span>
          </div>
        </aside>
        <main class="workspace">
          <header class="topbar">
            <div class="topbar-left">
              <span class="view-title">${esc(currentViewLabel())}</span>
              <input id="global-search" class="input-inline" placeholder="搜索..." value="${esc(searchQuery)}" />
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

  function bindEvents() {
    document.querySelectorAll('[data-nav-view]').forEach(btn => {
      btn.onclick = () => {
        searchQuery = '';
        execDispatch('nav.set', {
          section: btn.getAttribute('data-nav-section'),
          view: btn.getAttribute('data-nav-view')
        });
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
        activeModal = btn.getAttribute('data-modal');
        render();
      };
    });

    const cmdBtn = document.getElementById('btn-cmd');
    if (cmdBtn) {
      cmdBtn.onclick = () => {
        activeModal = 'cmd';
        render();
      };
    }

    const searchInput = document.getElementById('global-search');
    if (searchInput) {
      searchInput.oninput = e => {
        searchQuery = e.target.value;
        render();
        const el = document.getElementById('global-search');
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      };
    }

    const arInput = document.getElementById('ar-test-input');
    const arBtn = document.getElementById('ar-test-btn');
    if (arBtn && arInput) {
      arBtn.onclick = () => {
        autoReplyTestInput = arInput.value;
        autoReplyTestResult = execDispatch('common.autoreply.match', { message: autoReplyTestInput });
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

    const subOrder = document.getElementById('modal-submit-order');
    if (subOrder) {
      subOrder.onclick = async () => {
        const productId = document.getElementById('m-productId').value;
        const orderNoEl = document.getElementById('m-orderNo');
        const orderNo = orderNoEl ? orderNoEl.value.trim() : '';
        const buyerNick = document.getElementById('m-buyerNick').value;
        const quantity = Number(document.getElementById('m-quantity').value || 1);
        activeModal = null;
        const out = execDispatch('order.create', { productId, orderNo, buyerNick, quantity });
        if (out && out.ok && out.order && out.order.status === 'shipped' && Platform) {
          const shop = state.sales.shops.find(s => s.id === out.order.shopId);
          if (shop) {
            try { await Platform.deliverRemoteOrder(shop, out.order, out.order.deliveredMessage); } catch (_) {}
          }
        }
      };
    }

    const subImport = document.getElementById('modal-submit-import');
    if (subImport) {
      subImport.onclick = () => {
        const kindId = document.getElementById('m-kindId').value;
        const rawText = document.getElementById('m-rawText').value;
        activeModal = null;
        execDispatch('kami.stock.import', { kindId, rawText });
      };
    }

    const subShop = document.getElementById('modal-submit-shop');
    if (subShop) {
      subShop.onclick = async () => {
        const platformEl = document.getElementById('m-platform');
        const platform = platformEl ? platformEl.value : 'xianyu';
        const nick = document.getElementById('m-nick').value;
        const memberId = document.getElementById('m-memberId').value;
        const sellerIdEl = document.getElementById('m-sellerId');
        const cookiesEl = document.getElementById('m-cookies');
        const sellerId = sellerIdEl ? sellerIdEl.value : '';
        const cookies = cookiesEl ? cookiesEl.value : '';
        let remote = { cookies, remoteProfile: {}, remoteItems: [], remoteOrders: [] };
        if (Platform) {
          try {
            remote = await Platform.fetchShopRemoteData({ platform, nick, memberId, sellerId, cookies });
          } catch (_) {}
        }
        activeModal = null;
        execDispatch('shop.create', {
          platform,
          nick,
          memberId,
          sellerId,
          cookies: remote.cookies || cookies,
          mtopToken: (remote.remoteProfile && remote.remoteProfile.mtopToken) || '',
          remoteProfile: remote.remoteProfile,
          remoteItems: remote.remoteItems,
          remoteOrders: remote.remoteOrders,
          remoteRefunds: remote.remoteRefunds
        });
      };
    }

    const btnSwitchQr = document.getElementById('modal-switch-to-qr');
    if (btnSwitchQr) {
      btnSwitchQr.onclick = () => {
        const platEl = document.getElementById('m-platform');
        const plat = platEl ? platEl.value : 'xianyu';
        activeModal = 'qrLogin';
        qrModalState.shopId = '';
        qrModalState.mode = 'qr';
        initQrSession(plat);
      };
    }

    const btnOpenQrTop = document.getElementById('btn-open-qr-top');
    if (btnOpenQrTop) {
      btnOpenQrTop.onclick = () => {
        activeModal = 'qrLogin';
        qrModalState.shopId = '';
        qrModalState.mode = 'qr';
        initQrSession('xianyu');
      };
    }

    document.querySelectorAll('[data-qr-shop]').forEach(btn => {
      btn.onclick = () => {
        const shopId = btn.getAttribute('data-qr-shop');
        const shop = state.sales.shops.find(s => s.id === shopId);
        activeModal = 'qrLogin';
        qrModalState.mode = 'qr';
        initQrSession(shop ? shop.platform : 'xianyu', shop);
      };
    });

    document.querySelectorAll('[data-sync-shop]').forEach(btn => {
      btn.onclick = async () => {
        const shopId = btn.getAttribute('data-sync-shop');
        await syncShopWithRemote(shopId);
      };
    });

    document.querySelectorAll('[data-edit-shop]').forEach(btn => {
      btn.onclick = () => {
        editingShopId = btn.getAttribute('data-edit-shop');
        activeModal = 'editShop';
        render();
      };
    });

    const subEditShop = document.getElementById('modal-submit-edit-shop');
    if (subEditShop) {
      subEditShop.onclick = async () => {
        const platform = document.getElementById('m-edit-platform').value;
        const nick = document.getElementById('m-edit-nick').value;
        const memberId = document.getElementById('m-edit-memberId').value;
        const sellerId = document.getElementById('m-edit-sellerId').value;
        const appKey = document.getElementById('m-edit-appKey').value;
        const appSecret = document.getElementById('m-edit-appSecret').value;
        const cookies = document.getElementById('m-edit-cookies').value;
        const targetId = editingShopId;
        activeModal = null;
        execDispatch('shop.update', { id: targetId, platform, nick, memberId, sellerId, appKey, appSecret, cookies });
        await syncShopWithRemote(targetId);
      };
    }

    document.querySelectorAll('[data-bind-kind-prod]').forEach(sel => {
      sel.onchange = e => {
        const id = sel.getAttribute('data-bind-kind-prod');
        const kindId = e.target.value;
        execDispatch('product.bindKind', { id, kindId });
        statusNotice = kindId ? '已绑定商品自动发卡规则' : '已解除商品卡种绑定';
        render();
      };
    });

    document.querySelectorAll('[data-polish-prod]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-polish-prod');
        const prod = state.sales.products.find(p => p.id === id);
        if (!prod) return;
        const shop = state.sales.shops.find(s => s.id === prod.shopId);
        if (Platform && shop) {
          try { await Platform.polishRemoteProduct(shop, prod); } catch (_) {}
        }
        execDispatch('product.polishOne', { id });
        statusNotice = `已擦亮商品：${prod.title.slice(0, 10)}`;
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

    const subEditProd = document.getElementById('modal-submit-edit-prod');
    if (subEditProd) {
      subEditProd.onclick = async () => {
        const title = document.getElementById('m-edit-prod-title').value;
        const xianyuItemId = document.getElementById('m-edit-prod-itemId').value;
        const price = Number(document.getElementById('m-edit-prod-price').value || 0);
        const stock = Number(document.getElementById('m-edit-prod-stock').value || 0);
        const shopId = document.getElementById('m-edit-prod-shopId').value;
        const kindId = document.getElementById('m-edit-prod-kindId').value;
        const targetId = editingProductId;
        activeModal = null;
        const out = execDispatch('product.update', { id: targetId, title, xianyuItemId, price, stock, shopId, kindId });
        if (out && out.ok && out.product && Platform) {
          const shop = state.sales.shops.find(s => s.id === out.product.shopId);
          if (shop) {
            try { await Platform.updateRemoteProduct(shop, out.product); } catch (_) {}
          }
        }
        statusNotice = '已更新商品配置并同步';
        render();
      };
    }

    document.querySelectorAll('[data-deliver-order]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-deliver-order');
        const out = execDispatch('order.deliverManual', { id });
        if (out && out.ok && out.order && Platform) {
          const shop = state.sales.shops.find(s => s.id === out.order.shopId);
          if (shop) {
            try { await Platform.deliverRemoteOrder(shop, out.order, out.order.deliveredMessage); } catch (_) {}
          }
          statusNotice = `订单 ${out.order.orderNo} 已发货`;
        } else if (out && out.reason) {
          statusNotice = `发卡失败：${out.reason}`;
        }
        render();
      };
    });

    document.querySelectorAll('[data-resend-order]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-resend-order');
        const out = execDispatch('order.resendMessage', { id });
        if (out && out.ok && out.order && Platform) {
          const shop = state.sales.shops.find(s => s.id === out.order.shopId);
          if (shop) {
            try { await Platform.deliverRemoteOrder(shop, out.order, out.order.deliveredMessage); } catch (_) {}
          }
          statusNotice = `已重新推送卡密：${out.order.orderNo}`;
          render();
        }
      };
    });

    document.querySelectorAll('[data-copy-order]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-copy-order');
        const ord = state.sales.orders.find(o => o.id === id);
        if (ord && ord.deliveredMessage && navigator.clipboard) {
          navigator.clipboard.writeText(ord.deliveredMessage).catch(() => {});
          statusNotice = '已复制发货内容到剪贴板';
          render();
        }
      };
    });

    document.querySelectorAll('[data-agree-refund]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-agree-refund');
        const rf = state.sales.refunds.find(r => r.id === id);
        if (rf && Platform) {
          const shop = state.sales.shops.find(s => s.id === rf.shopId);
          if (shop) {
            try { await Platform.agreeRemoteRefund(shop, rf); } catch (_) {}
          }
        }
        const out = execDispatch('refund.agreeAndReturnCard', { id });
        if (out && out.ok) {
          statusNotice = `已同意退款并退回 ${out.returnedCards || 0} 张卡密`;
          render();
        }
      };
    });

    const btnSyncAllShops = document.getElementById('btn-sync-all-shops');
    if (btnSyncAllShops) {
      btnSyncAllShops.onclick = async () => {
        await syncShopWithRemote('ALL');
      };
    }

    const btnSyncProducts = document.getElementById('btn-sync-products');
    if (btnSyncProducts) {
      btnSyncProducts.onclick = async () => {
        await syncShopWithRemote('ALL');
      };
    }

    const btnSyncOrders = document.getElementById('btn-sync-orders');
    if (btnSyncOrders) {
      btnSyncOrders.onclick = async () => {
        await syncShopWithRemote('ALL');
      };
    }

    const btnSyncRefunds = document.getElementById('btn-sync-refunds');
    if (btnSyncRefunds) {
      btnSyncRefunds.onclick = async () => {
        await syncShopWithRemote('ALL');
      };
    }

    document.querySelectorAll('[data-qr-plat]').forEach(btn => {
      btn.onclick = () => {
        const plat = btn.getAttribute('data-qr-plat');
        qrModalState.shopId = '';
        initQrSession(plat);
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
        const stockEl = document.getElementById('m-stock');
        const stock = Number((stockEl && stockEl.value) || 100);
        const shopId = document.getElementById('m-shopId').value;
        const kindId = document.getElementById('m-kindId').value;
        activeModal = null;
        execDispatch('product.create', { title, xianyuItemId, price, stock, shopId, kindId });
      };
    }

    const subKind = document.getElementById('modal-submit-kind');
    if (subKind) {
      subKind.onclick = () => {
        const name = document.getElementById('m-name').value;
        const type = document.getElementById('m-type').value;
        const category = document.getElementById('m-category').value;
        const cost = Number(document.getElementById('m-cost').value || 0);
        activeModal = null;
        execDispatch('kami.kind.create', { name, type, category, cost });
      };
    }

    const subConsign = document.getElementById('modal-submit-consign');
    if (subConsign) {
      subConsign.onclick = () => {
        const name = document.getElementById('m-name').value;
        const productId = document.getElementById('m-productId').value;
        const targetId = document.getElementById('m-targetId').value;
        const postscript = document.getElementById('m-postscript').value;
        activeModal = null;
        execDispatch('kami.consign.create', { name, productId, targetType: 'kind', targetId, postscript });
      };
    }

    const subGroup = document.getElementById('modal-submit-group');
    if (subGroup) {
      subGroup.onclick = () => {
        const name = document.getElementById('m-name').value;
        activeModal = null;
        execDispatch('kami.group.create', { name });
      };
    }

    const subTpl = document.getElementById('modal-submit-template');
    if (subTpl) {
      subTpl.onclick = () => {
        const name = document.getElementById('m-name').value;
        const content = document.getElementById('m-content').value;
        activeModal = null;
        execDispatch('kami.template.create', { name, content });
      };
    }

    const subAr = document.getElementById('modal-submit-autoreply');
    if (subAr) {
      subAr.onclick = () => {
        const keyword = document.getElementById('m-keyword').value;
        const reply = document.getElementById('m-reply').value;
        activeModal = null;
        execDispatch('common.autoreply.create', { keyword, reply });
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

    const btnExportCsv = document.getElementById('btn-export-csv');
    if (btnExportCsv) {
      btnExportCsv.onclick = () => {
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
    importCards: (kindId, rawText) => execDispatch('kami.stock.import', { kindId, rawText }),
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
})();
