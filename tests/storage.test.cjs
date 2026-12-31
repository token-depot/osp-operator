'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const store=require('../setup/storage.cjs'),core=require('../setup/core.cjs');
const disk={kind:3,fs:'NTFS',drive:'T:',size:10_000_000_000_000,free:9_120_000_000_000,
  volume:'\\\\?\\Volume{e44d23f0-07fe-4327-916c-cfd1e6ff3223}\\'};
const opts={...disk,product:'indexer',network:'mainnet',action:'install',sources:{
  mainnet:{witness:'ws://127.0.0.1:48980/'},'testnet-10':{witness:'ws://127.0.0.1:48981/'}}};
const root='C:\\Program Files\\Token Depot Indexer 0.4.0-rc3';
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
