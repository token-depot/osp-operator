// Appended only in a disposable fixture. Exercise the packaged recovery code with fake empty blocks.
const blockId=n=>n.toString(16).padStart(64,'0');
const make=(id,parent,level,selected=true)=>({
  hash:blockId(id),parent:parent.hash,daa:parent.daa+7,blue:parent.blue+1,
  time:Date.now()-4000+100*level,selected,transactions:[]
});
const fork=make(3000,headers[0],1);
const old1=make(3001,fork,2,false),old2=make(3002,old1,3,false);
const new1=make(4001,fork,2),new2=make(4002,new1,3),new3=make(4003,new2,4);
const path=[new1,new2,new3],displaced=[old2.hash,old1.hash];
let high=new3;
const byHash=new Map([fork,old1,old2,...path].map(b=>[b.hash,b]));
for(let i=1;i<=12;i++){high=make(4100+i,high,4+i);byHash.set(high.hash,high)}
const proofSource=(endpointUrl,disagree=false)=>({
  endpointUrl,
  info:async()=>({sink:high.hash,daa:high.daa}),
  header:async h=>byHash.get(h),
  probe:async from=>{
    if(from===new3.hash)return {removed:[],added:[]};
    assert.equal(from,old2.hash);
    return {removed:displaced,added:path.map(b=>b.hash)};
  },
  prefix:async(from,limit,full)=>{
    assert.equal(from,old2.hash);
    const blocks=path.map(({hash,time,daa,transactions})=>({hash,time,daa,transactions}));
    if(disagree)blocks[1].time+=1;
    return full?{blocks,removed:displaced}:{added:path.map(b=>b.hash),sizes:[0,0,0],removed:displaced};
  }
});
const left=proofSource('fixture-primary'),right=proofSource('fixture-witness');
let book=openLedger(dbfile,network);
book.apply('live',headers[0].hash,{blocks:[fork,old1,old2],removed:[]});
assert.equal(book.get('live').tip,old2.hash);
mark(book,'live','catch up','recover',96);
async function advance(w){return recoverPage({ledger:book,lane:'live',rpc:left,other:async()=>w,paired:network==='testnet-10'})}
await assert.rejects(advance(proofSource('fixture-witness',true)),/replacement evidence mismatch/);
assert.equal(book.get('live').tip,old2.hash);
assert.ok(book.get('recheckPublication'));
assert.ok(!book.get('published'));
book.close();
book=openLedger(dbfile,network);
assert.equal(recovery(book,'live').cursor,old2.hash);
const recovered=await advance(right);
assert.equal(recovered.rewound,2);
assert.equal(recovered.settled,true);
assert.equal(recovered.result.tip,new3.hash);
book.close();
book=openLedger(dbfile,network);
assert.equal(book.index.ctx.head().hash,new3.hash);
assert.equal(book.get('live').tip,new3.hash);
assert.ok(!recovery(book,'live'));
assert.equal(book.get('recheckPublication'),true);
for(const source of [left,right])await selectedTip(book,'live',source);
console.log('PASS',network,'disagreement held, restart, two-block rewind, agreed replacement, durable tip');
const report=book.report();
const root=join(target,'exports');
const sent=await publish(root,network,secret,report,book.get('published'));
await commitFeed(book,root,sent,report,secret);
book.put('recheckPublication',false);
book.close();
const listener=serve(home,0);
try{
  await once(listener,'listening');
  const {address,port}=listener.address();
  assert.equal(address,'127.0.0.1');
  const url='http://127.0.0.1:'+port+'/covenant-index/v2/'+network+'/head';
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3000)});
  assert.equal(response.status,200);
  const {manifest}=await response.json();
  const {verifyLink}=await import('./packages/td-covenant-index/manifest.mjs');
  assert.equal(verifyLink(manifest,network,pub).digest,sent.digest);
  assert.equal(manifest.body.stamp.tip,new3.hash);
  const altered=structuredClone(manifest);
  altered.body.stamp.tip=old2.hash;
  assert.throws(()=>verifyLink(altered,network,pub));
  console.log('PASS',network,'local signed head matched replacement, modified head rejected');
}finally{listener.close()}
