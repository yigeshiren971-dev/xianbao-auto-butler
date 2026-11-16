(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof require === 'function' ? require('./xianyu-im') : globalThis.XianBaoIm);
  } else {
    root.XianBaoPlatform = factory(root.XianBaoIm);
  }
})(typeof self !== 'undefined' ? self : this, function (Im) {
  'use strict';

  // ============================================================================
  // 1. Standard RFC 1321 MD5 Implementation (Required for MTOP & OpenPlatform)
  // ============================================================================
  function md5Hex(input) {
    const str = String(input == null ? '' : input);
    const utf8 = unescape(encodeURIComponent(str));
    const n = utf8.length;
    const words = new Array(((n + 8) >> 6) * 16 + 16).fill(0);
    for (let i = 0; i < n; i++) {
      words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << ((i % 4) * 8);
    }
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    words[words.length - 2] = (n * 8) >>> 0;
    words[words.length - 1] = Math.floor((n * 8) / 0x100000000) >>> 0;

    function add32(a, b) { return (a + b) | 0; }
    function rol(v, s) { return (v << s) | (v >>> (32 - s)); }
    function cmn(q, a, b, x, s, t) { return add32(rol(add32(add32(a, q), add32(x, t)), s), b); }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | ((~b) & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & (~d)), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | (~d)), a, b, x, s, t); }

    let a = 1732584193;
    let b = -271733879;
    let c = -1732584194;
    let d = 271733878;

    for (let i = 0; i < words.length; i += 16) {
      const oa = a, ob = b, oc = c, od = d;
      a = ff(a, b, c, d, words[i + 0], 7, -680876936);
      d = ff(d, a, b, c, words[i + 1], 12, -389564586);
      c = ff(c, d, a, b, words[i + 2], 17, 606105819);
      b = ff(b, c, d, a, words[i + 3], 22, -1044525330);
      a = ff(a, b, c, d, words[i + 4], 7, -176418897);
      d = ff(d, a, b, c, words[i + 5], 12, 1200080426);
      c = ff(c, d, a, b, words[i + 6], 17, -1473231341);
      b = ff(b, c, d, a, words[i + 7], 22, -45705983);
      a = ff(a, b, c, d, words[i + 8], 7, 1770035416);
      d = ff(d, a, b, c, words[i + 9], 12, -1958414417);
      c = ff(c, d, a, b, words[i + 10], 17, -42063);
      b = ff(b, c, d, a, words[i + 11], 22, -1990404162);
      a = ff(a, b, c, d, words[i + 12], 7, 1804603682);
      d = ff(d, a, b, c, words[i + 13], 12, -40341101);
      c = ff(c, d, a, b, words[i + 14], 17, -1502002290);
      b = ff(b, c, d, a, words[i + 15], 22, 1236535329);

      a = gg(a, b, c, d, words[i + 1], 5, -165796510);
      d = gg(d, a, b, c, words[i + 6], 9, -1069501632);
      c = gg(c, d, a, b, words[i + 11], 14, 643717713);
      b = gg(b, c, d, a, words[i + 0], 20, -373897302);
      a = gg(a, b, c, d, words[i + 5], 5, -701558691);
      d = gg(d, a, b, c, words[i + 10], 9, 38016083);
      c = gg(c, d, a, b, words[i + 15], 14, -660478335);
      b = gg(b, c, d, a, words[i + 4], 20, -405537848);
      a = gg(a, b, c, d, words[i + 9], 5, 568446438);
      d = gg(d, a, b, c, words[i + 14], 9, -1019803690);
      c = gg(c, d, a, b, words[i + 3], 14, -187363961);
      b = gg(b, c, d, a, words[i + 8], 20, 1163531501);
      a = gg(a, b, c, d, words[i + 13], 5, -1444681467);
      d = gg(d, a, b, c, words[i + 2], 9, -51403784);
      c = gg(c, d, a, b, words[i + 7], 14, 1735328473);
      b = gg(b, c, d, a, words[i + 12], 20, -1926607734);

      a = hh(a, b, c, d, words[i + 5], 4, -378558);
      d = hh(d, a, b, c, words[i + 8], 11, -2022574463);
      c = hh(c, d, a, b, words[i + 11], 16, 1839030562);
      b = hh(b, c, d, a, words[i + 14], 23, -35309556);
      a = hh(a, b, c, d, words[i + 1], 4, -1530992060);
      d = hh(d, a, b, c, words[i + 4], 11, 1272893353);
      c = hh(c, d, a, b, words[i + 7], 16, -155497632);
      b = hh(b, c, d, a, words[i + 10], 23, -1094730640);
      a = hh(a, b, c, d, words[i + 13], 4, 681279174);
      d = hh(d, a, b, c, words[i + 0], 11, -358537222);
      c = hh(c, d, a, b, words[i + 3], 16, -722521979);
      b = hh(b, c, d, a, words[i + 6], 23, 76029189);
      a = hh(a, b, c, d, words[i + 9], 4, -640364487);
      d = hh(d, a, b, c, words[i + 12], 11, -421815835);
      c = hh(c, d, a, b, words[i + 15], 16, 530742520);
      b = hh(b, c, d, a, words[i + 2], 23, -995338651);

      a = ii(a, b, c, d, words[i + 0], 6, -198630844);
      d = ii(d, a, b, c, words[i + 7], 10, 1126891415);
      c = ii(c, d, a, b, words[i + 14], 15, -1416354905);
      b = ii(b, c, d, a, words[i + 5], 21, -57434055);
      a = ii(a, b, c, d, words[i + 12], 6, 1700485571);
      d = ii(d, a, b, c, words[i + 3], 10, -1894986606);
      c = ii(c, d, a, b, words[i + 10], 15, -1051523);
      b = ii(b, c, d, a, words[i + 1], 21, -2054922799);
      a = ii(a, b, c, d, words[i + 8], 6, 1873313359);
      d = ii(d, a, b, c, words[i + 15], 10, -30611744);
      c = ii(c, d, a, b, words[i + 6], 15, -1560198380);
      b = ii(b, c, d, a, words[i + 13], 21, 1309151649);
      a = ii(a, b, c, d, words[i + 4], 6, -145523070);
      d = ii(d, a, b, c, words[i + 11], 10, -1120210379);
      c = ii(c, d, a, b, words[i + 2], 15, 718787259);
      b = ii(b, c, d, a, words[i + 9], 21, -343485551);

      a = add32(a, oa);
      b = add32(b, ob);
      c = add32(c, oc);
      d = add32(d, od);
    }

    function toHexLE(x) {
      let out = '';
      for (let j = 0; j < 4; j++) {
        out += ((x >>> (j * 8)) & 0xff).toString(16).padStart(2, '0');
      }
      return out;
    }
    return toHexLE(a) + toHexLE(b) + toHexLE(c) + toHexLE(d);
  }

  function signMtop(token, timestamp, appKey, dataJson) {
    const cleanToken = String(token || '').split('_')[0];
    const t = String(timestamp || Date.now());
    const ak = String(appKey || '34839810');
    const data = typeof dataJson === 'string' ? dataJson : JSON.stringify(dataJson || {});
    return md5Hex(`${cleanToken}&${t}&${ak}&${data}`);
  }

  function signOpenPlatform(appKey, appSecret, bodyJson, timestamp) {
    const bodyStr = typeof bodyJson === 'string' ? bodyJson : JSON.stringify(bodyJson || {});
    const bodyMd5 = md5Hex(bodyStr);
    return md5Hex(`${appKey},${bodyMd5},${timestamp},${appSecret}`);
  }

  // ============================================================================
  // 2. Pure-JS ISO/IEC 18004 QR Code SVG Generator (Versions 1-10, Level L)
  // ============================================================================
  const QR_VERSIONS_L = [
    null,
    { total: 26, ecPerBlock: 7, blocks1: 1, data1: 19, blocks2: 0, data2: 0, align: [] },
    { total: 44, ecPerBlock: 10, blocks1: 1, data1: 34, blocks2: 0, data2: 0, align: [6, 18] },
    { total: 70, ecPerBlock: 15, blocks1: 1, data1: 55, blocks2: 0, data2: 0, align: [6, 22] },
    { total: 100, ecPerBlock: 20, blocks1: 1, data1: 80, blocks2: 0, data2: 0, align: [6, 26] },
    { total: 134, ecPerBlock: 26, blocks1: 1, data1: 108, blocks2: 0, data2: 0, align: [6, 30] },
    { total: 172, ecPerBlock: 18, blocks1: 2, data1: 68, blocks2: 0, data2: 0, align: [6, 34] },
    { total: 196, ecPerBlock: 20, blocks1: 2, data1: 78, blocks2: 0, data2: 0, align: [6, 22, 38] },
    { total: 242, ecPerBlock: 24, blocks1: 2, data1: 97, blocks2: 0, data2: 0, align: [6, 24, 42] },
    { total: 292, ecPerBlock: 30, blocks1: 2, data1: 116, blocks2: 0, data2: 0, align: [6, 26, 46] },
    { total: 346, ecPerBlock: 18, blocks1: 2, data1: 68, blocks2: 2, data2: 69, align: [6, 28, 50] }
  ];

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsEncode(dataBytes, ecLen) {
    let gen = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(gen.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < gen.length; j++) {
        next[j] ^= gen[j];
        next[j + 1] ^= gfMul(gen[j], root);
      }
      gen = next;
    }
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < dataBytes.length; i++) {
      const factor = dataBytes[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  function encodeQrMatrix(text) {
    const utf8 = unescape(encodeURIComponent(String(text || '')));
    const bytes = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i) & 0xff;

    let ver = 1;
    for (; ver <= 10; ver++) {
      const spec = QR_VERSIONS_L[ver];
      const totalData = spec.blocks1 * spec.data1 + spec.blocks2 * spec.data2;
      const countBits = ver <= 9 ? 8 : 16;
      const neededBytes = Math.ceil((4 + countBits + bytes.length * 8) / 8);
      if (neededBytes <= totalData) break;
    }
    if (ver > 10) ver = 10;
    const spec = QR_VERSIONS_L[ver];
    const totalData = spec.blocks1 * spec.data1 + spec.blocks2 * spec.data2;

    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    pushBits(0b0100, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length && Math.ceil(bits.length / 8) < totalData; i++) {
      pushBits(bytes[i], 8);
    }
    const maxBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = new Uint8Array(totalData);
    const usedBytes = bits.length >> 3;
    for (let i = 0; i < usedBytes; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      dataCodewords[i] = b;
    }
    const padBytes = [0xec, 0x11];
    for (let i = usedBytes; i < totalData; i++) {
      dataCodewords[i] = padBytes[(i - usedBytes) % 2];
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < spec.blocks1; b++) {
      const slice = dataCodewords.slice(offset, offset + spec.data1);
      offset += spec.data1;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }
    for (let b = 0; b < spec.blocks2; b++) {
      const slice = dataCodewords.slice(offset, offset + spec.data2);
      offset += spec.data2;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }

    const interleaved = [];
    const maxDataLen = Math.max(spec.data1, spec.data2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }

    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setFuncModule(r, c, dark) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    }

    function drawFinder(r, c) {
      for (let dy = -1; dy <= 7; dy++) {
        for (let dx = -1; dx <= 7; dx++) {
          const dist = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
          const dark = dist !== 2 && dist !== 4;
          setFuncModule(r + dy, c + dx, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setFuncModule(6, i, i % 2 === 0);
      setFuncModule(i, 6, i % 2 === 0);
    }

    const align = spec.align;
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) continue;
        const cr = align[i], cc = align[j];
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFuncModule(cr + dy, cc + dx, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }

    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFuncModule(8, i, false);
        setFuncModule(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      setFuncModule(8, size - 1 - i, false);
      setFuncModule(size - 1 - i, 8, false);
    }
    setFuncModule(size - 8, 8, true);

    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const vBits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFuncModule(a, b, bit);
        setFuncModule(b, a, bit);
      }
    }

    let bitIdx = 0;
    const totalBits = interleaved.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? size - 1 - vert : vert;
          if (!isFunc[r][c] && bitIdx < totalBits) {
            const byte = interleaved[bitIdx >>> 3];
            const bit = (byte >>> (7 - (bitIdx & 7))) & 1;
            modules[r][c] = bit;
            bitIdx++;
          }
        }
      }
    }

    const mask = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && (r + c) % 2 === 0) {
          modules[r][c] ^= 1;
        }
      }
    }

    const fmtData = (0b01 << 3) | mask;
    let fRem = fmtData;
    for (let i = 0; i < 10; i++) fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
    const fmtBits = ((fmtData << 10) | fRem) ^ 0x5412;

    // Top-left format info: bit 14 (MSB) at (8,0) .. bit 0 (LSB) at (0,8)
    for (let i = 0; i <= 5; i++) setFuncModule(8, i, ((fmtBits >>> (14 - i)) & 1) === 1);
    setFuncModule(8, 7, ((fmtBits >>> 8) & 1) === 1);
    setFuncModule(8, 8, ((fmtBits >>> 7) & 1) === 1);
    setFuncModule(7, 8, ((fmtBits >>> 6) & 1) === 1);
    for (let i = 0; i <= 5; i++) setFuncModule(5 - i, 8, ((fmtBits >>> (5 - i)) & 1) === 1);

    // Bottom-left (bits 14..8) & Top-right (bits 7..0)
    for (let i = 0; i < 7; i++) setFuncModule(size - 1 - i, 8, ((fmtBits >>> (14 - i)) & 1) === 1);
    setFuncModule(size - 8, 8, true);
    for (let i = 0; i < 8; i++) setFuncModule(8, size - 8 + i, ((fmtBits >>> (7 - i)) & 1) === 1);

    return { size, modules };
  }

  function generateQrSvg(text, pixelSize = 216) {
    const { size, modules } = encodeQrMatrix(text);
    const quiet = 4;
    const total = size + quiet * 2;
    let pathData = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) {
          pathData += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff" rx="2"/><path d="${pathData}" fill="#08090a"/></svg>`;
  }

  // ============================================================================
  // 3. Platform Endpoints & Configurations (Xianyu + Taobao + XianGuanJia OpenAPI)
  // ============================================================================
  const PLATFORMS = {
    xianyu: {
      id: 'xianyu',
      label: '闲鱼',
      appName: 'xianyu',
      fromSite: '77',
      mtopHost: 'https://h5api.m.goofish.com',
      mtopAppKey: '34839810',
      qrGenerateUrl: 'https://passport.goofish.com/newlogin/qrcode/generate.do?appName=xianyu&fromSite=77',
      qrQueryUrl: 'https://passport.goofish.com/newlogin/qrcode/query.do?appName=xianyu&fromSite=77',
      webLoginUrl: 'https://passport.goofish.com/mini_login.htm?lang=zh_cn&appName=xianyu&appEntrance=web&styleType=vertical&bizParams=&notLoadSsoView=true&notKeepLogin=true&isMobile=false&qrCodeFirst=true&returnUrl=https%3A%2F%2Fwww.goofish.com%2F&stie=77',
      oauthUrl: 'https://open.api.goofish.com/authorize?sp=xianyu&force_auth=true&response_type=code&client_id=28189801',
      tokenBootstrapApi: 'mtop.gaia.nodejs.gaia.idle.data.gw.v2.index.get/1.0'
    },
    taobao: {
      id: 'taobao',
      label: '淘宝',
      appName: 'taobao',
      fromSite: '0',
      mtopHost: 'https://h5api.m.taobao.com',
      mtopAppKey: '12574478',
      qrGenerateUrl: 'https://login.taobao.com/havanaone/loginLegacy/qrCode/generate.do?bizEntrance=taobao_pc&bizName=taobao',
      qrQueryUrl: 'https://login.taobao.com/havanaone/loginLegacy/qrCode/query.do?bizEntrance=taobao_pc&bizName=taobao',
      webLoginUrl: 'https://login.taobao.com/havanaone/login/login.htm?bizName=taobao&f=top&redirectURL=https%3A%2F%2Fwww.taobao.com%2F',
      oauthUrl: 'https://oauth.taobao.com/authorize?force_auth=true&response_type=code&client_id=28189801',
      tokenBootstrapApi: 'mtop.relationrecommend.wirelessrecommend.recommend/2.0'
    }
  };

  function splitSetCookieHeader(rawHeader) {
    if (!rawHeader) return [];
    if (Array.isArray(rawHeader)) {
      const out = [];
      for (const item of rawHeader) out.push(...splitSetCookieHeader(item));
      return out;
    }
    return String(rawHeader)
      .split(/,(?=\s*[A-Za-z0-9_\-.]+=)/g)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function parseCookieString(cookieStr) {
    const map = {};
    String(cookieStr || '')
      .split(/[;\r\n]+/)
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(pair => {
        const idx = pair.indexOf('=');
        if (idx > 0) {
          const k = pair.slice(0, idx).trim();
          const v = pair.slice(idx + 1).trim();
          const lower = k.toLowerCase();
          if (!['path', 'domain', 'expires', 'max-age', 'samesite', 'httponly', 'secure', 'priority', 'partitioned'].includes(lower)) {
            map[k] = v;
          }
        }
      });
    return map;
  }

  function mergeCookies(existingStr, setCookieHeaders) {
    const map = parseCookieString(existingStr);
    const headers = splitSetCookieHeader(setCookieHeaders);
    for (const h of headers) {
      const raw = String(h || '').trim();
      if (!raw) continue;
      const hasCookieAttrs = /;\s*(path|domain|expires|max-age|samesite|httponly|secure|priority|partitioned)\b/i.test(raw);
      if (hasCookieAttrs) {
        const firstPart = raw.split(';')[0].trim();
        const idx = firstPart.indexOf('=');
        if (idx > 0) {
          const k = firstPart.slice(0, idx).trim();
          const v = firstPart.slice(idx + 1).trim();
          if (k && v && v !== 'deleted' && v !== '""') {
            map[k] = v;
          }
        }
      } else {
        const subMap = parseCookieString(raw);
        for (const [k, v] of Object.entries(subMap)) {
          if (k && v && v !== 'deleted' && v !== '""') {
            map[k] = v;
          }
        }
      }
    }
    return Object.entries(map).map(([k, v]) => `${k}=${v}`).join('; ');
  }

  function extractProfileFromCookies(cookieStr, platform) {
    const map = parseCookieString(cookieStr);
    let rawNick = map.tracknick || map._nk_ || map.lgc || map.nick || map.sn || '';
    try {
      rawNick = decodeURIComponent(rawNick.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))));
    } catch (_) {}
    const userId = map.unb || map.uc1_uid || map.munb || map.cancelledSubUser || '';
    const mtopToken = map._m_h5_tk ? map._m_h5_tk.split('_')[0] : '';
    const hasSession = Boolean(map.cookie2 || map._tb_token_ || map.unb || map._m_h5_tk || map.sgcookie);
    return {
      platform: platform === 'taobao' ? 'taobao' : 'xianyu',
      nick: rawNick || '',
      userId: userId || '',
      mtopToken,
      hasSession,
      cookieMap: map
    };
  }

  // ============================================================================
  // 4. Universal Cross-Platform HTTP Transport (Node / macOS WKWebView / Proxy)
  // ============================================================================
  async function requestRemote(opts) {
    const url = opts.url;
    const method = (opts.method || 'GET').toUpperCase();
    const headers = Object.assign({
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    }, opts.headers || {});
    const body = opts.body || null;

    if (opts.publicService) {
      try {
        const res = await fetch(url, {
          method, headers: opts.headers || {}, credentials: 'omit', redirect: 'error',
          ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(8000) } : {})
        });
        return { ok: res.ok, status: res.status, json: await res.json() };
      } catch (_) { return { ok: false }; }
    }

    // 1. Native macOS WKWebView bridge (bypasses CORS & captures Set-Cookie natively)
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_NATIVE_FETCH__ === 'function') {
      try {
        const nat = await window.__XIANBAO_NATIVE_FETCH__({ url, method, headers, body, publicListing: Boolean(opts.publicListing) });
        if (nat && nat.ok !== undefined) {
          let json = null;
          try { json = JSON.parse(nat.text || '{}'); } catch (_) {}
          return {
            ok: Boolean(nat.ok),
            status: nat.status || 200,
            location: nat.location || '',
            setCookies: nat.setCookies || [],
            text: nat.text || '',
            json,
            via: 'macos-native'
          };
        }
      } catch (_) {}
    }

    // 2. Local server proxy (/api/platform/proxy) when running in Browser / Windows shell
    if (typeof window !== 'undefined' && typeof fetch === 'function' && window.location && /^https?:/.test(window.location.protocol)) {
      try {
        const proxyRes = await fetch('/api/platform/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, method, headers, body, publicListing: Boolean(opts.publicListing) })
        });
        if (proxyRes.ok) {
          const data = await proxyRes.json();
          if (data && data.proxied) {
            return {
              ok: Boolean(data.ok),
              status: data.status || 200,
              location: data.location || '',
              setCookies: data.setCookies || [],
              text: data.text || '',
              json: data.json || null,
              via: 'server-proxy'
            };
          }
        }
      } catch (_) {}
    }

    // 3. Direct fetch (Node.js runtime or permissive WebView)
    if (typeof fetch === 'function') {
      try {
        const fetchOpts = { method, headers, ...(opts.publicListing ? { redirect: 'manual', credentials: 'omit',
          ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(8000) } : {}) } : {}) };
        if (body && method !== 'GET' && method !== 'HEAD') {
          fetchOpts.body = body;
        }
        const res = await fetch(url, fetchOpts);
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        let setCookies = [];
        if (res.headers && typeof res.headers.getSetCookie === 'function') {
          setCookies = res.headers.getSetCookie();
        } else if (res.headers && typeof res.headers.get === 'function') {
          const sc = res.headers.get('set-cookie');
          if (sc) setCookies = [sc];
        }
        return {
          ok: res.ok,
          status: res.status,
          location: opts.publicListing ? res.headers?.get?.('location') || '' : '',
          setCookies,
          text,
          json,
          via: 'direct-fetch'
        };
      } catch (err) {
        return { ok: false, status: 0, setCookies: [], text: '', json: null, error: err.message, via: 'failed' };
      }
    }

    return { ok: false, status: 0, setCookies: [], text: '', json: null, error: 'No HTTP transport available', via: 'none' };
  }

  // ============================================================================
  // 5. Real Xianyu & Taobao QR Code Login (Generate & Poll)
  // ============================================================================
  async function generatePlatformQr(platformId) {
    const cfg = PLATFORMS[platformId === 'taobao' ? 'taobao' : 'xianyu'];

    // 1. Native WebKit Havana/Baxia QR Session (executes official mini_login.htm + awsc/baxia + ynuf UMID)
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_QR_SESSION_START__ === 'function') {
      try {
        const nat = await window.__XIANBAO_QR_SESSION_START__({
          platform: cfg.id,
          url: cfg.webLoginUrl
        });
        if (nat && nat.ok && nat.codeContent) {
          let lgToken = nat.lgToken || nat.ck || '';
          try {
            const parsedUrl = new URL(nat.codeContent);
            lgToken = parsedUrl.searchParams.get('lgToken') || lgToken;
          } catch (_) {}
          const qrSvg = generateQrSvg(nat.codeContent, 216);
          return {
            ok: true,
            platform: cfg.id,
            label: cfg.label,
            t: String(nat.t || ''),
            ck: String(nat.ck || ''),
            lgToken: String(lgToken),
            codeContent: nat.codeContent,
            qrSvg,
            qrDataUrl: nat.qrDataUrl || '',
            oauthUrl: cfg.oauthUrl,
            cookies: nat.cookies || '',
            via: 'macos-havana-webview',
            live: true
          };
        }
      } catch (_) {}
    }

    // 2. Two-Step Havana Session Bootstrap (first fetch mini_login.htm / login.htm for _csrf_token, umidToken, hsiz, cookies)
    let cookies = '';
    let loginFormData = cfg.id === 'taobao'
      ? { hitRSA2048Gray: 'true', bizEntrance: 'taobao_pc', bizName: 'taobao', returnUrl: 'https://www.taobao.com/', lang: 'zh_CN' }
      : { appName: 'xianyu', appEntrance: 'web', bizParams: 'taobaoBizLoginFrom=goofish', mainPage: 'false', isMobile: 'false', lang: 'zh_CN', returnUrl: 'https://www.goofish.com/', fromSite: '77' };
    let umidToken = '';
    let pageTraceId = '';

    try {
      const initRes = await requestRemote({
        url: cfg.webLoginUrl,
        method: 'GET',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Referer': cfg.id === 'taobao' ? 'https://www.taobao.com/' : 'https://www.goofish.com/'
        }
      });
      cookies = mergeCookies('', initRes.setCookies);
      const traceMatch = String(initRes.text || '').match(/name="eagleeye-trace"\s+content="([^"]+)"/i);
      if (traceMatch) pageTraceId = traceMatch[1];
      const vdMatch = String(initRes.text || '').match(/window\.viewData\s*=\s*(\{[\s\S]*?\});/);
      if (vdMatch) {
        const vd = JSON.parse(vdMatch[1]);
        if (vd && vd.loginFormData && typeof vd.loginFormData === 'object') {
          loginFormData = Object.assign({}, loginFormData, vd.loginFormData);
        }
        if (vd && vd.umidToken) {
          umidToken = String(vd.umidToken);
        } else if (loginFormData.umidToken) {
          umidToken = String(loginFormData.umidToken);
        }
      }
    } catch (_) {}

    const genParams = new URLSearchParams();
    Object.entries(loginFormData).forEach(([k, v]) => {
      if (v !== undefined && v !== null) genParams.set(k, String(v));
    });
    genParams.set('umidToken', umidToken);
    genParams.set('umidTag', cfg.id === 'taobao' ? 'NOT_INIT' : 'SERVER');
    if (pageTraceId) genParams.set('pageTraceId', pageTraceId);

    const sep = cfg.qrGenerateUrl.includes('?') ? '&' : '?';
    const res = await requestRemote({
      url: `${cfg.qrGenerateUrl}${sep}${genParams.toString()}`,
      method: 'GET',
      headers: {
        'Referer': cfg.webLoginUrl,
        ...(cookies ? { 'Cookie': cookies } : {})
      }
    });

    const apiData = res.json && res.json.content && res.json.content.data;
    if (apiData && apiData.codeContent) {
      let lgToken = apiData.lgToken || apiData.ck || '';
      try {
        const parsedUrl = new URL(apiData.codeContent);
        lgToken = parsedUrl.searchParams.get('lgToken') || lgToken;
      } catch (_) {}
      cookies = mergeCookies(cookies, res.setCookies);
      const qrSvg = generateQrSvg(apiData.codeContent, 216);
      return {
        ok: true,
        platform: cfg.id,
        label: cfg.label,
        t: String(apiData.t),
        ck: String(apiData.ck),
        lgToken: String(lgToken),
        codeContent: apiData.codeContent,
        qrSvg,
        qrDataUrl: '',
        loginFormData,
        umidToken,
        pageTraceId,
        oauthUrl: cfg.oauthUrl,
        cookies,
        via: res.via,
        live: true
      };
    }

    return {
      ok: false,
      platform: cfg.id,
      label: cfg.label,
      error: res.error || '无法连接官方扫码网关，请检查网络连接',
      oauthUrl: cfg.oauthUrl,
      cookies: '',
      via: res.via || 'failed',
      live: false
    };
  }

  async function pollPlatformQr(session) {
    const cfg = PLATFORMS[session && session.platform === 'taobao' ? 'taobao' : 'xianyu'];

    // 1. Poll via Native WebKit Havana/Baxia QR Session (passively reads Havana state without competing requests)
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_QR_SESSION_POLL__ === 'function' && session && session.via === 'macos-havana-webview') {
      try {
        const nat = await window.__XIANBAO_QR_SESSION_POLL__({
          platform: cfg.id,
          t: String(session.t || ''),
          ck: String(session.ck || '')
        });
        if (nat && nat.ok) {
          let cookies = mergeCookies(session.cookies || '', nat.cookies ? [nat.cookies] : []);
          const data = nat.raw || {};
          const qrCodeStatus = nat.qrCodeStatus || data.qrCodeStatus || 'NEW';
          let codeContent = nat.codeContent || session.codeContent || '';
          let lgToken = nat.lgToken || session.lgToken || '';
          if (codeContent && codeContent !== session.codeContent) {
            try {
              const parsedUrl = new URL(codeContent);
              lgToken = parsedUrl.searchParams.get('lgToken') || lgToken;
            } catch (_) {}
          }
          const qrDataUrl = nat.qrDataUrl || session.qrDataUrl || '';
          const qrSvg = codeContent ? generateQrSvg(codeContent, 216) : (session.qrSvg || '');

          if (qrCodeStatus === 'CONFIRMED') {
            const asyncUrls = Array.isArray(data.asyncUrls) ? data.asyncUrls : [];
            for (const u of asyncUrls.slice(0, 5)) {
              const sub = await requestRemote({
                url: u,
                method: 'GET',
                headers: cookies ? { 'Cookie': cookies } : {}
              });
              cookies = mergeCookies(cookies, sub.setCookies);
            }
            const boot = await bootstrapMtopSession(cfg.id, cookies);
            cookies = boot.cookies;
            const profile = extractProfileFromCookies(cookies, cfg.id);
            let asyncUid = '';
            for (const u of asyncUrls) {
              const mUid = String(u).match(/[?&](?:unb|taobao_user_id|user_num_id|uid)=([^&#]+)/i);
              if (mUid && mUid[1]) {
                try { asyncUid = decodeURIComponent(mUid[1]); } catch (_) { asyncUid = mUid[1]; }
                break;
              }
            }
            const fallbackNick = nat.nick || data.nick || data.snsNick || data.loginId || '';
            const fallbackUid = nat.userId || data.userId || data.havanaId || asyncUid || '';
            if (fallbackNick && !profile.nick) profile.nick = String(fallbackNick);
            if (fallbackUid && !profile.userId) profile.userId = String(fallbackUid);
            return {
              ok: true,
              qrCodeStatus,
              codeContent,
              lgToken,
              qrDataUrl,
              qrSvg,
              cookies,
              profile,
              raw: data
            };
          }

          return {
            ok: true,
            qrCodeStatus,
            codeContent,
            lgToken,
            qrDataUrl,
            qrSvg,
            cookies,
            profile: extractProfileFromCookies(cookies, cfg.id),
            raw: data
          };
        }
      } catch (_) {}
    }

    // 2. Two-Step Havana Session HTTP Poll
    const formParams = new URLSearchParams();
    formParams.set('t', String(session.t || ''));
    formParams.set('ck', String(session.ck || ''));
    formParams.set('ua', '');
    const lfd = (session && session.loginFormData) || (cfg.id === 'taobao'
      ? { hitRSA2048Gray: 'true', bizEntrance: 'taobao_pc', bizName: 'taobao', returnUrl: 'https://www.taobao.com/', lang: 'zh_CN' }
      : { appName: 'xianyu', appEntrance: 'web', bizParams: 'taobaoBizLoginFrom=goofish', mainPage: 'false', isMobile: 'false', lang: 'zh_CN', returnUrl: 'https://www.goofish.com/', fromSite: '77' });
    Object.entries(lfd).forEach(([k, v]) => {
      if (v !== undefined && v !== null) formParams.set(k, String(v));
    });
    formParams.set('umidToken', String((session && session.umidToken) || lfd.umidToken || ''));
    formParams.set('umidTag', cfg.id === 'taobao' ? 'NOT_INIT' : 'SERVER');
    formParams.set('navlanguage', 'zh-CN');
    formParams.set('navUserAgent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');
    formParams.set('navPlatform', 'MacIntel');
    formParams.set('isIframe', 'false');
    formParams.set('documentReferer', '');
    formParams.set('defaultView', 'qrcode');
    if (session && session.pageTraceId) {
      formParams.set('pageTraceId', String(session.pageTraceId));
    }

    const res = await requestRemote({
      url: cfg.qrQueryUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Referer': cfg.webLoginUrl,
        ...(session.cookies ? { 'Cookie': session.cookies } : {})
      },
      body: formParams.toString()
    });

    let cookies = mergeCookies(session.cookies || '', res.setCookies);
    const data = (res.json && res.json.content && res.json.content.data) || {};
    const qrCodeStatus = data.qrCodeStatus || 'NEW';

    if (qrCodeStatus === 'CONFIRMED') {
      const asyncUrls = Array.isArray(data.asyncUrls) ? data.asyncUrls : [];
      for (const u of asyncUrls.slice(0, 5)) {
        const sub = await requestRemote({
          url: u,
          method: 'GET',
          headers: cookies ? { 'Cookie': cookies } : {}
        });
        cookies = mergeCookies(cookies, sub.setCookies);
      }
      const boot = await bootstrapMtopSession(cfg.id, cookies);
      cookies = boot.cookies;
      const profile = extractProfileFromCookies(cookies, cfg.id);
      if ((data.nick || data.snsNick || data.loginId) && !profile.nick) profile.nick = data.nick || data.snsNick || data.loginId;
      if ((data.userId || data.havanaId) && !profile.userId) profile.userId = String(data.userId || data.havanaId);
      return {
        ok: true,
        qrCodeStatus,
        cookies,
        profile,
        raw: data
      };
    }

    return {
      ok: true,
      qrCodeStatus,
      cookies,
      profile: extractProfileFromCookies(cookies, cfg.id),
      raw: data
    };
  }

  async function openNativeAuthWindow(platformId) {
    const cfg = PLATFORMS[platformId === 'taobao' ? 'taobao' : 'xianyu'];
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_OPEN_AUTH_WEBVIEW__ === 'function') {
      try {
        const authRes = await window.__XIANBAO_OPEN_AUTH_WEBVIEW__({
          platform: cfg.id,
          url: cfg.webLoginUrl
        });
        if (authRes && authRes.ok && authRes.cookies) {
          let cookies = String(authRes.cookies || '');
          if (!parseCookieString(cookies)._m_h5_tk) {
            const boot = await bootstrapMtopSession(cfg.id, cookies);
            cookies = mergeCookies(cookies, boot.cookies ? [boot.cookies] : []);
          }
          const profile = extractProfileFromCookies(cookies, cfg.id);
          if (authRes.nick && !profile.nick) profile.nick = authRes.nick;
          if (authRes.userId && !profile.userId) profile.userId = authRes.userId;
          return { ok: true, platform: cfg.id, cookies, profile };
        }
        return { ok: false, error: (authRes && authRes.error) || '已取消窗口登录' };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
    return { ok: false, unsupported: true, url: cfg.webLoginUrl };
  }

  async function harvestNativeCookies(platformId) {
    const cfg = PLATFORMS[platformId === 'taobao' ? 'taobao' : 'xianyu'];
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_HARVEST_COOKIES__ === 'function') {
      try {
        const nat = await window.__XIANBAO_HARVEST_COOKIES__({ platform: cfg.id });
        if (nat && nat.ok && nat.cookies) {
          let cookies = String(nat.cookies || '');
          const profile = extractProfileFromCookies(cookies, cfg.id);
          if (nat.nick && !profile.nick) profile.nick = String(nat.nick);
          if (nat.userId && !profile.userId) profile.userId = String(nat.userId);
          if (profile.hasSession && (profile.userId || profile.nick)) {
            if (!parseCookieString(cookies)._m_h5_tk) {
              const boot = await bootstrapMtopSession(cfg.id, cookies);
              cookies = mergeCookies(cookies, boot.cookies ? [boot.cookies] : []);
            }
            const updatedProfile = extractProfileFromCookies(cookies, cfg.id);
            if (!updatedProfile.nick && profile.nick) updatedProfile.nick = profile.nick;
            if (!updatedProfile.userId && profile.userId) updatedProfile.userId = profile.userId;
            return {
              ok: true,
              platform: cfg.id,
              cookies,
              profile: updatedProfile
            };
          }
        }
      } catch (err) {
        return { ok: false, platform: cfg.id, error: err.message };
      }
    }
    return { ok: false, platform: cfg.id };
  }

  // ============================================================================
  // 6. Real MTOP Token Bootstrap & Signed Gateway Calls
  // ============================================================================
  async function bootstrapMtopSession(platformId, existingCookies) {
    const cfg = PLATFORMS[platformId === 'taobao' ? 'taobao' : 'xianyu'];
    const t = String(Date.now());
    const url = `${cfg.mtopHost}/h5/${cfg.tokenBootstrapApi}/?jsv=2.7.2&appKey=${cfg.mtopAppKey}&t=${t}&sign=00000000000000000000000000000000&v=1.0&type=originaljson&dataType=json&data=%7B%7D`;
    const res = await requestRemote({
      url,
      method: 'GET',
      headers: {
        'Referer': cfg.id === 'taobao' ? 'https://main.m.taobao.com/' : 'https://www.goofish.com/',
        ...(existingCookies ? { 'Cookie': existingCookies } : {})
      }
    });
    const cookies = mergeCookies(existingCookies || '', res.setCookies);
    const map = parseCookieString(cookies);
    const mtopToken = map._m_h5_tk ? map._m_h5_tk.split('_')[0] : '';
    return {
      ok: Boolean(mtopToken),
      cookies,
      mtopToken,
      via: res.via
    };
  }

  async function callMtopApi(opts) {
    const cfg = PLATFORMS[opts.platform === 'taobao' ? 'taobao' : 'xianyu'];
    let cookies = String(opts.cookies || '');
    let map = parseCookieString(cookies);
    let mtopToken = map._m_h5_tk ? map._m_h5_tk.split('_')[0] : '';

    if (!mtopToken) {
      const boot = await bootstrapMtopSession(cfg.id, cookies);
      cookies = boot.cookies;
      mtopToken = boot.mtopToken;
    }

    const method = (opts.method || 'GET').toUpperCase();
    const t = String(Date.now());
    const dataStr = typeof opts.data === 'string' ? opts.data : JSON.stringify(opts.data || {});
    const sign = signMtop(mtopToken, t, cfg.mtopAppKey, dataStr);
    const version = opts.version || '1.0';
    const extraQuery = new URLSearchParams(opts.query || {}).toString();
    const baseQuery = `jsv=2.7.2&appKey=${cfg.mtopAppKey}&t=${t}&sign=${sign}&v=${version}&type=originaljson&dataType=json${extraQuery ? `&${extraQuery}` : ''}`;
    const url = method === 'POST'
      ? `${cfg.mtopHost}/h5/${opts.api}/${version}/?${baseQuery}`
      : `${cfg.mtopHost}/h5/${opts.api}/${version}/?${baseQuery}&data=${encodeURIComponent(dataStr)}`;

    const res = await requestRemote({
      url,
      method,
      headers: {
        'Referer': cfg.id === 'taobao' ? 'https://myseller.taobao.com/' : 'https://www.goofish.com/',
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(cookies ? { 'Cookie': cookies } : {})
      },
      ...(method === 'POST' ? { body: `data=${encodeURIComponent(dataStr)}` } : {})
    });

    cookies = mergeCookies(cookies, res.setCookies);
    const json = res.json || {};
    const ret = Array.isArray(json.ret) ? json.ret : [];
    const success = ret.some(r => String(r).startsWith('SUCCESS'));

    if (!success && !opts._retried && ret.some(r => /TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED|ILLEGAL_ACCESS/i.test(String(r)))) {
      const reBoot = await bootstrapMtopSession(cfg.id, cookies);
      if (reBoot.mtopToken) {
        return callMtopApi(Object.assign({}, opts, {
          cookies: reBoot.cookies,
          _retried: true
        }));
      }
    }

    return {
      ok: success,
      ret,
      data: json.data || {},
      cookies,
      mtopToken: parseCookieString(cookies)._m_h5_tk ? parseCookieString(cookies)._m_h5_tk.split('_')[0] : mtopToken,
      sign,
      timestamp: t
    };
  }

  // ============================================================================
  // 7. Full Shop Synchronization (Profile + Products + Orders)
  // ============================================================================
  function utf8ToBase64(str) {
    const s = String(str || '');
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(s, 'utf8').toString('base64');
    }
    try {
      return btoa(unescape(encodeURIComponent(s)));
    } catch (_) {
      return '';
    }
  }

  function formatEpochToIso(ms) {
    const num = Number(ms || 0);
    if (!num || num < 1000000000000) return '';
    const d = new Date(num);
    if (isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  const xianyuUid = value => String(value || '').replace(/@goofish$/i, '');

  function listingStock(...sources) {
    const asNumber = v => {
      if (typeof v !== 'number' && (typeof v !== 'string' || !/^\d+$/.test(v.trim()))) return null;
      const n = Number(v);
      return Number.isSafeInteger(n) && n >= 0 ? n : null;
    };
    const fields = ['sellableQuantity', 'availableQuantity', 'quantity', 'stockQuantity', 'stock', 'inventory', 'itemQuantity', 'totalQuantity', 'skuStock', 'skuQuantity'];
    for (const data of sources) {
      if (!data || typeof data !== 'object') continue;
      for (const k of fields) {
        const n = asNumber(data[k]);
        if (n !== null) return n;
      }
      const variants = data.skuList || data.skuInfoList;
      if (Array.isArray(variants) && variants.length) {
        const values = variants.map(s => fields.map(k => asNumber(s?.[k])).find(n => n !== null));
        if (values.every(v => v !== undefined)) return asNumber(values.reduce((a, b) => a + b, 0));
      }
    }
    return null;
  }

  const pddHosts = ['mobile.yangkeduo.com', 'mobile.pinduoduo.com'];
  const pddGoodsPath = /^\/goods(?:1|2)?\.html$/;
  const pddIdPaths = ['/mall_quality_assurance.html', '/duo_coupon_landing.html'];
  const listingItemId = /^\d{5,24}$/;

  function transferURLs(input) {
    const urls = String(input || '').match(/https?:\/\/[^\s<>"“”。，、！？【】]+/gi) || [];
    return urls.flatMap(raw => {
      try {
        const u = new URL(raw);
        if (!u.port && !u.username && !u.password && ['http:', 'https:'].includes(u.protocol)) return [u];
      } catch (_) {}
      return [];
    });
  }

  function transferSource(platform, input) {
    const value = String(input || '').trim();
    if (platform === 'pdd' && listingItemId.test(value)) {
      return { platform, itemId: value, url: 'https://mobile.yangkeduo.com/goods.html?goods_id=' + value };
    }
    for (const u of transferURLs(input)) {
      const source = listingFromURL(platform, u);
      if (source) return source;
    }
    return null;
  }

  function listingFromURL(platform, u) {
    if (u.protocol !== 'https:' && platform !== 'pdd') return null;
    const host = u.hostname;
    const path = u.pathname;
    let itemId, base;
    if (platform === 'taobao' && ['item.taobao.com', 'detail.tmall.com'].includes(host) && path === '/item.htm') {
      itemId = u.searchParams.get('id'); base = `https://${host}/item.htm?id=`;
    } else if (platform === 'pdd' && pddHosts.includes(host) && (pddGoodsPath.test(path) || pddIdPaths.includes(path))) {
      itemId = u.searchParams.get('goods_id'); base = `https://${host}/goods.html?goods_id=`;
    } else if (platform === 'alibaba' && host === 'detail.1688.com') {
      itemId = path.match(/^\/offer\/(\d+)\.html$/)?.[1]; base = 'https://detail.1688.com/offer/';
    } else if (platform === 'curio' && ['www.goofish.com', 'goofish.com'].includes(host) && /^\/item\/?$/.test(path)) {
      itemId = u.searchParams.get('id'); base = 'https://www.goofish.com/item?id=';
    }
    if (!itemId || !listingItemId.test(itemId)) return null;
    return { platform, itemId, url: base + itemId + (platform === 'alibaba' ? '.html' : '') };
  }

  function pddShareURL(input) {
    for (const u of transferURLs(input)) {
      if (pddHosts.includes(u.hostname) && pddGoodsPath.test(u.pathname)) {
        const token = u.searchParams.get('ps');
        if (token && /^[a-z0-9_-]{4,64}$/i.test(token)) return `https://${u.hostname}${u.pathname}?ps=${token}`;
      }
      if (u.hostname === 'p.pinduoduo.com' && /^\/[a-z0-9_-]{4,64}\/?$/i.test(u.pathname)) {
        return 'https://p.pinduoduo.com' + u.pathname.replace(/\/$/, '');
      }
    }
    return '';
  }

  function isPublicListingURL(url) {
    return ['taobao', 'pdd', 'alibaba', 'curio'].some(platform => transferSource(platform, url)?.url === url) ||
      Boolean(url && pddShareURL(url) === url);
  }

  function publicListingData(html) {
    const decode = value => String(value || '').replace(/&#(x[\da-f]+|\d+);|&(amp|quot|apos|lt|gt|nbsp);/gi, (all, number, named) => {
      if (named) return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }[named.toLowerCase()] || all;
      const n = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }).trim();
    const doc = String(html || '').slice(0, 3000000);
    const attrs = tag => Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
      m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
    const candidates = [];
    for (const m of doc.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (attrs(m[1]).type !== 'application/ld+json') continue;
      try {
        const root = JSON.parse(m[2]);
        for (const node of Array.isArray(root) ? root : root?.['@graph'] || [root]) {
          if (node && [node['@type']].flat().some(t => /(?:^|\/)Product$/i.test(t))) candidates.push(node);
        }
      } catch (_) {}
    }
    const og = Object.create(null);
    for (const m of doc.matchAll(/<meta\b[^>]*>/gi)) {
      const a = attrs(m[0]);
      if (a.property || a.name) og[a.property || a.name] = a.content;
    }
    if (candidates.length !== 1 && (candidates.length > 1 || og['og:type'] !== 'product')) return null;
    const item = candidates[0] || {};
    const title = decode(item.name || og['og:title']);
    if (!title || /^(淘宝网|天猫|拼多多|1688|闲鱼|访问验证|安全验证|登录)(?:\s*[-–—|].*)?$/i.test(title)) return null;
    const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
    const rawPic = [item.image].flat()[0];
    const img = String(rawPic?.url || rawPic || og['og:image'] || '').replace(/^\/\//, 'https://');
    const price = Number(offer?.price ?? offer?.lowPrice ?? og['product:price:amount']);
    return { title, description: decode(item.description || og['og:description']),
      picUrl: /^https:\/\//i.test(img) ? img : '', price: Number.isFinite(price) && price > 0 ? price : null };
  }

  async function collectTransferSource(platform, input) {
    let source = transferSource(platform, input);
    const get = url => requestRemote({ url, publicListing: true, headers: { Accept: 'text/html' } });
    if (!source && platform === 'pdd') {
      let link = pddShareURL(input);
      if (!link) return { ok: false, error: '请粘贴拼多多分享链接、带 goods_id 的详情网址，或直接输入数字商品编号。' };
      const seen = new Set();
      while (link && !seen.has(link) && seen.size < 3) {
        seen.add(link);
        const out = await get(link);
        if (![301, 302, 303, 307, 308].includes(out.status) || !out.location) break;
        let target;
        try { target = new URL(out.location, link).href; } catch (_) { break; }
        source = transferSource('pdd', target);
        if (source) break;
        link = pddShareURL(target);
      }
      if (!source) return { ok: false, error: '短链接没有返回商品编号，可能已失效或仅能在 App 打开。请在浏览器打开商品页，复制地址栏中带 goods_id= 的网址；也可以直接粘贴数字商品编号。' };
    }
    if (!source) return { ok: false, error: '请在来源平台打开分享链接，再复制带商品编号的完整详情网址' };
    const out = await get(source.url);
    const data = out.ok && publicListingData(out.text);
    if (!data) return { ok: false, source, error: platform === 'pdd'
      ? `已识别商品编号 ${source.itemId}，但拼多多没有返回可读取的原标题。可从原商品页复制标题继续。`
      : '来源平台未返回可读取的商品详情。淘宝可从已同步商品选取；也可从原详情页复制资料。' };
    return { ok: true, source: { ...source, ...data } };
  }

  function readXianyuIncomingMessages(conversations, ownId) {
    if (!ownId) return [];
    return conversations.flatMap(c => {
      const s = c?.singleChatUserConversation;
      const sc = s?.singleChatConversation || s;
      const ext = sc?.extension || s?.extension || {};
      const last = s?.lastMessage;
      const message = last?.message;
      const buyer = xianyuUid(ext.extUserId);
      const sender = xianyuUid(message?.senderId || message?.sender?.userId || message?.sender?.uid || (typeof message?.sender === 'string' ? message.sender : '') || message?.senderUid);
      const seller = xianyuUid(ext.itemSellerId || ownId);
      if (!sc?.cid || !buyer || sender !== buyer || sender === ownId || seller !== ownId) return [];
      let content = message.content || {};
      if (Number(content.contentType) === 101 && Number(content.custom?.type) === 1) {
        try {
          const decoded = typeof Buffer === 'undefined'
            ? new TextDecoder().decode(Uint8Array.from(atob(content.custom.data), c => c.charCodeAt(0)))
            : Buffer.from(content.custom.data, 'base64').toString('utf8');
          content = JSON.parse(decoded);
        } catch (_) { return []; }
      }
      if (Number(content.contentType) !== 1) return [];
      const text = typeof content.text === 'string' ? content.text : content.text?.text;
      const id = message.messageId || message.mid || message.uuid || message.msgId;
      const stamp = Number(message.createAt || last.createAt || 0);
      if (!id || typeof text !== 'string' || !text.trim() || !stamp) return [];
      return [{
        id: String(id), text, createdAt: stamp < 1e12 ? stamp * 1000 : stamp, buyerUserId: buyer,
        sellerUserId: ownId, sessionId: xianyuUid(sc.cid), xianyuItemId: String(message.extension?.itemId || ext.itemId || '')
      }];
    });
  }

  const imClients = new Map();
  const imListeners = new Set();
  function onImUpdate(listener) { imListeners.add(listener); return () => imListeners.delete(listener); }
  function getImClient(cookies, sellerId) {
    const map = parseCookieString(cookies), uid = xianyuUid(sellerId || map.unb);
    if (!Im || !uid || !cookies || typeof WebSocket === 'undefined') return null;
    const fingerprint = md5Hex(map.cookie2 || map.sgcookie || cookies);
    let entry = imClients.get(uid);
    if (entry && entry.fingerprint !== fingerprint) { entry.client.close(); imClients.delete(uid); entry = null; }
    if (!entry) {
      entry = { fingerprint, cookies, orderSeen: new Map(), orderCursor: 0, orderPollAt: 0 };
      const appKey = '444e9908a51d1cb236a27862abc769c9', deviceId = `${map.cna || 'xianbao001'}-${uid}`;
      entry.client = Im.createClient({ WebSocket, sellerId: uid, appKey, deviceId,
        onUpdate: event => { for (const listener of imListeners) { try { listener(event); } catch (_) {} } }, getToken: async () => {
        const token = await callMtopApi({ platform: 'xianyu', api: 'mtop.taobao.idlemessage.pc.login.token',
          version: '1.0', method: 'POST', data: { appKey, deviceId }, cookies: entry.cookies });
        entry.cookies = token.cookies || entry.cookies;
        return { ok: token.ok, accessToken: token.data?.accessToken, cookies: entry.cookies,
          authExpired: (token.ret || []).some(r => /SESSION_EXPIRED|LOGIN_EXPIRED|USER_NOT_LOGIN|SESSION_INVALID/i.test(String(r))) };
      } });
      imClients.set(uid, entry);
    } else entry.cookies = cookies;
    return entry;
  }

  async function readXianyuConversations(cookies, sellerId, options = {}) {
    const entry = getImClient(cookies, sellerId);
    if (!entry) return { ok: false, connected: false, orders: [], incomingMessages: [], reason: '聊天连接组件不可用' };
    await entry.client.ensureConnected();
    if (options.messagesOnly) entry.client.refreshHistory().catch(() => {});
    else if (!options.conversations) await entry.client.refreshHistory();
    const snap = entry.client.snapshot();
    const rawConvs = (options.conversations || snap.conversations).slice(); rawConvs._regUid = snap.ownerId;
    return { rawConvs, connected: snap.connected, updatedCookies: entry.cookies, incomingMessages: snap.incomingMessages,
      reason: snap.reason, authExpired: snap.authExpired, eventVersion: snap.eventVersion, diagnostics: snap.diagnostics,
      historyLimited: snap.historyLimited, retryAt: snap.historyRetryAt };
  }

  async function fetchXianyuImOrdersAndSessions(cookies, sellerId, options = {}) {
    const connection = await readXianyuConversations(cookies, sellerId, options);
    if (!connection.rawConvs) return connection;
    const { rawConvs, updatedCookies, accessToken, deviceId } = connection;

    if (sellerId && rawConvs._regUid && xianyuUid(sellerId) !== xianyuUid(rawConvs._regUid)) {
      return { ok: false, orders: [], refunds: [], incomingMessages: [], connected: false,
        regUid: xianyuUid(rawConvs._regUid), cookies: updatedCookies };
    }
    const incomingMessages = connection.incomingMessages || readXianyuIncomingMessages(rawConvs, rawConvs._regUid);
    if (options.messagesOnly) return {
      ok: connection.connected, connected: connection.connected,
      regUid: String(rawConvs._regUid || ''), incomingMessages, cookies: updatedCookies,
      reason: connection.reason, authExpired: connection.authExpired,
      historyLimited: connection.historyLimited, retryAt: connection.retryAt, eventVersion: connection.eventVersion, diagnostics: connection.diagnostics
    };
    const orders = [];
    const refunds = [];
    const seenOrders = new Set();
    const seenRefunds = new Set();

    let readErrors = 0;
    const candidateConvs = rawConvs.filter((c, idx) => {
      const s = c && c.singleChatUserConversation;
      const sc = (s && s.singleChatConversation) || s;
      if (!sc || !sc.cid) return false;
      const ext = sc.extension || (s && s.extension) || {};
      const lastMsg = (s && s.lastMessage && s.lastMessage.message) || {};
      const lastExt = lastMsg.extension || {};
      const userExt = (s && s.user_extension) || {};
      const hasOrderHint = Boolean(
        ext.orderId ||
        lastExt.orderId ||
        userExt.redReminder ||
        /DISPUTE|REFUND|C2C/i.test(String(lastExt.bizTag || ''))
      );
      return Boolean(options.conversations) || idx < 6 || hasOrderHint;
    });

    for (const c of candidateConvs.slice(0, 60)) {
      const s = c && c.singleChatUserConversation;
      const sc = (s && s.singleChatConversation) || s;
      if (!sc || !sc.cid) continue;
      const sessionId = String(sc.cid).replace(/@goofish$/i, '');
      const ext = sc.extension || (s && s.extension) || {};
      const lastMsg = (s.lastMessage && s.lastMessage.message) || {};
      const lastExt = lastMsg.extension || {};
      const userExt = (s && s.user_extension) || {};
      const itemId = String(ext.itemId || lastExt.itemId || '');
      if (!itemId || !sessionId) continue;

      try {
        const headInfoRes = await callMtopApi({
          platform: 'xianyu',
          api: 'mtop.idle.trade.pc.message.headinfo',
          version: '1.0',
          method: 'POST',
          data: { itemId, sessionId: Number(sessionId), sessionType: 1 },
          cookies: updatedCookies
        });
        const hData = (headInfoRes && headInfoRes.data) || {};
        const utArgs = (hData.commonData && hData.commonData.utArgs) || {};
        if (!headInfoRes.ok) { readErrors++; continue; }
        if (!utArgs.orderStatus) continue;
        const orderId = String(utArgs.orderId || ext.orderId || lastExt.orderId || '');
        if (!orderId || seenOrders.has(orderId)) continue;
        seenOrders.add(orderId);

        const peerUserId = String(ext.extUserId || utArgs.peerUserId || '');
        const itemSellerId = xianyuUid(ext.itemSellerId || utArgs.sellerUserId || '');
        if (!itemSellerId || itemSellerId !== xianyuUid(rawConvs._regUid || sellerId)) continue;
        let buyerNick = String(lastExt.reminderTitle || ext.PeerNick || '');
        if (/新消息|评价|补充凭证|已发货|关闭了订单/.test(buyerNick)) {
          buyerNick = '';
        }
        if (peerUserId) {
          try {
            const uRes = await callMtopApi({
              platform: 'xianyu',
              api: 'mtop.taobao.idlemessage.pc.user.query',
              version: '4.0',
              method: 'POST',
              data: { userId: Number(peerUserId) || peerUserId, type: 0, sessionId: String(sessionId), isOwner: false },
              cookies: updatedCookies
            });
            if (uRes && uRes.data && uRes.data.userInfo) {
              buyerNick = String(uRes.data.userInfo.fishNick || uRes.data.userInfo.tbNick || buyerNick);
            }
          } catch (_) {}
        }

        const rawStatus = String(utArgs.orderStatus || '');
        const statusName = String(utArgs.orderStatusName || '');
        const midData = (hData.middle && hData.middle.data) || {};
        const rightData = (hData.right && hData.right.data) || {};
        const btnList = Array.isArray(rightData.btnList) ? rightData.btnList : [];
        const tipsStr = String(midData.tips || '');
        const hasRefundSignal =
          ['8', '9', '10', '11', '12'].includes(rawStatus) ||
          /退款|售后|维权|小法庭/.test(statusName) ||
          /退款|售后|维权/.test(tipsStr) ||
          /退款|售后|维权/.test(String(userExt.redReminder || '')) ||
          /DISPUTE|REFUND/i.test(String(lastExt.bizTag || '')) ||
          btnList.some(b => /REFUND|DISPUTE/i.test(String(b && b.tradeAction || '')));

        let mappedStatus = 'shipped';
        if (hasRefundSignal) mappedStatus = 'refunding';
        else if (rawStatus === '1') mappedStatus = 'pending_pay';
        else if (rawStatus === '2') mappedStatus = 'pending_ship';
        else if (rawStatus === '3') mappedStatus = 'shipped';
        else if (rawStatus === '4' || rawStatus === '5') mappedStatus = 'completed';
        else if (rawStatus === '6' || rawStatus === '7' || rawStatus === '0') mappedStatus = 'closed';

        const priceNum = Number(String(midData.price || '0').replace(/[^\d.]/g, '') || 0);
        const resolvedBuyerNick = buyerNick || (peerUserId ? `闲鱼买家_${peerUserId.slice(-4)}` : '闲鱼买家');
        const latestNotice = String(lastExt.reminderContent || lastExt.detailNotice || '');
        let resolvedItemTitle = String(ext.itemTitle || lastExt.itemTitle || '');
        if (!resolvedItemTitle && hData.commonData && hData.commonData.itemPreInfo) {
          try {
            const preObj = typeof hData.commonData.itemPreInfo === 'string'
              ? JSON.parse(hData.commonData.itemPreInfo)
              : hData.commonData.itemPreInfo;
            if (preObj && preObj.title) resolvedItemTitle = String(preObj.title);
          } catch (_) {}
        }
        const convEpoch = Number(sc.createAt || (s && s.joinTime) || lastMsg.createAt || 0);
        const createdAt = formatEpochToIso(convEpoch);

        orders.push({
          platform: 'xianyu',
          orderNo: orderId,
          buyerNick: resolvedBuyerNick,
          buyerUserId: peerUserId,
          sellerUserId: itemSellerId,
          sessionId: String(sessionId),
          cid: String(sc.cid),
          amount: priceNum,
          quantity: 1,
          itemTitle: resolvedItemTitle,
          xianyuItemId: itemId,
          status: mappedStatus,
          rawOrderStatus: rawStatus,
          statusName,
          statusTips: tipsStr,
          latestNotice,
          createdAt
        });

        if (hasRefundSignal || rawStatus === '6' || /退款|售后|维权/.test(latestNotice)) {
          try {
            const refDetailRes = await callMtopApi({
              platform: 'xianyu',
              api: 'mtop.taobao.idle.refund.detail',
              version: '1.0',
              method: 'POST',
              data: { orderId, bizOrderId: orderId },
              cookies: updatedCookies
            });
            const rRoot = (refDetailRes && refDetailRes.data && refDetailRes.data.data) || (refDetailRes && refDetailRes.data) || {};
            const comps = Array.isArray(rRoot.components) ? rRoot.components : [];
            const refundInfoComp = comps.find(cp => cp && cp.render === 'refundInfo');
            const refundStatusComp = comps.find(cp => cp && cp.render === 'refundStatusInfo');
            const refundDescComp = comps.find(cp => cp && cp.render === 'refundDescribe');
            const progressComp = comps.find(cp => cp && cp.render === 'progressDetail');

            const rInfo = (refundInfoComp && refundInfoComp.data) || {};
            const rStatus = (refundStatusComp && refundStatusComp.data) || {};
            const rDesc = (refundDescComp && refundDescComp.data) || {};
            const rProg = (progressComp && progressComp.data) || {};
            const rawNodes = Array.isArray(rProg.progressNodeList) ? rProg.progressNodeList : [];
            const hasRealRefundData = Boolean(
              rRoot.refundId ||
              rInfo.refundId ||
              rRoot.disputeId ||
              rawNodes.length > 0 ||
              hasRefundSignal
            );
            const refundNo = String(rRoot.refundId || rInfo.refundId || (hasRealRefundData ? `RF-${orderId}` : ''));
            if (hasRealRefundData && refundNo && !seenRefunds.has(refundNo)) {
              seenRefunds.add(refundNo);
              let myClaim = '';
              if (Array.isArray(rDesc.subTitle)) {
                myClaim = rDesc.subTitle
                  .map(line => Array.isArray(line && line.data) ? line.data.map(seg => seg && seg.content || '').join('') : '')
                  .filter(Boolean)
                  .join(' ');
              }
              const progressNodes = rawNodes.map(nd => ({
                actionCode: nd.actionCode || 0,
                text: String(nd.text || ''),
                timeStr: String(nd.timeStr || ''),
                tips: Array.isArray(nd.tips)
                  ? nd.tips.map(t => String(t || '').replace(/&yen;/g, '¥'))
                  : [],
                proofImages: Array.isArray(nd.proofInfoList)
                  ? nd.proofInfoList.map(p => String((p && p.imageUrl) || '').replace(/^http:\/\//i, 'https://')).filter(Boolean)
                  : []
              }));

              refunds.push({
                platform: 'xianyu',
                refundNo,
                disputeId: String(rRoot.disputeId || ''),
                orderNo: orderId,
                xianyuItemId: String(rRoot.itemId || itemId),
                itemTitle: String((rInfo.itemInfo && rInfo.itemInfo.title) || resolvedItemTitle || ''),
                buyerNick: resolvedBuyerNick,
                buyerUserId: String(rRoot.peerUserId || peerUserId),
                sellerUserId: itemSellerId,
                sessionId: String(sessionId),
                cid: String(sc.cid),
                amount: Number(String(rInfo.refundAmount || priceNum || 0).replace(/[^\d.]/g, '') || priceNum || 0),
                reason: String(rInfo.refundReason || statusName || '买家申请退款'),
                refundType: String(rInfo.refundType || '退款'),
                applyTime: String(rInfo.refundApplyTime || createdAt || ''),
                statusTitle: String(rStatus.title || statusName || tipsStr || '售后处理中'),
                latestNotice,
                myClaim,
                progressNodes,
                refundClosed: rawStatus === '6' || /成功|完成|关闭|完结/.test(String(rStatus.title || statusName || '')),
                refundStatusCode: rRoot.refundStatus != null ? Number(rRoot.refundStatus) : 0
              });
            }
          } catch (_) {}
        }
      } catch (_) { readErrors++; }
    }

    return {
      ok: true,
      orders,
      refunds,
      incomingMessages,
      connected: Boolean(connection.connected),
      readErrors,
      authExpired: connection.authExpired,
      profileSessionId: incomingMessages[0]?.sessionId || orders[0]?.sessionId || '',
      regUid: String(rawConvs._regUid || ''),
      accessToken,
      deviceId,
      cookies: updatedCookies
    };
  }

  async function sendXianyuImMessages(cookies, order, messages) {
    const WsCtor = (typeof WebSocket !== 'undefined' && WebSocket) || (typeof global !== 'undefined' && global.WebSocket);
    const msgList = (Array.isArray(messages) ? messages : [messages])
      .map((m) => String(m || '').trim())
      .filter(Boolean);
    if (!WsCtor || !cookies || msgList.length === 0) return { ok: false, reason: '缺少聊天消息或连接上下文' };

    let sessionId = String((order && order.sessionId) || '').replace(/@goofish$/i, '');
    let buyerUserId = String((order && order.buyerUserId) || '');
    let sellerUserId = String((order && order.sellerUserId) || '');

    if (!sessionId || !buyerUserId) {
      const synced = await fetchXianyuImOrdersAndSessions(cookies, sellerUserId);
      if (synced && Array.isArray(synced.orders)) {
        const found = synced.orders.find((o) =>
          order?.orderNo && String(o.orderNo) === String(order.orderNo)
        );
        if (found) {
          sessionId = found.sessionId || sessionId;
          buyerUserId = found.buyerUserId || buyerUserId;
          sellerUserId = found.sellerUserId || sellerUserId;
        }
      }
    }

    if (!sessionId || !buyerUserId) {
      return { ok: false, reason: '未匹配到买家会话 sessionId' };
    }

    const entry = getImClient(cookies, sellerUserId);
    if (!entry) return { ok: false, retryable: true, reason: '缺少聊天连接组件' };
    const connection = await entry.client.ensureConnected();
    if (!connection.connected || connection.ownerId !== xianyuUid(sellerUserId)) return {
      ok: false, retryable: !connection.authExpired && !connection.ownerId,
      reason: connection.reason || '聊天连接尚未完成' };
    const sentResults = [];
    for (const text of msgList) {
      const uuid = typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const n = Math.floor(Math.random() * 16); return (c === 'x' ? n : (n & 3) | 8).toString(16);
        });
      try {
        const res = await entry.client.rpc('/r/MessageSend/sendByReceiverScope', [{
          uuid: `-${Date.now()}${uuid}`, cid: `${sessionId}@goofish`, conversationType: 1,
          content: { contentType: 101, custom: { type: 1, data: utf8ToBase64(JSON.stringify({ contentType: 1, text: { text } })) } },
          redPointPolicy: 0, extension: { extJson: '{}' }, ctx: { appVersion: '1.0', platform: 'web' }, mtags: {}, msgReadStatusSetting: 1
        }, { actualReceivers: [`${buyerUserId}@goofish`, `${connection.ownerId}@goofish`] }]);
        const result = { code: Number(res.code), body: res.body }; sentResults.push(result);
        if (result.code !== 200 || !result.body?.messageId) {
          const detail = String(result.body?.reason || result.body?.code || '平台未返回消息编号').slice(0, 160);
          const blocked = /不当信息|违规|违禁|敏感|禁止发送|内容.*拒绝|内容.*限制/.test(detail);
          return { ok: false, sentCount: sentResults.filter(r => r.code === 200 && r.body?.messageId).length,
            results: sentResults, blocked, retryable: !blocked && result.code === 429,
            uncertain: result.code >= 500 || (result.code === 200 && !result.body?.messageId), reason: `聊天发送失败（${result.code}）：${detail}` };
        }
      } catch (error) { return { ok: false, results: sentResults, uncertain: Boolean(error.submitted),
        retryable: !error.submitted, reason: error.submitted ? '回复已提交，但未收到平台确认' : '消息连接中断，尚未发送回复' }; }
    }
    return { ok: true, sentCount: sentResults.length, results: sentResults };
  }

  async function fetchShopMessages(shop) {
    if (!shop?.cookies || shop.platform === 'taobao') return { imConnected: false, incomingMessages: [], reason: '缺少闲鱼店铺授权' };
    const result = await fetchXianyuImOrdersAndSessions(shop.cookies, shop.sellerId, { messagesOnly: true });
    const owner = xianyuUid(result.regUid);
    const matches = Boolean(owner && owner === xianyuUid(shop.sellerId));
    return { imConnected: Boolean(result.connected && matches), authenticatedUserId: owner,
      cookies: matches ? result.cookies : shop.cookies, incomingMessages: matches ? result.incomingMessages || [] : [],
      authorizationVerified: matches ? true : undefined, authExpired: Boolean(result.authExpired),
      eventVersion: result.eventVersion || 0, diagnostics: result.diagnostics, historyLimited: Boolean(result.historyLimited), retryAt: result.retryAt || 0,
      reason: owner && !matches ? '聊天账号与店铺不一致，请更新授权' : result.reason || (matches ? '' : '聊天未连接，正在重试') };
  }

  async function fetchShopOrders(shop) {
    if (!shop?.cookies || shop.platform === 'taobao') return fetchShopRemoteData(shop);
    const entry = getImClient(shop.cookies, shop.sellerId);
    if (!entry) return { remoteOrders: [], remoteRefunds: [] };
    await entry.client.ensureConnected();
    const snap = entry.client.snapshot(), owner = snap.ownerId;
    const matches = owner === xianyuUid(shop.sellerId);
    const out = { authenticatedUserId: owner, imConnected: snap.connected && matches, cookies: entry.cookies,
      remoteProfile: { sellerId: shop.sellerId, authorizationVerified: matches ? true : undefined,
        authorizationMismatch: Boolean(owner && !matches), authorizationExpired: snap.authExpired }, remoteOrders: [], remoteRefunds: [] };
    if (!matches || !snap.connected || entry.orderBusy) return out;
    // New pushes refresh their affected rooms immediately. Periodic checks recover missed status changes.
    const changes = snap.changed.filter(c => c.version > (entry.orderSeen.get(xianyuUid(c.conversation.singleChatUserConversation.singleChatConversation.cid)) || 0))
      .sort((a, b) => (b.source === 'push') - (a.source === 'push') || b.version - a.version).slice(0, 8);
    let rooms = changes.map(c => c.conversation);
    if (!rooms.length && Date.now() - entry.orderPollAt < 60000) return out;
    if (!rooms.length && snap.conversations.length) {
      rooms = Array.from({ length: Math.min(8, snap.conversations.length) }, (_, i) => snap.conversations[(entry.orderCursor + i) % snap.conversations.length]);
      entry.orderCursor = (entry.orderCursor + rooms.length) % snap.conversations.length;
    }
    if (!rooms.length) return out;
    entry.orderBusy = true;
    try {
      const result = await fetchXianyuImOrdersAndSessions(entry.cookies, shop.sellerId, { conversations: rooms });
      if (!result.readErrors) for (const change of changes) entry.orderSeen.set(xianyuUid(change.conversation.singleChatUserConversation.singleChatConversation.cid), change.version);
      entry.orderPollAt = Date.now();
      return { ...out, cookies: result.cookies || out.cookies, remoteOrders: result.orders || [], remoteRefunds: result.refunds || [] };
    } finally { entry.orderBusy = false; }
  }

  function pruneImConnections(shops) {
    const active = new Set((shops || []).filter(s => s.platform !== 'taobao' && s.cookies).map(s => xianyuUid(s.sellerId)));
    for (const [key, entry] of imClients) if (!active.has(key)) { entry.client.close(); imClients.delete(key); }
  }

  function closeImConnections() { for (const entry of imClients.values()) entry.client.close(); imClients.clear(); }

  const stockProbe = new Map();

  async function fetchShopRemoteData(shop) {
    const platform = shop && shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    let cookies = String((shop && shop.cookies) || '');

    if (!cookies) {
      const harvested = await harvestNativeCookies(platform);
      if (harvested && harvested.ok && harvested.cookies) {
        cookies = harvested.cookies;
      }
    }

    let boot = { ok: true, cookies, mtopToken: extractProfileFromCookies(cookies, platform).mtopToken };
    if (!boot.mtopToken) {
      boot = await bootstrapMtopSession(platform, cookies);
      cookies = boot.cookies;
    }

    const cookieProfile = extractProfileFromCookies(cookies, platform);
    const shopIntendedUid = String(
      (shop && shop.sellerId && /^\d+$/.test(String(shop.sellerId)) ? shop.sellerId : '') ||
      (shop && shop.memberId && /^\d+$/.test(String(shop.memberId)) ? shop.memberId : '') ||
      ''
    );
    const initialUid = String(
      shopIntendedUid ||
      cookieProfile.userId ||
      ''
    );

    let headRes = { ok: false, data: {}, ret: [] };
    let selfHeadUid = '';
    let selfHeadNick = '';
    let fixedSelfCookies = cookies;
    if (platform === 'xianyu') {
      const selfHead = await callMtopApi({
        platform,
        api: 'mtop.idle.web.user.page.head',
        version: '1.0',
        method: 'POST',
        data: { self: true },
        cookies
      });
      if (selfHead.ok) {
        cookies = selfHead.cookies || cookies;
        const selfBase = (selfHead.data && selfHead.data.module && selfHead.data.module.base) || {};
        selfHeadUid = xianyuUid(selfHead.data?.baseInfo?.kcUserId || selfHead.data?.baseInfo?.userId || selfBase.kcUserId || selfBase.userId);
        selfHeadNick = String(selfBase.displayName || '');
        fixedSelfCookies = cookies;
        if (selfHeadUid && (!shopIntendedUid || shopIntendedUid === selfHeadUid)) {
          headRes = selfHead;
        }
      }
      if (!headRes.ok && initialUid) {
        headRes = await callMtopApi({
          platform,
          api: 'mtop.idle.web.user.page.head',
          version: '1.0',
          method: 'POST',
          data: { self: false, userId: initialUid },
          cookies
        });
        cookies = headRes.cookies || cookies;
        const base = headRes.data?.module?.base;
        if (xianyuUid(headRes.data?.baseInfo?.kcUserId || headRes.data?.baseInfo?.userId || base?.kcUserId || base?.userId) !== initialUid) {
          headRes = { ok: false, data: {}, ret: [] };
        }
      }
    }

    const profileApi = platform === 'taobao'
      ? 'mtop.user.getusersimple'
      : 'mtop.idle.web.user.page.nav';
    const profileRes = (platform === 'xianyu' && headRes.ok)
      ? headRes
      : await callMtopApi({
          platform,
          api: profileApi,
          version: '1.0',
          method: 'POST',
          data: {},
          cookies
        });
    cookies = profileRes.cookies || cookies;

    const headModule = (headRes.ok && headRes.data && headRes.data.module) || {};
    const headBase = headModule.base || {};
    const headShop = headModule.shop || {};
    const headTabs = headModule.tabs || {};
    const headSocial = headModule.social || {};
    const profileData = profileRes.ok && profileRes !== headRes ? profileRes.data || {} : {};
    const navBase = profileData.module?.base || profileData.baseInfo || {};
    const pickText = (...values) => values
      .filter(value => typeof value === 'string').map(value => value.trim()).find(Boolean) || '';
    const responseUid = xianyuUid(navBase.kcUserId || navBase.userId || profileData.kcUserId || profileData.userId || profileData.userNumId);
    let profileOwnerMatches = Boolean(profileRes.ok && profileRes !== headRes &&
      (responseUid ? !initialUid || responseUid === initialUid : initialUid && selfHeadUid === initialUid));
    let resolvedAccountNick = pickText(
      selfHeadUid && (!initialUid || selfHeadUid === initialUid) ? headBase.userNick : '',
      profileOwnerMatches ? navBase.userNick : '', profileOwnerMatches ? profileData.userNick : '', shop?.accountNick,
      initialUid && cookieProfile.userId !== initialUid ? '' : cookieProfile.nick
    );
    const resolvedUserId =
      String(
        shopIntendedUid ||
        selfHeadUid ||
        headBase.kcUserId ||
        headBase.userId ||
        (profileOwnerMatches && responseUid) ||
        cookieProfile.userId ||
        (shop && shop.sellerId) ||
        ''
      );
    const accountValues = [resolvedAccountNick, resolvedUserId, shop?.memberId].filter(Boolean).map(v => String(v).toLowerCase());
    const publicName = (...names) => pickText(...names.filter(name => typeof name === 'string' &&
      !accountValues.includes(name.trim().toLowerCase()) &&
      (platform !== 'xianyu' || !/^xy\d+$/i.test(name.trim()))));
    let platformShopName = publicName(
      headShop.shopName, headShop.shopTitle,
      profileOwnerMatches && navBase.shopName, profileOwnerMatches && profileData.shopName, profileOwnerMatches && profileData.shopTitle
    );
    let platformNickname = publicName(
      headBase.displayName, headBase.fishNick,
      profileOwnerMatches && navBase.fishNick, profileOwnerMatches && navBase.displayName,
      profileOwnerMatches && profileData.fishNick, profileOwnerMatches && profileData.displayName
    );
    const resolvedAvatar = String(
      (headBase.avatar && headBase.avatar.avatar) ||
      (profileOwnerMatches && navBase.avatar) ||
      (shop && shop.avatar) ||
      ''
    ).replace(/^http:\/\//i, 'https://');
    const resolvedLocation = String(headBase.ipLocation || (shop && shop.ipLocation) || '');
    const resolvedLevel = String(headShop.level || (shop && shop.shopLevel) || '');
    const resolvedCredit = String(
      (Array.isArray(headBase.ylzTags) && headBase.ylzTags[0] && headBase.ylzTags[0].text) ||
      (headShop.Tip && headShop.Tip.title) ||
      (shop && shop.creditText) ||
      ''
    );
    const resolvedOnSaleCount = (headTabs.item && headTabs.item.number != null)
      ? Number(headTabs.item.number)
      : 0;
    const resolvedFans = String(headSocial.fans || '');

    const itemApi = platform === 'taobao'
      ? 'mtop.taobao.sell.pc.manage.async'
      : 'mtop.idle.web.xyh.item.list';
    const itemsRes = await callMtopApi({
      platform,
      api: itemApi,
      version: '1.0',
      method: 'POST',
      data: { needGroupInfo: true, pageNumber: 1, pageSize: 20, userId: resolvedUserId },
      cookies
    });
    cookies = itemsRes.cookies;

    const catalog = data => [data?.cardList, data?.itemList, data?.items].find(Array.isArray);
    let catalogData = itemsRes.data;
    let catalogOk = itemsRes.ok && Boolean(catalog(catalogData));
    const primaryCardList = catalogOk ? [...catalog(catalogData)] : [];
    const nextPage = data => [true, 'true', 1, '1'].includes(data?.nextPage ?? data?.hasMore);
    for (let page = 2; catalogOk && nextPage(catalogData) && page <= 20; page++) {
      const next = await callMtopApi({
        platform,
        api: itemApi,
        version: '1.0',
        method: 'POST',
        data: { needGroupInfo: false, pageNumber: page, pageSize: 20, userId: resolvedUserId,
          nextPageModel: catalogData.nextPageModel, nextPageNum: catalogData.nextPageNum },
        cookies
      });
      cookies = next.cookies || cookies;
      catalogData = next.data;
      catalogOk = next.ok && Boolean(catalog(catalogData));
      if (catalogOk) primaryCardList.push(...catalog(catalogData));
    }
    const remoteItemsComplete = platform === 'xianyu' && catalogOk &&
      [false, 'false', 0, '0'].includes(catalogData.nextPage ?? catalogData.hasMore);

    // The Xianyu bought list contains purchases, not orders placed with this seller.
    let ordersRes = { data: {} };
    if (platform === 'taobao') {
      ordersRes = await callMtopApi({
        platform, api: 'mtop.taobao.order.queriesoldlist', method: 'POST',
        data: { pageNumber: 1, pageSize: 20, orderStatus: 'ALL' }, cookies
      });
      cookies = ordersRes.cookies || cookies;
    }

    let imOrdersRes = { ok: false, orders: [] };
    if (platform === 'xianyu') {
      try {
        imOrdersRes = await fetchXianyuImOrdersAndSessions(cookies, selfHeadUid || resolvedUserId);
        cookies = imOrdersRes.cookies || cookies;
        if (!selfHeadUid && imOrdersRes.regUid) {
          selfHeadUid = String(imOrdersRes.regUid);
          fixedSelfCookies = cookies;
        }
      } catch (_) {}
    }

    const profileUid = resolvedUserId || xianyuUid(imOrdersRes.regUid);
    const authenticatedUid = xianyuUid(imOrdersRes.regUid) || selfHeadUid;
    const authorizationMismatch = Boolean(initialUid && authenticatedUid && initialUid !== authenticatedUid);
    // A login cookie's unb field is not proof of the session owner. A nameless-ID
    // navigation response is usable only after the authenticated owner is verified.
    if (!profileOwnerMatches && !responseUid && profileRes.ok && profileRes !== headRes &&
        profileUid && authenticatedUid === profileUid) {
      profileOwnerMatches = true;
      platformShopName = publicName(navBase.shopName, profileData.shopName, profileData.shopTitle);
      platformNickname = publicName(navBase.fishNick, navBase.displayName, profileData.fishNick, profileData.displayName);
      resolvedAccountNick = pickText(navBase.userNick, profileData.userNick, resolvedAccountNick);
    }
    if (platform === 'xianyu' && !platformNickname &&
        profileUid && imOrdersRes.profileSessionId && xianyuUid(imOrdersRes.regUid) === profileUid) {
      const owner = await callMtopApi({
        platform, api: 'mtop.taobao.idlemessage.pc.user.query', version: '4.0', method: 'POST',
        data: { userId: Number(profileUid), type: 0, sessionId: imOrdersRes.profileSessionId, isOwner: true }, cookies
      });
      cookies = owner.cookies || cookies;
      const info = owner.ok ? owner.data?.userInfo : null;
      const returnedUid = xianyuUid(info?.userId || info?.uid);
      if (returnedUid === profileUid) {
        platformNickname = publicName(info?.fishNick, info?.displayName);
      }
    }

    const refundRes = authorizationMismatch ? { data: {}, cookies } : await callMtopApi({
      platform,
      api: platform === 'taobao' ? 'mtop.taobao.refund.list.get' : 'mtop.idle.trade.refund.list',
      version: '1.0',
      data: { pageNumber: 1, pageSize: 30 },
      cookies
    });
    cookies = refundRes.cookies;

    let officialPolishState;
    if (platform === 'xianyu' && authenticatedUid && authenticatedUid === profileUid && !authorizationMismatch) {
      const official = await readOfficialPolishState({ ...shop, sellerId: profileUid, cookies }, authenticatedUid);
      if (official.ok) { officialPolishState = official.state; cookies = official.cookies || cookies; }
    }

    const remoteProfile = {
      platform,
      nick: platformShopName || platformNickname,
      platformShopName,
      platformNickname,
      identityVerified: Boolean(platformShopName || platformNickname),
      identityUid: platformShopName || platformNickname ? profileUid : '',
      authorizationMismatch,
      officialPolishState,
      authorizationVerified: platform === 'taobao' ? (profileOwnerMatches ? true : undefined)
        : profileUid && authenticatedUid === profileUid ? true : undefined,
      authorizationExpired: Boolean(imOrdersRes.authExpired),
      accountNick: resolvedAccountNick,
      memberId: resolvedAccountNick || profileUid,
      sellerId: profileUid,
      avatar: resolvedAvatar,
      ipLocation: resolvedLocation,
      shopLevel: resolvedLevel,
      creditText: resolvedCredit,
      onSaleCount: resolvedOnSaleCount,
      fansCount: resolvedFans,
      mtopToken: profileRes.mtopToken || cookieProfile.mtopToken || boot.mtopToken || '',
      mtopSigned: Boolean(profileRes.sign),
      lastSign: profileRes.sign || '',
      gatewayRet: profileRes.ret && profileRes.ret[0] ? profileRes.ret[0] : (boot.ok ? 'MTOP_TOKEN_READY' : 'LOCAL_SYNC')
    };

    const remoteItems = [];
    const seenItemIds = new Set();
    for (const it of primaryCardList) {
      const d = it.cardData || it;
      if (!d) continue;
      const detailParams = d.detailParams || {};
      const priceInfo = d.priceInfo || {};
      const picInfo = d.picInfo || {};
      const itemId = String(d.itemId || d.id || detailParams.itemId || d.aucNumId || '');
      if (itemId && !seenItemIds.has(itemId)) {
        seenItemIds.add(itemId);
        const rawPrice = priceInfo.price != null
          ? priceInfo.price
          : (detailParams.soldPrice != null ? detailParams.soldPrice : (d.price != null ? d.price : (d.SoldPrice || 0)));
        const parsedPrice = Number(String(rawPrice).replace(/[^\d.]/g, '') || 0);
        const labelUt = (d.itemLabelDataVO && d.itemLabelDataVO.serviceUtParams) || {};
        const rawOriPrice = labelUt.oriPrice || d.originalPrice || 0;
        const parsedOriginalPrice = Number(String(rawOriPrice).replace(/[^\d.]/g, '') || 0);
        const tags = [];
        if (Array.isArray(d.itemLabelExtList)) {
          for (const lbl of d.itemLabelExtList) {
            if (lbl && lbl.text && !lbl.text.startsWith('¥')) tags.push(String(lbl.text));
          }
        }
        const wantText = String(labelUt.want || '');
        const wantMatch = wantText.match(/(\d+)/);
        const wantCnt = wantMatch ? Number(wantMatch[1]) : 0;
        const picUrl = String(picInfo.picUrl || detailParams.picUrl || d.picUrl || '').replace(/^http:\/\//i, 'https://');
        const itemStatus = d.itemStatus != null ? Number(d.itemStatus) : 0;
        remoteItems.push({
          platform,
          xianyuItemId: itemId,
          title: String(d.title || d.itemTitle || detailParams.title || ''),
          price: parsedPrice,
          originalPrice: parsedOriginalPrice,
          stock: listingStock(d, d.itemPriceDTO, d.itemStockDTO, detailParams, detailParams.itemStockDTO),
          sales: Number(d.soldCount || d.totalSoldQuantity || wantCnt || 0),
          wantCnt,
          browseCnt: 0,
          picUrl,
          categoryId: String(d.categoryId || ''),
          tags,
          desc: String(d.title || detailParams.title || ''),
          online: itemStatus === 0
        });
      }
    }

    const missingStock = remoteItems.filter(it => it.stock === null);
    if (platform === 'xianyu' && missingStock.length && resolvedUserId) {
      const auth = extractProfileFromCookies(cookies, platform);
      const authKey = md5Hex(auth.cookieMap.cookie2 || auth.cookieMap.sgcookie || '');
      const cursor = stockProbe.get(resolvedUserId) || { offset: 0 };
      const blocked = cursor.authKey === authKey && Date.now() < (cursor.until || 0);
      let reason = auth.userId && auth.userId !== resolvedUserId ? '库存授权账号不匹配'
        : blocked ? cursor.reason : '平台未返回库存';
      if (!blocked && auth.hasSession && auth.userId === resolvedUserId) {
        for (let n = 0; n < Math.min(8, missingStock.length); n++) {
          const item = missingStock[(cursor.offset + n) % missingStock.length];
          const detail = await callMtopApi({
            platform, api: 'mtop.idle.pc.idleitem.editDetail', version: '1.0', method: 'POST',
            data: { itemId: item.xianyuItemId }, cookies,
            query: { accountSite: 'xianyu', sessionOption: 'AutoLoginOnly' }
          });
          const data = detail.data;
          if (detail.ok && String(data.itemId || '') === item.xianyuItemId) {
            item.stock = listingStock(data.itemStockDTO, data.itemPriceDTO, data);
            if (data.itemTextDTO?.desc) item.desc = String(data.itemTextDTO.desc);
          }
          if (!detail.ok && /SESSION_EXPIRED|USER_VALIDATE|RGV|LOGIN/i.test((detail.ret || []).join(' '))) {
            reason = '库存接口要求更新店铺授权';
            Object.assign(cursor, { authKey, until: Date.now() + 60000, reason });
            break;
          }
        }
        cursor.offset = (cursor.offset + 8) % missingStock.length;
        stockProbe.set(resolvedUserId, cursor);
      }
      for (const item of missingStock) if (item.stock === null) item.stockSyncError = reason;
    }

    const itemTitleById = new Map();
    for (const it of remoteItems) {
      if (it.xianyuItemId && it.title) {
        itemTitleById.set(String(it.xianyuItemId), String(it.title));
      }
    }

    const remoteOrders = [];
    const seenOrderNos = new Set();
    const sameImAccount = !shopIntendedUid || xianyuUid(imOrdersRes.regUid) === shopIntendedUid;
    if (sameImAccount && Array.isArray(imOrdersRes.orders)) {
      for (const imOrd of imOrdersRes.orders) {
        if (!imOrd || !imOrd.orderNo || seenOrderNos.has(String(imOrd.orderNo))) continue;
        seenOrderNos.add(String(imOrd.orderNo));
        if (!imOrd.itemTitle && imOrd.xianyuItemId && itemTitleById.has(String(imOrd.xianyuItemId))) {
          imOrd.itemTitle = itemTitleById.get(String(imOrd.xianyuItemId));
        }
        remoteOrders.push(imOrd);
      }
    }

    const rawOrderList = (ordersRes.data && (ordersRes.data.cardList || ordersRes.data.orderList || ordersRes.data.orders)) || [];
    for (const od of rawOrderList) {
      const d = od.cardData || od;
      if (d && (d.orderId || d.bizOrderId || d.orderNo)) {
        const orderNoStr = String(d.orderId || d.bizOrderId || d.orderNo);
        if (seenOrderNos.has(orderNoStr)) continue;
        seenOrderNos.add(orderNoStr);
        const rawStatus = String(d.orderStatus || d.status || d.statusCode || '').toUpperCase();
        const isPending =
          rawStatus.includes('PAID') ||
          rawStatus.includes('WAIT_SELLER_SEND') ||
          rawStatus === '2' ||
          rawStatus === '20';
        remoteOrders.push({
          platform,
          orderNo: orderNoStr,
          buyerNick: String(d.buyerNick || d.peerNick || (d.buyer && d.buyer.nick) || ''),
          amount: Number(d.actualFee || d.totalFee || d.amount || 0),
          quantity: Number(d.buyAmount || d.quantity || 1),
          itemTitle: String(d.itemTitle || (d.item && d.item.title) || ''),
          xianyuItemId: String(d.itemId || (d.item && d.item.itemId) || ''),
          status: isPending ? 'pending_ship' : 'shipped'
        });
      }
    }

    const remoteRefunds = [];
    const seenRefundNos = new Set();
    if (sameImAccount && Array.isArray(imOrdersRes.refunds)) {
      for (const imRf of imOrdersRes.refunds) {
        if (!imRf || !imRf.refundNo || seenRefundNos.has(String(imRf.refundNo))) continue;
        seenRefundNos.add(String(imRf.refundNo));
        if (!imRf.itemTitle && imRf.xianyuItemId && itemTitleById.has(String(imRf.xianyuItemId))) {
          imRf.itemTitle = itemTitleById.get(String(imRf.xianyuItemId));
        }
        remoteRefunds.push(imRf);
      }
    }
    const rawRefundList = (refundRes.data && (refundRes.data.cardList || refundRes.data.refundList || refundRes.data.list)) || [];
    for (const rf of rawRefundList) {
      const d = rf.cardData || rf;
      if (d && (d.refundId || d.disputeId || d.refundNo)) {
        const rNo = String(d.refundId || d.disputeId || d.refundNo);
        if (seenRefundNos.has(rNo)) continue;
        seenRefundNos.add(rNo);
        remoteRefunds.push({
          refundNo: rNo,
          orderNo: String(d.orderId || d.bizOrderId || d.orderNo || ''),
          buyerNick: String(d.buyerNick || ''),
          amount: Number(d.refundFee || d.amount || 0),
          reason: String(d.reason || d.applyReason || '买家申请退款')
        });
      }
    }

    // Optional Open-API synchronization if merchant configured appKey & appSecret
    if (shop && shop.appKey && shop.appSecret) {
      const ts = Math.floor(Date.now() / 1000);
      const bodyObj = { page_no: 1, page_size: 50 };
      const bodyJson = JSON.stringify(bodyObj);
      const sign = signOpenPlatform(shop.appKey, shop.appSecret, bodyJson, ts);
      const prodApiRes = await requestRemote({
        url: `https://api.goofish.pro/api/open/product/list?appid=${encodeURIComponent(shop.appKey)}&timestamp=${ts}&sign=${sign}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson
      });
      if (prodApiRes.json && prodApiRes.json.data && Array.isArray(prodApiRes.json.data.list)) {
        for (const p of prodApiRes.json.data.list) {
          const listingId = String(p.item_id || p.xianyu_item_id || '');
          if (!listingId) continue;
          const stock = listingStock(p);
          const existing = remoteItems.find(item => item.xianyuItemId === listingId);
          if (existing) {
            if (existing.stock === null && stock !== null) existing.stock = stock;
            continue;
          }
          remoteItems.push({
            platform,
            xianyuItemId: listingId,
            title: String(p.title || ''),
            price: Number(p.price ? p.price / 100 : 0),
            stock,
            sales: Number(p.sales || 0)
          });
        }
      }

      const ordApiRes = await requestRemote({
        url: `https://api.goofish.pro/api/open/order/list?appid=${encodeURIComponent(shop.appKey)}&timestamp=${ts}&sign=${sign}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson
      });
      if (ordApiRes.json && ordApiRes.json.data && Array.isArray(ordApiRes.json.data.list)) {
        for (const o of ordApiRes.json.data.list) {
          remoteOrders.push({
            platform,
            orderNo: String(o.order_no || ''),
            buyerNick: String(o.buyer_nick || ''),
            amount: Number(o.pay_amount ? o.pay_amount / 100 : 0),
            quantity: Number(o.buy_amount || 1),
            itemTitle: String(o.product_title || ''),
            xianyuItemId: String(o.product_id || ''),
            status: o.order_status === 20 ? 'pending_ship' : 'shipped'
          });
        }
      }

      const refApiRes = await requestRemote({
        url: `https://api.goofish.pro/api/open/refund/list?appid=${encodeURIComponent(shop.appKey)}&timestamp=${ts}&sign=${sign}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson
      });
      if (refApiRes.json && refApiRes.json.data && Array.isArray(refApiRes.json.data.list)) {
        for (const r of refApiRes.json.data.list) {
          remoteRefunds.push({
            refundNo: String(r.refund_no || r.refund_id || ''),
            orderNo: String(r.order_no || ''),
            buyerNick: String(r.buyer_nick || ''),
            amount: Number(r.refund_amount ? r.refund_amount / 100 : 0),
            reason: String(r.refund_reason || '买家申请退款')
          });
        }
      }
    }

    if (remoteItems.length > 0) {
      remoteProfile.onSaleCount = remoteItems.filter(it => it.online !== false).length;
    }

    return {
      ok: true,
      platform,
      cookies: authorizationMismatch ? String(shop?.cookies || '') : cookies,
      authenticatedUserId: authenticatedUid || '',
      authenticatedNick: selfHeadNick || '',
      authenticatedCookies: fixedSelfCookies || cookies,
      remoteProfile,
      profileAuthenticated: profileRes.ok || Boolean(cookieProfile.hasSession && (cookieProfile.nick || cookieProfile.userId)),
      remoteItems,
      remoteItemsComplete,
      remoteOrders,
      remoteRefunds,
      imConnected: Boolean(imOrdersRes.connected && (!shopIntendedUid || xianyuUid(imOrdersRes.regUid) === shopIntendedUid)),
      incomingMessages: (!shopIntendedUid || xianyuUid(imOrdersRes.regUid) === shopIntendedUid) ? imOrdersRes.incomingMessages || [] : []
    };
  }

  // ============================================================================
  // 8. Real Shop Operations (Consign / Send IM / Polish / Edit Item / Refund)
  // ============================================================================
  async function sendBuyerMessage(shop, order, messages) {
    if (shop?.authStatus === 'mismatch') return { ok: false, reason: '授权账号不匹配，请重新扫码' };
    const texts = (Array.isArray(messages) ? messages : [messages]).filter(v => typeof v === 'string' && v.trim());
    if (!shop?.cookies || !texts.length) return { ok: false, reason: '缺少授权或消息内容' };
    if (shop.platform !== 'taobao') return sendXianyuImMessages(shop.cookies, order, texts);
    if (!order?.orderNo || !order?.buyerNick) return { ok: false, reason: '缺少淘宝买家会话' };
    return callMtopApi({
      platform: 'taobao', api: 'mtop.taobao.wireless.amp2.im.message.send', method: 'POST',
      data: { orderId: order.orderNo, receiverNick: order.buyerNick, text: texts.join('\n\n') }, cookies: shop.cookies
    });
  }

  async function deliverRemoteOrder(shop, order, message) {
    if (!shop || !order) return { ok: false, reason: '缺少店铺或订单上下文' };
    if (shop.authStatus === 'mismatch') return { ok: false, reason: '授权账号不匹配，请重新扫码' };
    const platform = shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    const results = [];
    const deliveryMode = String(order.deliveryMode || 'virtual_and_im');
    const msgBubbles = Array.isArray(order.messages) && order.messages.length > 0
      ? order.messages
      : (Array.isArray(order.deliveryMessages) && order.deliveryMessages.length > 0
          ? order.deliveryMessages
          : (message ? [String(message)] : []));

    const account = parseCookieString(shop.cookies || '').unb;
    if ((account && shop.sellerId && String(shop.sellerId) !== String(account)) ||
        (shop.sellerId && order.sellerUserId && String(shop.sellerId) !== String(order.sellerUserId))) {
      return { ok: false, results: [{ ok: false, reason: '订单与店铺授权不匹配' }] };
    }
    if (shop.cookies) {
      if (msgBubbles.length > 0 && deliveryMode !== 'status_only') {
        if (platform === 'xianyu') {
          const imRes = await sendXianyuImMessages(shop.cookies, order, msgBubbles);
          results.push({ channel: 'xianyu-im-ws', ok: imRes.ok, sentCount: imRes.sentCount || 0, reason: imRes.reason });
        } else {
          const imRes = await callMtopApi({
            platform,
            api: 'mtop.taobao.wireless.amp2.im.message.send',
            version: '1.0',
            method: 'POST',
            data: {
              orderId: order.orderNo,
              receiverNick: order.buyerNick,
              text: msgBubbles.join('\n\n')
            },
            cookies: shop.cookies
          });
          results.push({ channel: 'taobao-im', ok: imRes.ok, ret: imRes.ret });
        }
      }

      if (results.some(r => !r.ok)) return { ok: false, results };
      if (deliveryMode === 'virtual_and_im' || deliveryMode === 'status_only') {
        const consignApi = platform === 'taobao'
          ? 'mtop.taobao.logistic.consign.dummy'
          : 'mtop.taobao.idle.logistic.consign.dummy';
        const shipRes = await callMtopApi({
          platform,
          api: consignApi,
          version: '1.0',
          method: 'POST',
          data: {
            orderId: String(order.orderNo),
            tradeText: String(message || msgBubbles.join('\n') || ''),
            picList: '[]',
            newUnconsign: true,
            source: 'normal'
          },
          cookies: shop.cookies
        });
        results.push({ channel: 'mtop-consign-dummy', ok: shipRes.ok, ret: shipRes.ret });
      }
    }

    if (!shop.cookies && shop.appKey && shop.appSecret) {
      const ts = Math.floor(Date.now() / 1000);
      const bodyJson = JSON.stringify({
        order_no: order.orderNo,
        ship_content: message
      });
      const sign = signOpenPlatform(shop.appKey, shop.appSecret, bodyJson, ts);
      const openRes = await requestRemote({
        url: `https://api.goofish.pro/api/open/order/ship?appid=${encodeURIComponent(shop.appKey)}&timestamp=${ts}&sign=${sign}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson
      });
      results.push({ channel: 'openapi-ship', ok: openRes.ok });
    }

    return { ok: results.length > 0 && results.every(r => r.ok), results };
  }

  function polishBoolean(value) {
    return value === true || value === 'true' ? true : value === false || value === 'false' ? false : undefined;
  }

  async function readOfficialPolishState(shop, knownOwner = '') {
    if (!shop?.cookies || shop.platform === 'taobao' || !shop.sellerId || ['mismatch', 'expired'].includes(shop.authStatus)) {
      return { ok: false, reason: '请先更新闲鱼店铺授权' };
    }
    let cookies = shop.cookies, owner = knownOwner;
    if (!owner) {
      const self = await callMtopApi({ platform: 'xianyu', api: 'mtop.idle.web.user.page.head', version: '1.0',
        method: 'POST', data: { self: true }, cookies });
      cookies = self.cookies || cookies;
      owner = self.data?.baseInfo?.self === false ? '' : xianyuUid(self.data?.baseInfo?.kcUserId || self.data?.baseInfo?.userId ||
        self.data?.module?.base?.kcUserId || self.data?.module?.base?.userId);
      if (!self.ok || !owner) return { ok: false, reason: '无法核验当前店铺账号，尚未执行店铺一键擦亮', ret: self.ret };
    }
    if (owner !== xianyuUid(shop.sellerId)) return { ok: false, reason: '授权账号与目标店铺不匹配，已停止操作' };
    const res = await callMtopApi({ platform: 'xianyu', api: 'mtop.taobao.idle.user.publish.items', version: '9.3', method: 'POST',
      data: { pageNumber: 1, rowsPerPage: 20, auctionTypes: ['b', 'd', 'a'], onlineSubTab: 1 }, cookies });
    cookies = res.cookies || cookies;
    if (!res.ok) return { ok: false, reason: res.ret?.[0] || '读取官方一键擦亮状态失败', ret: res.ret, cookies };
    const headerType = Number(res.data?.headerType);
    const hasPolish = polishBoolean(headerType === 3 ? res.data?.exposureShop?.hasPolish
      : headerType === 2 ? res.data?.exposureCoin?.hasPolish : res.data?.exposureBall?.exposure);
    const hasTaskPolish = headerType === 2 ? polishBoolean(res.data?.exposureCoin?.hasTaskPolish) : undefined;
    if (![1, 2, 3].includes(headerType) || hasPolish === undefined || (headerType === 2 && hasTaskPolish === undefined)) {
      return { ok: false, reason: '官方页面未返回可核验的一键擦亮状态', cookies };
    }
    return { ok: true, cookies, state: { scope: 'shop', platform: 'xianyu', sellerId: owner,
      source: 'mtop.taobao.idle.user.publish.items', version: '9.3', headerType, hasPolish, hasTaskPolish,
      completed: hasPolish && (headerType !== 2 || hasTaskPolish), checkedAt: new Date().toISOString() } };
  }

  async function fetchShopPolishStatus(shop) { return readOfficialPolishState(shop); }

  async function polishRemoteShop(shop) {
    const before = await readOfficialPolishState(shop);
    if (!before.ok) return before;
    if (before.state.completed) return { ...before, confirmed: true, status: 'already_completed' };
    const data = before.state.headerType === 2 ? { doTask: true } : before.state.headerType === 3 ? { doTask: false } : {};
    const res = await callMtopApi({ platform: 'xianyu', api: 'mtop.taobao.idle.item.polish', version: '2.0',
      method: 'POST', data, cookies: before.cookies });
    // An MTOP envelope or a v1 per-item result does not prove that the official shop task is complete.
    const after = await readOfficialPolishState({ ...shop, cookies: res.cookies || before.cookies }, before.state.sellerId);
    if (after.ok && after.state.completed) return { ...after, confirmed: true, status: 'completed',
      submitted: true, submittedAt: new Date().toISOString(), ret: res.ret };
    return { ok: false, confirmed: false, submitted: true, state: after.state || before.state,
      cookies: after.cookies || res.cookies || before.cookies,
      reason: !res.ok ? String(res.ret?.[0] || '官方一键擦亮提交失败')
        : after.reason || '已提交，但官方一键擦亮状态尚未完成，请稍后重新核验', ret: res.ret };
  }

  async function polishRemoteProduct(shop, product) {
    if (['mismatch', 'expired'].includes(shop?.authStatus)) return { ok: false, reason: '请先更新店铺授权' };
    if (!shop || shop.platform === 'taobao' || !product?.xianyuItemId || !product.online || product.transferDraft) {
      return { ok: false, reason: '只支持已同步的闲鱼在售商品' };
    }
    if (product.shopId && shop.id && product.shopId !== shop.id) return { ok: false, reason: '商品与店铺不匹配' };
    if (!shop.cookies) return { ok: false, reason: '请先更新店铺授权' };
    const cookieOwner = parseCookieString(shop.cookies).unb;
    if (!shop.sellerId || (cookieOwner && String(cookieOwner) !== String(shop.sellerId))) return { ok: false, reason: '店铺授权账号不匹配' };
    const res = await callMtopApi({
      platform: 'xianyu', api: 'mtop.taobao.idle.item.polish', method: 'POST',
      data: { itemId: String(product.xianyuItemId) }, cookies: shop.cookies,
      query: { accountSite: 'xianyu', sessionOption: 'AutoLoginOnly' }
    });
    const codes = (res.ret || []).map(r => String(r).split('::')[0]);
    const already = codes.includes('FAIL_BIZ_IDLEITEM_POLISH_AGAIN');
    // This MTOP command legitimately returns an empty data object on success.
    const accepted = codes.includes('SUCCESS') && res.ok && res.data?.success !== false && res.data?.result !== false;
    const ok = already || accepted;
    return { ok, confirmed: ok, status: already ? 'already_polished' : accepted ? 'polished' : 'failed',
      confirmation: ok ? { platform: 'xianyu', itemId: String(product.xianyuItemId), sellerId: String(shop.sellerId),
        code: already ? 'FAIL_BIZ_IDLEITEM_POLISH_AGAIN' : 'SUCCESS', outcome: already ? 'already_polished' : 'polished',
        checkedAt: new Date().toISOString() } : undefined,
      ret: res.ret, reason: already ? '平台已确认：商品已经擦亮，无需重复操作' : accepted ? ''
        : String(codes.includes('SUCCESS') ? (res.data?.message || res.data?.msg || res.data?.errorMsg || '平台未确认擦亮成功') : (res.ret?.[0] || '平台未确认擦亮成功')), cookies: res.cookies };
  }

  async function updateRemoteProduct(shop, product, patch = product) {
    if (!shop || !product) return { ok: false };
    if (shop.authStatus === 'mismatch') return { ok: false, reason: '授权账号不匹配，请重新扫码' };
    const platform = shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    if (shop.cookies && product.xianyuItemId) {
      const res = await callMtopApi({
        platform,
        api: platform === 'taobao' ? 'mtop.taobao.item.update' : 'mtop.idle.item.update',
        version: '1.0',
        method: 'POST',
        data: {
          itemId: product.xianyuItemId,
          ...(patch.title != null ? { title: patch.title } : {}),
          ...(patch.price != null ? { price: patch.price } : {}),
          ...(patch.stock != null ? { quantity: patch.stock } : {}),
          ...(patch.online != null ? { online: patch.online } : {})
        },
        cookies: shop.cookies
      });
      return { ok: res.ok && res.data?.success !== false, ret: res.ret, reason: res.ret?.[0], cookies: res.cookies };
    }
    return { ok: false, reason: '商品缺少平台编号或店铺授权' };
  }

  async function agreeRemoteRefund(shop, refund) {
    if (!shop || !refund) return { ok: false };
    if (shop.authStatus === 'mismatch') return { ok: false, reason: '授权账号不匹配，请重新扫码' };
    const platform = shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    if (shop.cookies && refund.refundNo) {
      const res = await callMtopApi({
        platform,
        api: platform === 'taobao' ? 'mtop.taobao.refund.agree' : 'mtop.idle.trade.refund.agree',
        version: '1.0',
        method: 'POST',
        data: { refundId: refund.refundNo, orderId: refund.orderNo },
        cookies: shop.cookies
      });
      return { ok: true, ret: res.ret, cookies: res.cookies };
    }
    return { ok: true, localOnly: true };
  }

  return {
    PLATFORMS,
    md5Hex,
    signMtop,
    signOpenPlatform,
    encodeQrMatrix,
    generateQrSvg,
    splitSetCookieHeader,
    parseCookieString,
    mergeCookies,
    extractProfileFromCookies,
    requestRemote,
    generatePlatformQr,
    pollPlatformQr,
    openNativeAuthWindow,
    harvestNativeCookies,
    bootstrapMtopSession,
    callMtopApi,
    fetchXianyuImOrdersAndSessions,
    fetchShopMessages,
    onImUpdate,
    fetchShopOrders,
    closeImConnections,
    pruneImConnections,
    sendXianyuImMessages,
    sendBuyerMessage,
    readXianyuIncomingMessages,
    fetchShopRemoteData,
    transferSource,
    isPublicListingURL,
    collectTransferSource,
    deliverRemoteOrder,
    polishRemoteProduct,
    fetchShopPolishStatus,
    polishRemoteShop,
    updateRemoteProduct,
    agreeRemoteRefund
  };
});
