// Appended to a temporary copy of the packaged module by indexer_fixture.py.
// Only fabricated headers and disposable keys. No live sessions.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
const headers=Array.from({length:13},(_,n)=>({
  hash:(n+2).toString(16).padStart(64,'0'),
  parent:(n+1).toString(16).padStart(64,'0'),
  daa:1300000+n,blue:450000+n,time:1736000000000+100*n,selected:true
}));
const identity=()=>({networkId:network,isSynced:true,serverVersion:'2.3.0',p2pId:randomUUID()});
function source(id=identity(),fork=false){
  return {
    identity:async()=>id,info:async()=>({sink:headers.at(-1).hash}),
    probe:async()=>({removed:[]}),
    header:async hash=>{
      const row=headers.find(h=>h.hash===hash);
      return fork&&row===headers[0]?{...row,time:row.time+1}:row;
    }
  };
}
const firstId=identity(),one=source(firstId),two=source(),target=join(home,network);
privateDir(home);
assert.equal(existsSync(target),false);
await assert.rejects(verifyPair(one,source(firstId)),/same node/);
await assert.rejects(verifyPair(one,source({...identity(),isSynced:false})),/synchronized/);
await assert.rejects(init(target,one,source(identity(),true)),/disagree/);
assert.deepEqual(readdirSync(home),[]);
await verifyPair(one,two);
await init(target,one,two);
privateDir(target);
const dbfile=file(join(target,network+'.db'));
const secret=createPrivateKey(readFileSync(file(join(target,'signing.pem'))));
const pub=createPublicKey(readFileSync(file(join(target,'public.pem'))));
assert.ok(createPublicKey(secret).equals(pub));
await assert.rejects(init(target,one,two),/Existing state/);
const db=new DatabaseSync(dbfile,{readOnly:true});
try{
  const read=name=>JSON.parse(db.prepare('SELECT value FROM meta WHERE key=?').get(name).value);
  assert.equal(read('operatorAnchor').network,network);
  assert.equal(read('live').tip,headers[0].hash);
  assert.equal(read('historyFirst'),headers[0].daa);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ix_delivery').get().n,0);
}finally{db.close()}
const server=serve(home,0);
try{
  await once(server,'listening');
  const {address,port}=server.address();
  assert.equal(address,'127.0.0.1');
  for(const id of ['mainnet','testnet-10']){
    const req=await fetch('http://127.0.0.1:'+port+'/covenant-index/v2/'+id+'/head',{redirect:'error',signal:AbortSignal.timeout(2500)});
    assert.ok([404,503].includes(req.status),'No signed publication yet');
    await req.text();
  }
}finally{server.close()}
console.log('PASS '+network+' source gates, header agreement, initialization, key pair, checkpoint and unpublished lookup');
