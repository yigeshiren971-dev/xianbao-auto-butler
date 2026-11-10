'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, timingSafeEqual } = require('node:crypto');
const TTL = 7 * 24 * 60 * 60 * 1000;
const hash = value => createHash('sha256').update(value).digest('hex');

function createConfirmationServer({ secret, file, now = Date.now }) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Confirmation secret must be at least 32 characters.');
  const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const persist = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file + '.tmp', JSON.stringify(store), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  };
  return http.createServer((req, res) => {
    const reply = (code, body, html = false) => {
      res.writeHead(code, {
        'Content-Type': html ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'unsafe-inline'",
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization'
      });
      res.end(html ? body : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return reply(200, { ok: true });
    const [, type, token] = /^\/(api\/requests|confirm)\/([a-f0-9]{64})$/.exec(req.url) || [];
    if (!type) return reply(404, { ok: false });
    const key = hash(token);
    let entry = store[key];
    try {
      if (type === 'api/requests') {
        const auth = String(req.headers.authorization || '');
        if (!timingSafeEqual(Buffer.from(hash(auth)), Buffer.from(hash('Bearer ' + secret)))) {
          return reply(401, { ok: false });
        }
        if (req.method === 'POST' && !entry) {
          for (const k of Object.keys(store)) if (store[k].expiresAt < now() - TTL) delete store[k];
          entry = store[key] = { expiresAt: now() + TTL, confirmed: false };
          try { persist(); } catch (err) { delete store[key]; throw err; }
        } else if (!['GET', 'POST'].includes(req.method)) return reply(405, { ok: false });
        if (!entry || entry.expiresAt < now()) return reply(404, { ok: false });
        return reply(200, { ok: true, confirmed: entry.confirmed });
      }
      if (!['GET', 'POST'].includes(req.method)) return reply(405, { ok: false });
      if (!entry || entry.expiresAt < now()) return reply(404, '<h1>确认链接不存在或已失效</h1>', true);
      if (req.method === 'POST' && !entry.confirmed) {
        entry.confirmed = true;
        try { persist(); } catch (err) { entry.confirmed = false; throw err; }
      }
      return reply(200, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>确认发货</title><style>body{margin:18vh auto;padding:0 24px;max-width:28rem;color:#162923;background:#f3f6f2;font:16px/1.6 system-ui}button{font:inherit;background:#185840;color:white;border:0;border-radius:2rem;padding:.6rem 1.2rem}</style><main>${entry.confirmed ? '<h1>已确认发货</h1><p>请返回订单聊天窗口查看发货消息。</p>' : '<h1>确认发货</h1><p>确认后，卖家将按约定发送订单内容。</p><form method="post"><button type="submit">确认发货</button></form>'}</main></html>`, true);
    } catch (_) {
      return reply(500, { ok: false });
    }
  });
}

if (require.main === module) {
  createConfirmationServer({
    secret: process.env.XIANBAO_CONFIRM_SECRET,
    file: process.env.XIANBAO_CONFIRM_FILE || './confirmation-data/requests.json'
  }).listen(Number(process.env.XIANBAO_CONFIRM_PORT || 18991), '127.0.0.1');
}
module.exports = { createConfirmationServer };
