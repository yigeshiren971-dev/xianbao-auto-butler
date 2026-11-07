#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const Engine = require('../core/engine');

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
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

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

  if (req.method === 'POST' && (url.pathname === '/api/dispatch' || url.pathname === '/api/state')) {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(raw || '{}');
        if (url.pathname === '/api/state') {
          state = parsed;
          persistState();
          return sendJson(res, 200, { ok: true });
        }
        const out = Engine.dispatch(state, parsed.action, parsed.payload || {});
        persistState();
        return sendJson(res, 200, out);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    });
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
