'use strict';
// Exercise the production Windows lifecycle with in-memory file and OS boundaries.
// No real service, volume, shell command, listener or RPC connection is accessed.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join,win32}=require('node:path');
const vm=require('node:vm');
const core=require('../setup/core.cjs'),store=require('../setup/storage.cjs');
const file=process.env.PACKAGED_SETUP||join(__dirname,'../setup/win-setup.cjs');
const body=readFileSync(file,'utf8').split('\nmain().then(')[0];
const root='C:\\Program Files\\Token Depot Indexer 0.4.0-rc4';
const winDrive={kind:3,fs:'NTFS',drive:'T:',volume:'\\\\?\\Volume{e44d23f0-07fe-4327-916c-cfd1e6ff3223}\\',size:10**13,free:9*10**12};
const opt={...winDrive,network:'mainnet',product:'indexer',action:'install',sources:{mainnet:{witness:core.local(48980)},'testnet-10':{witness:core.local(48981)}}};
const idx='osp-indexer-mainnet',node='osp-node-mainnet';
function simulated(){
  const configs=new Map(),folders=new Map(),services=new Map(),calls=[];
  const spec={volumes:[winDrive],fault:null,clash:null};
  const fakefs={
    openSync(k,flag){assert.equal(flag,'wx');assert.ok(k.startsWith(root+'\\cfg\\')&&!configs.has(k));return k},
    writeSync(k,b){configs.set(k,b)},appendFileSync(k,b){assert.ok(configs.has(k));configs.set(k,configs.get(k)+b)},
    fsyncSync(){},closeSync(){},
    readFileSync(k){assert.ok(configs.has(k),k);return configs.get(k)},
    lstatSync(k){if(configs.has(k))return {};
      for(const p of folders.values())if(k===p||k===p+'\\mainnet.writer.lock'||k===p+'\\testnet-10.writer.lock')return {isDirectory:()=>true,ino:77n};
      throw Object.assign(Error('missing'),{code:'ENOENT'})},
    unlinkSync(k){assert.ok(k.startsWith(root+'\\cfg\\')&&configs.has(k));configs.delete(k)}
  };
  function execFileSync(bin,args){
    const [verb,name,...rest]=args;
    if(bin.endsWith('powershell.exe')){
      assert.match(args.at(-1),/Win32_Volume/);return JSON.stringify(spec.volumes);
    }
    assert.match(name,/^osp-(node|indexer)-(mainnet|testnet-10)$/);
    if(bin===root+'\\host.exe'){
      if(verb==='query')return JSON.stringify(services.get(name)||null);
      if(verb==='prepare'){
        const [drive,volume,tag]=rest;
        assert.equal(drive,'T:');assert.equal(volume,winDrive.volume);
        assert.ok(!folders.has(name));folders.set(name,store.location(name,{drive,volume,tag,inode:''}));return '';
      }
      assert.equal(verb,'check');assert.ok(folders.has(name));if(spec.missing)throw Error('disk removed');return '';
    }
    assert.equal(bin,'C:\\Windows\\System32\\sc.exe');calls.push(verb+' '+name);
    const svc=services.get(name);
    switch(verb){
      case 'create':assert.ok(!svc);services.set(name,{Name:name,PathName:rest[1],StartName:rest[5],State:'Stopped',StartMode:'Manual'});break;
      case 'start':if(name===spec.fault)throw Error('worker failed');Object.assign(svc,{ProcessId:55,State:'Running',Worker:true});break;
      case 'config':svc.StartMode=rest[1]==='disabled'?'Disabled':rest[1]==='demand'?'Manual':'Auto';break;
      case 'failure':case 'failureflag':break;
      case 'stop':svc.State='Stopped';break;
      case 'delete':assert.equal(svc.State,'Stopped');services.delete(name);break;
      default:assert.fail(verb);
    }
    return '';
  }
  const imports={'node:path':win32,'node:fs':fakefs,'node:child_process':{execFileSync},'node:os':{},'node:net':{},'node:timers/promises':{setTimeout:async()=>{}},
    'node:crypto':require('node:crypto'),'./core.cjs':core,'./storage.cjs':store};
  const app=vm.runInNewContext(body+'\nnodeStatus=async()=>"Syncing";available=port=>check(port);({apply,status})',
    {__dirname:root,process:{platform:'win32',env:{SystemRoot:'C:\\Windows'},argv:[]},
    require:id=>{assert.ok(Object.hasOwn(imports,id),id);return imports[id]},check:port=>assert.notEqual(port,spec.clash),
    fetch:async()=>({ok:false}),AbortSignal});
  return {app,folders,services,calls,configs,spec};
}
test('Windows Indexer on T keeps the preinstalled pilot alive through pause, resume, removal and reinstall',async()=>{
 const {app,services,folders,calls}=simulated();
 const pilot={PathName:'"C:\\Program Files\\Token Depot Mainnet\\service\\host.exe" '+node,State:'Running',ProcessId:35};
 services.set(node,pilot);
 await assert.rejects(app.apply({...opt,product:'both'}),/already exists/);
 assert.equal(calls.length,0);
 assert.match(await app.apply(opt),/Waiting for two synced/);
 const folder=folders.get(idx);
 for(const action of ['pause','resume','remove','install','remove'])await app.apply({...opt,action});
 assert.equal(folders.get(idx),folder);
 assert.deepEqual([...services.keys()],[node]);
 assert.equal(services.get(node).ProcessId,35);
 assert.ok(calls.every(c=>c.endsWith(' '+idx)));
});
test('Windows both networks starts four services, preserves data and allows Indexer-only removal',async()=>{
 const {app,folders,services}=simulated(),pair={...opt,network:'both',product:'both'};
 await app.apply(pair);assert.equal(services.size,4);assert.equal(new Set(folders.values()).size,4);
 assert.ok([...services.values()].every(s=>s.StartMode==='Auto'));
 await app.apply({...pair,action:'remove',product:'indexer'});
 assert.deepEqual([...services.keys()],[node,'osp-node-testnet-10']);
 await app.apply({...pair,action:'remove'});assert.equal(services.size,0);assert.equal(folders.size,4);
});
test('Windows late failure unwinds exactly the new services with state preserved',async()=>{
 const {app,spec,services,calls,folders}=simulated();spec.fault='osp-indexer-testnet-10';
 await assert.rejects(app.apply({...opt,network:'both',product:'both'}),/rolled back/);
 assert.equal(services.size,0);assert.equal(folders.size,4);
 assert.deepEqual(calls.filter(c=>c.startsWith('delete ')),['delete osp-indexer-testnet-10','delete '+idx,'delete osp-node-testnet-10','delete '+node]);
});
test('changed volume or a port collision prevents service creation',async()=>{
 const {app,spec,services,calls}=simulated();spec.clash=38796;
 await assert.rejects(app.apply({...opt,product:'both'}));assert.equal(calls.length,0);
 spec.volumes=[{...winDrive,volume:winDrive.volume.replace('e44','f44')}];
 await assert.rejects(app.apply(opt),/changed/);assert.equal(services.size,0);
});
test('foreign service or disconnected volume cannot redirect a resume',async()=>{
 const {app,spec,services,calls}=simulated();await app.apply(opt);await app.apply({...opt,action:'pause'});
 const prior=calls.length;spec.missing=true;
 await assert.rejects(app.apply({...opt,action:'resume'}),/original disk/);
 services.get(idx).PathName='"C:\\MyKAI\\kaspad.exe"';
 await assert.rejects(app.apply({...opt,action:'remove'}),/another installation/);
 assert.equal(calls.length,prior);
});
