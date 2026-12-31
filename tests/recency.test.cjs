'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {headAge,lookupStatus}=require('../setup/core.cjs');
const make=time=>({body:{network:'mainnet',sequence:13,stamp:{time}},signature:'example'});
const item={id:'mainnet',port:38796};
test('distinguishes stale, recent and future heads without claiming trust',()=>{
 const now=1000000;
 assert.match(headAge(make(now-90000),'mainnet',now),/90s old. Verify/);
 assert.match(headAge(make(now-91000),'mainnet',now),/Cached snapshot 13 is 91s old. Do not use/);
 assert.match(headAge(make(now+61000),'mainnet',now),/future timestamp/);
 assert.throws(()=>headAge(make(now),'testnet-10',now));
 assert.throws(()=>headAge({body:make(now).body},'mainnet',now));
});
test('unavailable, malformed, wrong-network or oversized responses never show a current snapshot',async()=>{
 for(const reply of [()=>{throw Error('offline')},()=>new Response('x'),
  ()=>new Response('x'.repeat(65537)),()=>new Response(JSON.stringify({manifest:make(Date.now())}))]){
  assert.match(await lookupStatus({...item,id:'testnet-10'},reply),/Waiting/);
 }
});
test('status reads a bounded loopback response',async()=>{
 const s=await lookupStatus(item,(url,opts)=>{
  assert.equal(url,'http://127.0.0.1:38796/covenant-index/v2/mainnet/head');
  assert.equal(opts.redirect,'error');
  return new Response(JSON.stringify({manifest:make(Date.now()-20000)}))
 });
 assert.match(s,/Snapshot 13 is 2[0-9]s old/);
});
