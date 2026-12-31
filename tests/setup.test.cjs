'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const core=require('../setup/core.cjs');
const sources={mainnet:{witness:core.local(48980)},'testnet-10':{witness:core.local(48981)}};
const plan=(product='both',network='both',inputs=sources)=>core.plan({network,product,sources:inputs});

for(const role of ['node','indexer','both'])for(const network of ['mainnet','testnet-10','both']){
  test(role+' on '+network+' gets exactly the requested services',()=>{
    const rows=plan(role,network);
    const ids=network==='both'?['mainnet','testnet-10']:[network];
    const roles=role==='both'?['node','indexer']:[role];
    assert.deepEqual(rows.map(i=>i.name),roles.flatMap(r=>ids.map(id=>'osp-'+r+'-'+id)));
    const ports=rows.flatMap(i=>i.role==='node'?[i.port,core.nets[i.id].peer]:[i.port]);
    assert.equal(new Set(ports).size,ports.length);
    for(const i of rows){
      const unit=core.systemd(i,'/opt/td-osp');
      assert.ok(unit.includes('Environment=HOME=/var/lib/'+i.name+'\n'));
      assert.ok(unit.includes('StateDirectory='+i.name+'\n'));
      assert.ok(!unit.includes('0.0.0.0'));
      if(i.role==='indexer'){
        assert.equal(i.primary,core.local(core.nets[i.id].rpc));
        assert.equal(i.witness,sources[i.id].witness);
        continue;
      }
      const args=core.nodeArgs(i.id,'fresh');
      assert.equal(args.includes('--netsuffix=10'),i.id==='testnet-10');
      assert.equal(args.includes('--testnet'),i.id==='testnet-10');
      for(const arg of ['--appdir=fresh','--nogrpc','--disable-upnp','--maxinpeers=0',
          '--rpclisten-borsh=127.0.0.1:'+i.port,'--utxoindex','--covenant-index'])
        assert.ok(args.includes(arg));
      assert.ok(!args.some(a=>/reset|yes|wallet|mykai/i.test(a)));
    }
  });
}
test('existing Borsh source and TLS witness are supported for an independent indexer',()=>{
  const [item]=plan('indexer','mainnet',{mainnet:{primary:'ws://localhost:17110',witness:'wss://operator.example:8888'}});
  assert.equal(item.primary,core.local(17110));
  assert.equal(item.witness,'wss://operator.example:8888/');
});
test('rejects missing, unsafe, aliased, reused and wrong-network sources',()=>{
  for(const witness of [null,'','ws://localhost:38110','ws://[::1]:38110','ws://operator.example',
    'http://127.0.0.1:1111','wss://x:y@operator.example','wss://operator.example/?foo',
    core.local(38111),core.local(38796),core.local(38210),core.local(17210)])
    assert.throws(()=>plan('indexer','mainnet',{mainnet:{witness}}));
  assert.throws(()=>plan('both','both',{mainnet:sources.mainnet,'testnet-10':sources.mainnet}));
  assert.throws(()=>plan('both','mainnet',{mainnet:{...sources.mainnet,primary:core.local(17110)}}));
  assert.throws(()=>plan('node','testnet-14'));
  assert.throws(()=>plan('wallet','mainnet'));
});
test('two identical, old, unsynced or wrong-network node identities cannot start an index',()=>{
  const a={networkId:'mainnet',serverVersion:'2.3.0',p2pId:randomUUID(),isSynced:true};
  const b={...a,p2pId:randomUUID()};
  core.paired(a,b,'mainnet');
  for(const diff of [{p2pId:a.p2pId.toUpperCase()},{p2pId:'unknown'},{serverVersion:'2.1.0'},
      {networkId:'testnet-10'},{isSynced:false}])
    assert.throws(()=>core.paired(a,{...b,...diff},'mainnet'));
});
test('pause and resume cannot name, adopt or control MyKAI',()=>{
  const choice={network:'mainnet',product:'node'};
  const [item]=core.plan(choice);
  const read=name=>{assert.equal(name,'osp-node-mainnet');return item};
  assert.deepEqual(core.managedItems(choice,read),[item]);
  for(const change of [{name:'MyKAI Node'},{port:17110},{id:'testnet-10'},{cmd:'kaspad.exe'}])
    assert.throws(()=>core.managedItems(choice,()=>({...item,...change})));
  assert.throws(()=>core.managedItems(choice,()=>null));
  assert.throws(()=>core.managedItems({...choice,product:'MyKAI'},read));
});
test('complete preflight before creation, reverse registration on late failure',async()=>{
  const rows=plan(), events=[];
  const ops={
    preflight:i=>events.push('check '+i.name), create:i=>events.push('create '+i.name),
    start:i=>{if(i===rows[3])throw Error('startup')},
    undo:i=>events.push('undo '+i.name),record:()=>{}
  };
  await assert.rejects(core.activate(rows,ops),/rolled back/);
  assert.deepEqual(events,[...rows.map(i=>'check '+i.name),...rows.map(i=>'create '+i.name),
    ...rows.slice().reverse().map(i=>'undo '+i.name)]);
  events.length=0;
  await assert.rejects(core.activate(rows,{...ops,preflight:i=>{if(i===rows[3])throw Error('occupied')}}),/occupied/);
  assert.deepEqual(events,[]);
});
test('a race never gives ownership of another service and a failed undo remains visible',async()=>{
  const rows=plan(),undone=[],journal=[];
  await assert.rejects(core.activate(rows,{
    preflight(){},create:i=>{if(i===rows[2])throw Error('taken')},start(){},
    undo(i){undone.push(i);if(i===rows[1])throw Error('ownership changed')},
    record:step=>journal.push(step)
  }),/review osp-node-testnet-10/);
  assert.deepEqual(undone,[rows[1],rows[0]]);
  assert.equal(journal.at(-1),'manual recovery');
});
test('one verified Windows setup entry with a GUI confirmation and managed-app inventory',()=>{
  const src=readFileSync(join(__dirname,'..','setup','win-setup.cjs'),'utf8');
  assert.equal(src.match(/^async function main\(\)/gm).length,1);
  assert.match(src,/existingWindowsNode\(\)/);
  assert.match(src,/mykai/i);
  assert.match(src,/CurrentVersion\\Uninstall/);
  assert.match(src,/'YesNo','Warning','Button2'/);
  assert.doesNotMatch(src,/Stop-Process|taskkill|Set-ExecutionPolicy/i);
});
