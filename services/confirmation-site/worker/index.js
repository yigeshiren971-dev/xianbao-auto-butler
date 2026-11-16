const TTL = 7 * 86400000;
const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
const hex = bytes => [...bytes].map(n => n.toString(16).padStart(2, '0')).join('');
async function authenticated(request, secret) {
 if (typeof secret !== 'string' || secret.length < 32) return false;
 const [got,want]=await Promise.all([digest(request.headers.get('Authorization')||''),digest('Bearer '+secret)]);
 let different=0;for(let i=0;i<got.length;i++)different|=got[i]^want[i];return different===0;
}
const headers = {
 'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'unsafe-inline'",
 'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization'
};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
async function confirmationNonce(secret,token) {
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('buyer-confirm:'+token))));
}
function page(status,confirmed=false,missing=false,csrf='') {
 return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>闲宝 · 确认发货</title><style>body{margin:0;background:#f3f6f2;color:#162923;font:16px/1.7 system-ui,-apple-system,sans-serif}main{margin:15vh auto;max-width:30rem;padding:32px 26px;background:#fff;border:1px solid #dce5de;border-radius:18px}small{color:#596b62}h1{font-size:26px;line-height:1.3}button{font:inherit;font-weight:600;background:#185840;color:#fff;border:0;border-radius:30px;padding:12px 26px;cursor:pointer}button:focus-visible{outline:3px solid #8fbda3;outline-offset:4px}</style><main><small>闲宝自动管家 · 发货确认</small>${missing?'<h1>链接不存在或已失效</h1><p>请返回闲鱼聊天窗口联系卖家。</p>':confirmed?'<h1>已确认发货</h1><p>请返回闲鱼聊天窗口查看后续发货消息。</p>':'<h1>确认发货</h1><p>请先核对聊天中的商品说明。点击下方按钮后，卖家会按约定发送订单内容。</p><form method="post"><input type="hidden" name="confirm" value="yes"><input type="hidden" name="csrf" value="'+csrf+'"><button type="submit">确认发货</button></form><p><small>仅打开此链接不会确认或发货。</small></p>'}</main></html>`,{status,headers:{...Object.fromEntries(Object.entries(headers).filter(([key])=>!key.startsWith('Access-Control-'))),'Content-Type':'text/html; charset=utf-8'}});
}
export default {
 async fetch(request,env) {
  const url=new URL(request.url);
  if(request.method==='OPTIONS')return json(200,{ok:true});
  if(url.pathname==='/')return page(404,false,true);
  const match=/^\/(api\/requests|confirm)\/([a-f0-9]{64})$/.exec(url.pathname);
  if(!match)return json(404,{ok:false});
  const [,kind,token]=match;
  try {
   if(!env.DB||typeof env.XIANBAO_CONFIRM_SECRET!=='string'||env.XIANBAO_CONFIRM_SECRET.length<32)return json(503,{ok:false});
   const key=hex(await digest(token)),now=Date.now();
   if(kind==='api/requests') {
    if(!await authenticated(request,env.XIANBAO_CONFIRM_SECRET))return json(401,{ok:false});
    if(!['GET','POST'].includes(request.method))return json(405,{ok:false});
    if(request.method==='POST') {
     await env.DB.prepare('DELETE FROM confirmations WHERE expires_at < ?').bind(now-TTL).run();
     await env.DB.prepare('INSERT OR IGNORE INTO confirmations (token_hash, expires_at, confirmed_at) VALUES (?, ?, NULL)').bind(key,now+TTL).run();
    }
    const row=await env.DB.prepare('SELECT expires_at, confirmed_at FROM confirmations WHERE token_hash = ?').bind(key).first();
    if(!row||row.expires_at<now)return json(404,{ok:false});
    return json(200,{ok:true,confirmed:row.confirmed_at!==null});
   }
   if(!['GET','POST'].includes(request.method))return json(405,{ok:false});
   const row=await env.DB.prepare('SELECT expires_at, confirmed_at FROM confirmations WHERE token_hash = ?').bind(key).first();
   if(!row||row.expires_at<now)return page(404,false,true);
   if(request.method==='POST') {
    if(request.headers.has('Origin')&&!['null',url.origin].includes(request.headers.get('Origin')))return json(403,{ok:false});
    if(request.headers.get('Origin')==='null'&&request.headers.get('Sec-Fetch-Site')!=='same-origin')return json(403,{ok:false});
    if(!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))return json(400,{ok:false});
    const body=await request.text();if(body.length>256||new URLSearchParams(body).get('confirm')!=='yes')return json(400,{ok:false});
    const received=new URLSearchParams(body).get('csrf')||'',expected=await confirmationNonce(env.XIANBAO_CONFIRM_SECRET,token);
    if(!/^[a-f0-9]{64}$/.test(received))return json(403,{ok:false});
    let difference=0;for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^received.charCodeAt(i);
    if(difference!==0)return json(403,{ok:false});
    await env.DB.prepare('UPDATE confirmations SET confirmed_at = ? WHERE token_hash = ? AND confirmed_at IS NULL AND expires_at >= ?').bind(now,key,now).run();
    return page(200,true);
   }
   return page(200,row.confirmed_at!==null,false,await confirmationNonce(env.XIANBAO_CONFIRM_SECRET,token));
  } catch (_) {return json(503,{ok:false});}
 }
};
