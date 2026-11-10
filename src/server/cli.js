#!/usr/bin/env node
'use strict';

const Engine = require('../core/engine');
const Platform = require('../core/platform-connector');
const state = Engine.createInitialState();
const [, , cmd, arg1, arg2, arg3] = process.argv;

switch (cmd) {
  case 'status':
    console.log(JSON.stringify({
      app: Engine.APP_NAME,
      version: Engine.APP_VERSION,
      metrics: Engine.getOverviewMetrics(state)
    }, null, 2));
    break;
  case 'create-order':
    console.log(JSON.stringify(Engine.dispatch(state, 'order.create', {
      productId: arg1,
      buyerNick: arg2
    }), null, 2));
    break;
  case 'import-cards':
    console.log(JSON.stringify(Engine.dispatch(state, 'kami.stock.import', {
      kindId: arg1,
      rawText: arg2 || ''
    }), null, 2));
    break;
  case 'match-reply':
    console.log(JSON.stringify(Engine.dispatch(state, 'common.autoreply.match', {
      message: arg1 || ''
    }), null, 2));
    break;
  case 'create-shop':
    console.log(JSON.stringify(Engine.dispatch(state, 'shop.create', {
      platform: arg1 || 'xianyu',
      nick: arg2 || '',
      memberId: arg3 || ''
    }), null, 2));
    break;
  case 'qr-generate':
    Platform.generatePlatformQr(arg1 || 'xianyu').then(res => {
      console.log(JSON.stringify({
        ok: res.ok,
        platform: res.platform,
        live: res.live,
        lgToken: res.lgToken,
        codeContent: res.codeContent,
        qrSvgLength: (res.qrSvg || '').length
      }, null, 2));
    });
    break;
  case 'sync-shop': {
    const shop = state.sales.shops.find(s => s.id === arg1) || state.sales.shops[0];
    if (!shop) {
      console.log(JSON.stringify({ ok: false, error: '未找到已绑定店铺' }, null, 2));
      break;
    }
    Platform.fetchShopRemoteData(shop).then(rem => {
      const out = Engine.dispatch(state, 'shop.sync', {
        id: shop.id,
        cookies: rem.cookies,
        remoteProfile: rem.remoteProfile,
        remoteItems: rem.remoteItems, remoteItemsComplete: rem.remoteItemsComplete,
        remoteOrders: rem.remoteOrders
      });
      console.log(JSON.stringify({ ...out, mtopToken: rem.remoteProfile.mtopToken }, null, 2));
    });
    break;
  }
  case 'selftest':
  default: {
    const res = Engine.runSelfTest();
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.passed ? 0 : 1);
  }
}
