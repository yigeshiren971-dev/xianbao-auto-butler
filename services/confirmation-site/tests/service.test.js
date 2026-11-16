import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';
function setup(t) {
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../drizzle/0000_confirmation.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 const env={XIANBAO_CONFIRM_SECRET:'test-'.repeat(10),DB:{prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)||null,run:async()=>db.prepare(sql).run(...args)}}}}}};
 const call=(path,method='GET',options={})=>worker.fetch(new Request('https://confirm.example.test'+path,{method,...options}),env,{});
 const api=(token,method='GET')=>call('/api/requests/'+token,method,{headers:{Authorization:'Bearer '+env.XIANBAO_CONFIRM_SECRET}});
 return {db,env,call,api};
}
test('only the authorized client can create or read opaque confirmation requests',async t=>{
 const {call,api,db}=setup(t),token='a'.repeat(64);
 assert.equal((await call('/api/requests/'+token,'POST')).status,401);
 assert.equal((await call('/api/requests/'+token)).status,401);
 assert.equal((await api(token,'POST')).status,200);
 assert.deepEqual(await (await api(token)).json(),{ok:true,confirmed:false});
 const row=db.prepare('SELECT * FROM confirmations').get();assert.notEqual(row.token_hash,token);assert.equal(row.token_hash.length,64);
 assert.equal((await call('/api/requests/')).status,404);
});
test('opening or prefetching a buyer link cannot confirm; explicit same-origin form POST confirms once',async t=>{
 const {call,api,db}=setup(t),token='b'.repeat(64);await api(token,'POST');
 const page=await call('/confirm/'+token);assert.equal(page.status,200);const html=await page.text();assert.match(html,/确认发货/);const csrf=/name="csrf" value="([a-f0-9]{64})"/.exec(html)[1];
 assert.equal((await (await api(token)).json()).confirmed,false);
 assert.equal((await call('/confirm/'+token,'POST')).status,400);
 const form={headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:'https://confirm.example.test'},body:'confirm=yes&csrf='+csrf};
 assert.equal((await call('/confirm/'+token,'POST',{...form,headers:{...form.headers,Origin:'https://unrelated.example'}})).status,403);
 assert.equal((await call('/confirm/'+token,'POST',form)).status,200);
 const confirmed=db.prepare('SELECT confirmed_at FROM confirmations').get().confirmed_at;
 assert.equal((await (await api(token)).json()).confirmed,true);
 assert.equal((await call('/confirm/'+token,'POST',form)).status,200);
 assert.equal(db.prepare('SELECT confirmed_at FROM confirmations').get().confirmed_at,confirmed);
 const again=await call('/confirm/'+token);assert.match(await again.text(),/已确认/);
});
test('expired and invalid links do not confirm and the browser page keeps tokens out of referrers',async t=>{
 const {call,api,db}=setup(t),token='c'.repeat(64);await api(token,'POST');
 db.prepare('UPDATE confirmations SET expires_at=0').run();
 assert.equal((await call('/confirm/'+token)).status,404);
 assert.equal((await api(token)).status,404);
 assert.equal((await call('/confirm/no-token')).status,404);
 const valid='d'.repeat(64);await api(valid,'POST');const page=await call('/confirm/'+valid);
 assert.equal(page.headers.get('Referrer-Policy'),'no-referrer');assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 assert.equal(page.headers.get('Cache-Control'),'no-store');
});
test('an opaque-origin embedded browser can explicitly confirm with the page-issued token; forged submissions stay blocked',async t=>{
 const {call,api}=setup(t),token='e'.repeat(64);await api(token,'POST');
 const html=await (await call('/confirm/'+token)).text();
 const csrf=/name="csrf" value="([a-f0-9]{64})"/.exec(html)?.[1];assert.ok(csrf,'the buyer page must issue a confirmation nonce');
 const post=csrf=>({headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:'null','Sec-Fetch-Site':'same-origin'},body:'confirm=yes&csrf='+csrf});
 assert.equal((await call('/confirm/'+token,'POST',post('f'.repeat(64)))).status,403);
 assert.equal((await (await api(token)).json()).confirmed,false);
 assert.equal((await call('/confirm/'+token,'POST',post(csrf))).status,200);
 assert.equal((await (await api(token)).json()).confirmed,true);
});
test('buyer pages do not grant cross-origin scripts access to the nonce while client APIs keep CORS support',async t=>{
 const {call,api}=setup(t),token='f'.repeat(64);const created=await api(token,'POST');
 assert.equal(created.headers.get('Access-Control-Allow-Origin'),'*');
 const page=await call('/confirm/'+token);assert.equal(page.headers.get('Access-Control-Allow-Origin'),null);
 const csrf=/name="csrf" value="([a-f0-9]{64})"/.exec(await page.text())[1];
 const bad={headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:'null','Sec-Fetch-Site':'cross-site'},body:'confirm=yes&csrf='+csrf};
 assert.equal((await call('/confirm/'+token,'POST',bad)).status,403);
 assert.equal((await (await api(token)).json()).confirmed,false);
});
