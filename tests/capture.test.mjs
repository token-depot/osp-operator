import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,renameSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {journal,captureStep} from '../setup/capture.mjs';
const id=n=>n.toString(16).padStart(64,'0');
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'capture-'));
  t.after(()=>rmSync(dir,{recursive:true}));
  return join(dir,'private.db');
}
const record=n=>{
  const accepted=[1,2,3].map(i=>({verboseData:{transactionId:id(10000+n*4+i)},value:9007199254740993n}));
  const block={hash:id(n),daa:200+n,time:100000+n,transactions:[{id:accepted[1].verboseData.transactionId}]};
  return {block,accepted};
};
const summary=ns=>({added:ns.map(id),removed:[],sizes:ns.map(()=>3),
  ids:ns.map(n=>record(n).accepted.map(t=>t.verboseData.transactionId))});
function primary(ns){
  return {info:async()=>({sink:id(300)}),
    header:async h=>({hash:h,parent:id(parseInt(h,16)-1),blue:parseInt(h,16),daa:parseInt(h,16)+200,
      time:parseInt(h,16)+100000,selected:true}),
    prefix:async(h,d,full)=>full?{blocks:ns.map(n=>record(n).block),removed:[],rows:ns.map(n=>record(n).accepted)}:summary(ns)};
}
test('outage, crash/reopen, pruned local bodies, ordered replay against control',async t=>{
  const file=fixture(t),ns=Array.from({length:160},(_,i)=>i+2);
  let store=journal(file,id(1));
  const view=journal(file,id(1),{readOnly:true});
  const control=journal(fixture(t),id(1));
  await captureStep(control,primary(ns));
  for(let i=0;i<ns.length;i+=4){
    await captureStep(store,primary(ns.slice(i,i+4)));
    if(i===80){store.close();store=journal(file,id(1))}
  }
  assert.equal(view.head().tip,id(161));
  assert.deepEqual(view.read(id(1),summary(ns)),control.read(id(1),summary(ns)));
  for(const n of ns)assert.deepEqual(view.record(id(n)),record(n));
  assert.equal(new Set(ns.flatMap(n=>view.record(id(n)).accepted.map(t=>t.verboseData.transactionId))).size,480);
  assert.throws(()=>view.read(id(1),summary([5])),/MISMATCH/);
  assert.throws(()=>view.read(id(161),summary([162])),/WAIT/);
  view.close();store.close();control.close();
});
test('incomplete bodies, wrong transaction IDs, gaps, pruning and disk pressure hold cursor',async t=>{
  const file=fixture(t),store=journal(file,id(1)),token=store.head();
  const rpc=primary([2,3]),raw=rpc.prefix;
  rpc.prefix=async(...args)=>{
    const r=await raw(...args);
    if(!args[2])r.ids[1].reverse();
    return r;
  };
  await assert.rejects(captureStep(store,rpc),/GAP/);
  await assert.rejects(captureStep(store,primary([4])),/GAP/);
  rpc.prefix=async()=>{throw Error('pruned')};
  await assert.rejects(captureStep(store,rpc),/pruned/);
  const tight=journal(file,id(1),{reserve:Number.MAX_SAFE_INTEGER});
  await assert.rejects(captureStep(tight,rpc),/SPACE/);
  assert.deepEqual(store.head(),token);
  tight.close();store.close();
  renameSync(file,file+'.saved');
  assert.throws(()=>journal(file,id(7)),/MISSING/);
});
test('partial write rolls back, competing writer cannot rewind, orphan data survives replacement',t=>{
  const file=fixture(t),s=journal(file,id(1)),old=s.head();
  assert.throws(()=>s.append(old,[],[record(2),record(2)]),/CONFLICT/);
  assert.deepEqual(s.head(),old);
  assert.throws(()=>s.record(id(2)),/DAMAGED/);
  s.append(old,[],[record(2),record(3),record(4)]);
  assert.throws(()=>s.append(old,[],[record(9)]),/STALE/);
  assert.throws(()=>s.append(s.head(),[id(4),id(2)],[record(8)]),/FORK/);
  assert.throws(()=>s.append(s.head(),[4,3,2,1].map(id),[record(8)]),/DEEP_FORK/);
  s.append(s.head(),[id(4),id(3)],[record(5),record(6)]);
  assert.deepEqual(s.record(id(3)),record(3));
  assert.deepEqual(s.read(id(1),summary([2,5,6])).blocks,[2,5,6].map(n=>record(n).block));
  const db=new DatabaseSync(file);
  db.exec('UPDATE evidence SET body=zeroblob(20) WHERE active=1');db.close();
  assert.throws(()=>s.read(id(1),summary([2])),/DAMAGED/);s.close();
  assert.throws(()=>journal(file,id(7)),/DAMAGED/);
});
