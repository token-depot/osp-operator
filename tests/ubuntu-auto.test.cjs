'use strict';
// Invoke the shipping wizard with in-memory service, disk and loopback boundaries.
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),{join}=require('node:path');
const core=require('../setup/core.cjs');
const source=require('node:fs').readFileSync(join(__dirname,'../setup/ubuntu.cjs'),'utf8').split('\nmain().then(')[0];
function lab(){
 const state={ports:{},busy:new Set(),services:new Set(),data:[],logs:[],free:210,uuid:'disk-a'};
 const context={mock:state,console:{log(...args){state.logs.push(args.join(' '))}},
   require:n=>n==='./core.cjs'?{...core}:n==='node:fs'?{lstatSync:()=>undefined}:n==='node:child_process'?{}:require(n)};
 vm.runInNewContext(source
 +'\npresent=i=>mock.services.has(i.name);'
 +'listening=async p=>Object.hasOwn(mock.ports,p);nodeInfo=i=>mock.ports[i.port];'
 +'free=async i=>{for(const p of [i.port,i.role==="node"?38111:i.port])need(!mock.busy.has(p),"busy");};'
 +'drive=base=>({base,uuid:mock.uuid,free:mock.free,size:500});drives=()=>[drive("/var/lib"),drive("/mnt/data")];'
 +'volume=()=>mock.uuid;accountInfo=()=>"";'
 +'state=()=>"not-found";'
 +'core.activate=async(items,ops)=>{for(const i of items)await ops.preflight(i);mock.data.push(...items)};'
 +'globalThis.api={wizard,compatible,required};',context);
 return {state,...context.api,run:async(...answers)=>{
  await context.api.wizard({question:async()=>{assert.ok(answers.length);const v=answers.shift();return typeof v==='function'?v():v}});
  assert.equal(answers.length,0);
 }};
}
test('accept only exact Mainnet v2.3.0 with UTXO support',()=>{
 const {compatible}=lab(),v={networkId:'mainnet',serverVersion:'2.3.0',hasUtxoIndex:true};
 assert.ok(compatible(v,'mainnet'));
 for(const bad of [{serverVersion:'2.1.0'},{networkId:'testnet-10'},{hasUtxoIndex:false}])
  assert.equal(compatible({...v,...bad},'mainnet'),false);
});
for(const port of [38110,17110])test('reuse local node on '+port+' without creating a second node',async()=>{
 const {state,run}=lab();state.ports[port]={synced:false};state.free=36;
 await run('','2','INSTALL');assert.equal(state.data.length,1);
 assert.equal(state.data[0].role,'indexer');assert.equal(state.data[0].witness,core.autoMain);
 assert.equal(state.data[0].primary,core.local(port));assert.ok(state.logs.join(' ').includes('/mnt/data/osp-indexer-mainnet'));
});
test('an empty host offers the pair and requires explicit approval',async()=>{
 const {state,run}=lab();state.free=136;
 await run('1','','');assert.equal(state.data.length,0);
 await run('1','1','INSTALL');assert.deepEqual(state.data.map(i=>i.role),['node','indexer']);
 assert.equal(state.data[1].witness,core.autoMain);
});
test('refuse stopped service, occupied RPC, peer or lookup and duplicate Indexer',async()=>{
 for(const service of ['osp-indexer-mainnet','osp-node-mainnet']){
  const {state,run}=lab();state.services.add(service);
  await assert.rejects(run('1'),/existing|configured/);assert.equal(state.data.length,0);
 }
 for(const port of [38110,17110,38111,38796]){
  const {state,run}=lab();if([38110,17110].includes(port))state.ports[port]=null;else state.busy.add(port);
  await assert.rejects(run('1','2'),/busy/);assert.equal(state.data.length,0);
 }
});
test('drive choice, capacity, volume identity and node are checked at confirmation',async()=>{
 for(const change of [s=>s.uuid='disk-b',s=>s.free=135,s=>s.ports[38110]={synced:true},s=>s.busy.add(38796)]){
  const {state,run}=lab();
  await assert.rejects(run('1','1',()=>{change(state);return 'INSTALL'}),/changed|Allow|busy/);
  assert.equal(state.data.length,0);
 }
 await assert.rejects(lab().run('1','3'),/number/);
});
test('advanced choices preserve node-only and separate Testnet sources',async()=>{
 const x=lab();await x.run('2','3','1','1','INSTALL');assert.equal(x.state.data[0].role,'node');
 const y=lab();await y.run('2','1','3','','','','ws://127.0.0.1:48981/','1','INSTALL');
 assert.equal(y.state.data[0].witness,core.autoMain);assert.equal(y.state.data[1].witness,core.local(48981));
 await assert.rejects(lab().run('2','1','2','',''),/loopback/);
});
