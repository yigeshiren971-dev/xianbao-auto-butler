(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XianBaoPlatform = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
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

    for (let i = 0; i <= 5; i++) setFuncModule(8, i, ((fmtBits >>> i) & 1) === 1);
    setFuncModule(8, 7, ((fmtBits >>> 6) & 1) === 1);
    setFuncModule(8, 8, ((fmtBits >>> 7) & 1) === 1);
    setFuncModule(7, 8, ((fmtBits >>> 8) & 1) === 1);
    for (let i = 9; i < 15; i++) setFuncModule(14 - i, 8, ((fmtBits >>> i) & 1) === 1);

    for (let i = 0; i < 8; i++) setFuncModule(size - 1 - i, 8, ((fmtBits >>> i) & 1) === 1);
    for (let i = 8; i < 15; i++) setFuncModule(8, size - 15 + i, ((fmtBits >>> i) & 1) === 1);
    setFuncModule(size - 8, 8, true);

    return { size, modules };
  }

  function generateQrSvg(text, pixelSize = 216) {
    const { size, modules } = encodeQrMatrix(text);
    const quiet = 2;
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
      qrGenerateUrl: 'https://login.taobao.com/newlogin/qrcode/generate.do?appName=taobao&fromSite=0',
      qrQueryUrl: 'https://login.taobao.com/newlogin/qrcode/query.do?appName=taobao&fromSite=0',
      oauthUrl: 'https://oauth.taobao.com/authorize?force_auth=true&response_type=code&client_id=28189801',
      tokenBootstrapApi: 'mtop.relationrecommend.wirelessrecommend.recommend/2.0'
    }
  };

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
          if (!['path', 'domain', 'expires', 'max-age', 'samesite', 'httponly', 'secure'].includes(k.toLowerCase())) {
            map[k] = v;
          }
        }
      });
    return map;
  }

  function mergeCookies(existingStr, setCookieHeaders) {
    const map = parseCookieString(existingStr);
    const headers = Array.isArray(setCookieHeaders) ? setCookieHeaders : (setCookieHeaders ? [setCookieHeaders] : []);
    for (const h of headers) {
      const firstPart = String(h || '').split(';')[0].trim();
      const idx = firstPart.indexOf('=');
      if (idx > 0) {
        map[firstPart.slice(0, idx).trim()] = firstPart.slice(idx + 1).trim();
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
    const userId = map.unb || map.uc1_uid || map.cancelledSubUser || '';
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

    // 1. Native macOS WKWebView bridge (bypasses CORS & captures Set-Cookie natively)
    if (typeof window !== 'undefined' && typeof window.__XIANBAO_NATIVE_FETCH__ === 'function') {
      try {
        const nat = await window.__XIANBAO_NATIVE_FETCH__({ url, method, headers, body });
        if (nat && nat.ok !== undefined) {
          let json = null;
          try { json = JSON.parse(nat.text || '{}'); } catch (_) {}
          return {
            ok: Boolean(nat.ok),
            status: nat.status || 200,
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
          body: JSON.stringify({ url, method, headers, body })
        });
        if (proxyRes.ok) {
          const data = await proxyRes.json();
          if (data && data.proxied) {
            return {
              ok: Boolean(data.ok),
              status: data.status || 200,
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
        const fetchOpts = { method, headers };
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
    const res = await requestRemote({
      url: cfg.qrGenerateUrl,
      method: 'GET',
      headers: {
        'Referer': cfg.id === 'taobao' ? 'https://login.taobao.com/' : 'https://passport.goofish.com/'
      }
    });

    const apiData = res.json && res.json.content && res.json.content.data;
    if (apiData && apiData.codeContent) {
      let lgToken = apiData.lgToken || apiData.ck || '';
      try {
        const parsedUrl = new URL(apiData.codeContent);
        lgToken = parsedUrl.searchParams.get('lgToken') || lgToken;
      } catch (_) {}
      const cookies = mergeCookies('', res.setCookies);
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
    const formParams = new URLSearchParams({
      t: String(session.t || ''),
      ck: String(session.ck || ''),
      lgToken: String(session.lgToken || session.ck || ''),
      appName: cfg.appName,
      fromSite: cfg.fromSite
    });

    const res = await requestRemote({
      url: cfg.qrQueryUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Referer': cfg.id === 'taobao' ? 'https://login.taobao.com/' : 'https://passport.goofish.com/',
        ...(session.cookies ? { 'Cookie': session.cookies } : {})
      },
      body: formParams.toString()
    });

    let cookies = mergeCookies(session.cookies || '', res.setCookies);
    const data = (res.json && res.json.content && res.json.content.data) || {};
    const qrCodeStatus = data.qrCodeStatus || 'NEW';

    if (qrCodeStatus === 'CONFIRMED') {
      const asyncUrls = Array.isArray(data.asyncUrls) ? data.asyncUrls : [];
      for (const u of asyncUrls.slice(0, 3)) {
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
      if (data.nick && !profile.nick) profile.nick = data.nick;
      if (data.userId && !profile.userId) profile.userId = String(data.userId);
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

    const t = String(Date.now());
    const dataStr = typeof opts.data === 'string' ? opts.data : JSON.stringify(opts.data || {});
    const sign = signMtop(mtopToken, t, cfg.mtopAppKey, dataStr);
    const version = opts.version || '1.0';
    const url = `${cfg.mtopHost}/h5/${opts.api}/${version}/?jsv=2.7.2&appKey=${cfg.mtopAppKey}&t=${t}&sign=${sign}&v=${version}&type=originaljson&dataType=json&data=${encodeURIComponent(dataStr)}`;

    const res = await requestRemote({
      url,
      method: opts.method || 'GET',
      headers: {
        'Referer': cfg.id === 'taobao' ? 'https://myseller.taobao.com/' : 'https://www.goofish.com/',
        ...(cookies ? { 'Cookie': cookies } : {})
      }
    });

    cookies = mergeCookies(cookies, res.setCookies);
    const json = res.json || {};
    const ret = Array.isArray(json.ret) ? json.ret : [];
    const success = ret.some(r => String(r).startsWith('SUCCESS'));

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
  async function fetchShopRemoteData(shop) {
    const platform = shop && shop.platform === 'taobao' ? 'taobao' : 'xianyu';
    let cookies = String((shop && shop.cookies) || '');

    const boot = await bootstrapMtopSession(platform, cookies);
    cookies = boot.cookies;

    const profileApi = platform === 'taobao'
      ? 'mtop.user.getusersimple'
      : 'mtop.idle.web.user.page.nav';
    const profileRes = await callMtopApi({
      platform,
      api: profileApi,
      version: '1.0',
      data: {},
      cookies
    });
    cookies = profileRes.cookies;

    const itemApi = platform === 'taobao'
      ? 'mtop.taobao.sell.pc.manage.async'
      : 'mtop.idle.web.xyh.item.list';
    const itemsRes = await callMtopApi({
      platform,
      api: itemApi,
      version: '1.0',
      data: { pageNumber: 1, pageSize: 20, userId: shop.sellerId || shop.memberId || '' },
      cookies
    });
    cookies = itemsRes.cookies;

    const orderApi = platform === 'taobao'
      ? 'mtop.order.queryboughtlist'
      : 'mtop.idle.web.trade.order.list';
    const ordersRes = await callMtopApi({
      platform,
      api: orderApi,
      version: '1.0',
      data: { pageNumber: 1, pageSize: 20 },
      cookies
    });
    cookies = ordersRes.cookies;

    const cookieProfile = extractProfileFromCookies(cookies, platform);
    const remoteProfile = {
      platform,
      nick: (profileRes.data && (profileRes.data.nick || profileRes.data.userNick)) || cookieProfile.nick || shop.nick,
      memberId: (profileRes.data && (profileRes.data.userId || profileRes.data.kcUserId)) || cookieProfile.userId || shop.memberId,
      mtopToken: profileRes.mtopToken || cookieProfile.mtopToken || boot.mtopToken || '',
      mtopSigned: Boolean(profileRes.sign),
      lastSign: profileRes.sign || '',
      gatewayRet: profileRes.ret && profileRes.ret[0] ? profileRes.ret[0] : (boot.ok ? 'MTOP_TOKEN_READY' : 'LOCAL_SYNC')
    };

    const remoteItems = [];
    const rawItemList = (itemsRes.data && (itemsRes.data.cardList || itemsRes.data.itemList || itemsRes.data.items)) || [];
    for (const it of rawItemList) {
      const d = it.cardData || it;
      if (d && (d.itemId || d.id)) {
        remoteItems.push({
          platform,
          xianyuItemId: String(d.itemId || d.id),
          title: String(d.title || ''),
          price: Number(d.price || 0),
          stock: Number(d.quantity || d.stock || 0),
          sales: Number(d.soldCount || 0)
        });
      }
    }

    const remoteOrders = [];
    const rawOrderList = (ordersRes.data && (ordersRes.data.cardList || ordersRes.data.orderList || ordersRes.data.orders)) || [];
    for (const od of rawOrderList) {
      const d = od.cardData || od;
      if (d && (d.orderId || d.bizOrderId || d.orderNo)) {
        remoteOrders.push({
          platform,
          orderNo: String(d.orderId || d.bizOrderId || d.orderNo),
          buyerNick: String(d.buyerNick || d.peerNick || ''),
          amount: Number(d.actualFee || d.totalFee || d.amount || 0),
          quantity: Number(d.buyAmount || d.quantity || 1),
          itemTitle: String(d.itemTitle || ''),
          xianyuItemId: String(d.itemId || ''),
          status: d.orderStatus === 'PAID' || d.status === 'WAIT_SELLER_SEND_GOODS' ? 'pending_ship' : 'shipped'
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
          remoteItems.push({
            platform,
            xianyuItemId: String(p.product_id || p.item_id || ''),
            title: String(p.title || ''),
            price: Number(p.price ? p.price / 100 : 0),
            stock: Number(p.stock || 0),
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
    }

    return {
      ok: true,
      platform,
      cookies,
      remoteProfile,
      profileAuthenticated: profileRes.ok || Boolean(cookieProfile.hasSession && (cookieProfile.nick || cookieProfile.userId)),
      remoteItems,
      remoteOrders
    };
  }

  return {
    PLATFORMS,
    md5Hex,
    signMtop,
    signOpenPlatform,
    encodeQrMatrix,
    generateQrSvg,
    parseCookieString,
    mergeCookies,
    extractProfileFromCookies,
    requestRemote,
    generatePlatformQr,
    pollPlatformQr,
    bootstrapMtopSession,
    callMtopApi,
    fetchShopRemoteData
  };
});
