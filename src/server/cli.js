#!/usr/bin/env node
'use strict';

const Engine = require('../core/engine');
const state = Engine.createInitialState();
const [, , cmd, arg1, arg2] = process.argv;

switch (cmd) {
  case 'status':
    console.log(JSON.stringify({
      app: Engine.APP_NAME,
      version: Engine.APP_VERSION,
      metrics: Engine.getOverviewMetrics(state)
    }, null, 2));
    break;
  case 'simulate-order':
    console.log(JSON.stringify(Engine.dispatch(state, 'order.simulate', {
      productId: arg1 || 'PD-101',
      buyerNick: arg2 || 'CLI_Buyer_01'
    }), null, 2));
    break;
  case 'import-cards':
    console.log(JSON.stringify(Engine.dispatch(state, 'kami.stock.import', {
      kindId: arg1 || 'KD-01',
      rawText: arg2 || 'CARD-CLI-01 PWD-01\nCARD-CLI-02 PWD-02'
    }), null, 2));
    break;
  case 'match-reply':
    console.log(JSON.stringify(Engine.dispatch(state, 'common.autoreply.match', {
      message: arg1 || '老板在吗，拍下秒发吗？'
    }), null, 2));
    break;
  case 'selftest':
  default: {
    const res = Engine.runSelfTest();
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.passed ? 0 : 1);
  }
}
