#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const Engine = require('../core/engine');
const Platform = require('../core/platform-connector');

const PORT = Number(process.env.XIANBAO_PORT || 18990);
const DATA_FILE = path.join(__dirname, '../../dist/state-Persistence.json');

function loadPersistedState() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (_) {}
  return Engine.createInitialState();
}

let state = loadPersistedState();

function persistState() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  } catch (_) {}
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch (err) {
        reject(err);
      }
    });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    return sendJson(res, 200, {
      ok: true,
      metrics: Engine.getOverviewMetrics(state),
      state
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/selftest') {
    return sendJson(res, 200, Engine.runSelfTest());
  }

  if (req.method === 'POST' && url.pathname === '/api/platform/proxy') {
    readJsonBody(req).then(async parsed => {
      let targetUrl = String(parsed.url || '');
      const publicUrl = parsed.publicListing === true && ['taobao', 'pdd', 'alibaba', 'curio']
        .map(platform => Platform.transferSource(platform, targetUrl)).find(s => s?.url === targetUrl);
      if (parsed.publicListing ? !publicUrl : !/^https:\/\/([a-z0-9.-]+\.)?(goofish\.com|taobao\.com|goofish\.pro|alibaba\.com)\//i.test(targetUrl)) {
        return sendJson(res, 400, { ok: false, error: 'Unsupported target host' });
      }
      let method = publicUrl ? 'GET' : (parsed.method || 'GET').toUpperCase();
      const headers = Object.assign({
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      }, publicUrl ? { Accept: 'text/html' } : parsed.headers || {});
      let body = parsed.body;
      const setCookies = [];
      let r = null;
      for (let hop = 0; hop < 5; hop++) {
        const fetchOpts = { method, headers, redirect: 'manual', ...(publicUrl ? { signal: AbortSignal.timeout(8000) } : {}) };
        if (body && method !== 'GET' && method !== 'HEAD') {
          fetchOpts.body = body;
        }
        r = await fetch(targetUrl, fetchOpts);
        const hopCookies = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
        if (hopCookies.length && !publicUrl) {
          setCookies.push(...hopCookies);
          headers.Cookie = Platform.mergeCookies(headers.Cookie || '', hopCookies);
        }
        const loc = r.headers.get('location');
        if (!publicUrl && [301, 302, 303, 307, 308].includes(r.status) && loc) {
          targetUrl = new URL(loc, targetUrl).toString();
          method = 'GET';
          body = null;
          continue;
        }
        break;
      }
      const text = await r.text();
      let json = null;
      try { json = JSON.parse(text); } catch (_) {}
      return sendJson(res, 200, {
        proxied: true,
        ok: r.ok,
        status: r.status,
        setCookies,
        text,
        json
      });
    }).catch(err => sendJson(res, 500, { proxied: true, ok: false, error: err.message }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/platform/qr/generate') {
    readJsonBody(req).then(async parsed => {
      const out = await Platform.generatePlatformQr(parsed.platform || 'xianyu');
      return sendJson(res, 200, out);
    }).catch(err => sendJson(res, 500, { ok: false, error: err.message }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/platform/qr/poll') {
    readJsonBody(req).then(async parsed => {
      const out = await Platform.pollPlatformQr(parsed);
      return sendJson(res, 200, out);
    }).catch(err => sendJson(res, 500, { ok: false, error: err.message }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/platform/shop/sync') {
    readJsonBody(req).then(async parsed => {
      const shop = state.sales.shops.find(s => s.id === parsed.id || s.id === parsed.shopId) || state.sales.shops[0];
      if (!shop) return sendJson(res, 404, { ok: false, error: 'Shop not found' });
      const remote = await Platform.fetchShopRemoteData(shop);
      const out = Engine.dispatch(state, 'shop.sync', {
        id: shop.id,
        cookies: remote.cookies,
        remoteProfile: remote.remoteProfile,
        remoteItems: remote.remoteItems, remoteItemsComplete: remote.remoteItemsComplete,
        remoteOrders: remote.remoteOrders
      });
      persistState();
      return sendJson(res, 200, { ...out, remote });
    }).catch(err => sendJson(res, 500, { ok: false, error: err.message }));
    return;
  }

  if (req.method === 'POST' && (url.pathname === '/api/dispatch' || url.pathname === '/api/state')) {
    readJsonBody(req).then(parsed => {
      if (url.pathname === '/api/state') {
        state = parsed;
        persistState();
        return sendJson(res, 200, { ok: true });
      }
      const out = Engine.dispatch(state, parsed.action, parsed.payload || {});
      persistState();
      return sendJson(res, 200, out);
    }).catch(err => sendJson(res, 400, { ok: false, error: err.message }));
    return;
  }

  // Static files
  const bundlePath = path.join(__dirname, '../../dist/web/index.html');
  if ((url.pathname === '/' || url.pathname === '/index.html') && fs.existsSync(bundlePath)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(bundlePath));
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(JSON.stringify({
      app: Engine.APP_NAME,
      version: Engine.APP_VERSION,
      url: `http://127.0.0.1:${PORT}`,
      status: 'listening'
    }));
  });
}

module.exports = { server };
