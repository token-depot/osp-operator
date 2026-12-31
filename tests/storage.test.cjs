'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const store=require('../setup/storage.cjs'),core=require('../setup/core.cjs');
const disk={kind:3,fs:'NTFS',drive:'T:',size:10_000_000_000_000,free:9_120_000_000_000,
  volume:'\\\\?\\Volume{e44d23f0-07fe-4327-916c-cfd1e6ff3223}\\'};
const opts={...disk,product:'indexer',network:'mainnet',action:'install',sources:{
  mainnet:{witness:'ws://127.0.0.1:48980/'},'testnet-10':{witness:'ws://127.0.0.1:48981/'}}};
const root='C:\\Program Files\\Token Depot Indexer 0.4.0-rc4';
const items=store.select(opts);
test('10 TB is kept at full precision and selection is explicit',()=>{
  assert.equal(store.choose(opts,[{...disk,drive:'C:'},disk],items),disk);
  assert.throws(()=>store.choose({...opts,drive:null},[disk],items));
  assert.throws(()=>store.choose(opts,[disk,disk],items));
});
test('foreign, invalid and reassigned volumes are refused',()=>{
  for(const change of [{kind:4},{kind:2},{fs:'exFAT'},{volume:disk.volume.replace('e44','f44')},
    {drive:'C:'},{drive:'T:\\mykai'},{drive:'T:\\..\\'},{size:Number.MAX_SAFE_INTEGER+1},
    {free:null},{free:-1},{free:disk.size+1},{volume:'\\\\server\\share'}])
    assert.throws(()=>store.choose(opts,[{...disk,...change}],items));
});
for(const [product,network,gib] of [['indexer','mainnet',36],['both','mainnet',136],['indexer','both',52],['both','both',252]]){
  test(product+' '+network+' reserves on the selected volume',()=>{
    const plan=store.select({...opts,product,network});
    const row={...disk,free:gib*2**30};
    assert.equal(store.choose(opts,[row],plan),row);
    assert.throws(()=>store.choose(opts,[{...row,free:row.free-1}],plan));
    assert.equal(plan.some(i=>i.role==='node'),product==='both');
    const homes=plan.map(i=>store.location(i.name,{...disk,tag:'a'.repeat(24),inode:'100'}));
    assert.equal(new Set(homes).size,plan.length);
    assert.ok(homes.every(dir=>dir.startsWith('T:\\TokenDepot-osp-')));
  });
}
test('no directory argument, tool name or network can redirect writes',()=>{
  const record={...disk,tag:'a'.repeat(24),inode:'123'};
  for(const name of ['mykai','osp-node-mainnet\\..','osp-indexer-mainnet:alt','osp-node-mainnet -x'])
    assert.throws(()=>store.location(name,record));
  for(const change of [{tag:'X'.repeat(24)},{tag:'..\\MyKAI'},{inode:'-4'},{drive:'C:mykai'}])
    assert.throws(()=>store.location(items[0].name,{...record,...change}));
  for(const change of [{product:'node'},{network:'testnet'},{action:'wipe'},{sources:{}}])
    assert.throws(()=>store.select({...opts,...change}));
});
test('earlier standalone pilot and foreign services never count as our services',()=>{
  const [node]=store.select({...opts,product:'both'});
  const svc={Name:node.name,PathName:'"'+root+'\\host.exe" '+node.name,StartName:'NT SERVICE\\'+node.name};
  assert.equal(store.checkService(node,svc,root),true);
  for(const change of [{Name:'MyKAI'},{PathName:svc.PathName+' --arg'},{StartName:'LocalSystem'},
    {PathName:'"C:\\Program Files\\Token Depot Mainnet\\service\\host.exe" '+node.name}]){
    assert.ok(!store.checkService(node,{...svc,...change},root));
  }
  assert.ok(!store.checkService(items[0],svc,root));
});
test('late Indexer failure unwinds new services, retaining MyKAI and saved state',async()=>{
  const plan=store.select({...opts,product:'both'});
  const registered=new Set(['MyKAI']),retained=new Set(),undo=[];
  await assert.rejects(core.activate(plan,{
    preflight:i=>assert.ok(!registered.has(i.name)),record:()=>{},
    create:i=>{registered.add(i.name);retained.add(i.name)},
    start:i=>{if(i.role==='indexer')throw Error('offline volume')},
    undo:i=>{undo.push(i.name);registered.delete(i.name)}
  }),/rolled back/);
  assert.deepEqual([...registered],['MyKAI']);
  assert.deepEqual(undo,['osp-indexer-mainnet','osp-node-mainnet']);
  assert.equal(retained.size,2);
});
test('a pre-existing pilot prevents new service creation on either network',async()=>{
 const ops=[];
 await assert.rejects(core.activate(store.select({...opts,network:'both',product:'both'}),{
   preflight:i=>{if(i.name==='osp-node-mainnet')throw Error('pilot')},
   record:()=>{},create:i=>ops.push(i.name),start:i=>ops.push(i.name),undo:i=>ops.push(i.name)
 }),/pilot/);
 assert.deepEqual(ops,[]);
});

test('Mainnet quick setup uses MyKAI alongside a new pair or reuses a compatible node',()=>{
  const base={existing:'MyKAI',rows:[disk],detected:[]};
  for(const [port,product] of [[null,'both'],[38110,'indexer'],[17110,'indexer']]){
    const plan=store.mainnetChoice({...base,detected:port?[{port,synced:false}]:[]});
    assert.match(plan.message,/MyKAI stays/);
    assert.equal(plan.product,product);
    const cfg=store.quickChoice(plan,disk.drive,disk.volume),items=store.select(cfg);
    assert.equal(items.length,port?1:2);
    assert.equal(items.at(-1).primary,core.local(port||38110));
    assert.equal(items.at(-1).witness,core.autoMain);
    assert.equal(store.choose(cfg,[disk],items),disk);
  }
  for(const change of [{prior:{}},{idx:{}},{occupied:true}]){
    const blocked=store.mainnetChoice({...base,...change});
    assert.ok(blocked.blocked);
    assert.throws(()=>store.quickChoice(blocked,disk.drive,disk.volume));
  }
  assert.throws(()=>core.plan({product:'indexer',network:'testnet-10',sources:{'testnet-10':{witness:core.autoMain}}}));
  assert.throws(()=>core.plan({product:'indexer',network:'mainnet',sources:{mainnet:{witness:core.autoMain+'?a=1'}}}));
});
test('verification requires fresh, independent Mainnet data and exact page content',async()=>{
  const {automatic,remote,fingerprint}=await import('../setup/mainnet-witness.mjs');
  assert.equal(core.autoMain,automatic);
  assert.throws(()=>remote('testnet-10'));
  const identity={networkId:'mainnet',isSynced:true,serverVersion:'2.3.0',p2pId:'70000000-0000-4000-8000-000000000001'};
  const base={selected:true,hash:'a'.repeat(64),parent:'0'.repeat(64),daa:100,blue:96,time:Date.now()-3000};
  const last={...base,parent:base.hash,hash:'b'.repeat(64),daa:101,blue:97};
  const top={...last,hash:'c'.repeat(64),blue:109,daa:120};
  const blocks=[{...last,txs:[{amount:4}]}],page={blocks,removed:[]};
  const proof={base,last,digest:fingerprint([],blocks)};
  const mock=(changes={})=>remote('mainnet',async ({nonce})=>({nonce,identity,proof,head:{daa:120,sink:top.hash},top,...changes}));
  assert.deepEqual(await mock().attest(base.hash,page,12,base),{count:1,blue:97});
  for(const bad of [{nonce:'replay'},{top:{...top,time:Date.now()-46000}},{top:{...top,blue:108}},
    {identity:{...identity,isSynced:false}},{identity:{...identity,networkId:'testnet-10'}},
    {proof:{...proof,digest:'0'.repeat(64)}}]){
      await assert.rejects(mock(bad).attest(base.hash,page,12,base));
  }
  blocks[0].txs[0].amount++;
  await assert.rejects(mock().attest(base.hash,page,12,base));
  await assert.rejects(mock().probe(base.hash));
});


test('temporary unavailability retries once with a different request ID',async()=>{
  const {remote}=await import('../setup/mainnet-witness.mjs');
  const seen=new Set();
  const unavailable=remote('mainnet',async ({nonce})=>{
    seen.add(nonce);throw Object.assign(Error('busy'),{status:503});
  });
  await assert.rejects(unavailable.identity(),{code:'OSP_UNAVAILABLE'});
  assert.equal(seen.size,2);
  let calls=0;
  const throttled=remote('mainnet',async()=>{calls++;throw Object.assign(Error('limit'),{status:429})});
  await assert.rejects(throttled.identity());
  assert.equal(calls,1);
});
