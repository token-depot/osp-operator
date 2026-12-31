'use strict';
const fs=require('node:fs'),{join}=require('node:path'),net=require('node:net');
const {execFileSync}=require('node:child_process'),{createHash,randomUUID}=require('node:crypto');
const {createInterface}=require('node:readline/promises'),{setTimeout:delay}=require('node:timers/promises');
const core=require('./core.cjs'),{need}=core;
const root='/opt/td-osp',cfg='/etc/td-osp',files=i=>join(cfg,i.name+'.json'),unit=i=>'/etc/systemd/system/'+i.name+'.service';
const record=i=>join(cfg,i.name+'.disk'), exists=p=>!!fs.lstatSync(p,{throwIfNoEntry:false});
const run=(bin,...args)=>execFileSync(bin,args,{stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:320000}).trim();
const ctl=(...a)=>run('/usr/bin/systemctl',...a);
const write=(p,x)=>fs.writeFileSync(p,x,{flag:'wx',mode:0o644,flush:true});
const read=p=>fs.readFileSync(p,'utf8');
const account=i=>'td-'+i.name.slice(4);
const known=(name)=>/^osp-(node|indexer)-(mainnet|testnet-10)$/.test(name);
function trusted(p,dir=true){
 const s=fs.lstatSync(p);
 need((dir?s.isDirectory():s.isFile()&&s.nlink===1)&&s.uid===0&&!(s.mode&0o022)&&fs.realpathSync(p)===p,'Check owner and permissions for '+p);
}
function verify(){
 for(const d of ['/opt',root,'/etc','/etc/systemd/system'])trusted(d);
 const pins=JSON.parse(read(join(root,'integrity.json')));
 for(const [file,hash] of Object.entries(pins)){
   const p=join(root,file);trusted(p,false);
   need(createHash('sha256').update(fs.readFileSync(p)).digest('hex')===hash,'Package changed. Check '+file);
 }
}
function volume(base){
 need(base==='/var/lib'||/^\/mnt\/[A-Za-z0-9][A-Za-z0-9_-]{0,48}$/.test(base),'Choose /var/lib or a dedicated /mnt/name mount.');
 trusted(base==='/var/lib'?'/var':'/mnt');trusted(base);
 const find=key=>run('/usr/bin/findmnt','--noheadings','--raw','--output',key,'--target',base);
 const id=find('UUID'),kind=find('FSTYPE');
 need(/^(ext4|xfs|btrfs)$/.test(kind)&&/^[a-f0-9-]{16,64}$/i.test(id),'Choose a local filesystem with a persistent UUID.');
 if(base!=='/var/lib')need(find('TARGET')===base,'Mount the selected drive directly on '+base+' first.');
 return id;
}
function pin(i,base){
 const p=record(i);trusted(p,false);
 const d=JSON.parse(read(p));
 need(d.base===base&&volume(base)===d.uuid,'Reconnect the original data drive before starting '+i.name);
 const home=join(base,i.name),s=fs.lstatSync(home,{bigint:true});
 need(fs.realpathSync(home)===home&&s.isDirectory()&&String(s.ino)===d.ino&&String(s.uid)===d.uid&&
    String(s.gid)===d.gid&&(s.mode&0o077n)===0n&&d.uid!=='0'&&d.gid!=='0'&&
    run('/usr/bin/id','-u',account(i))===d.uid&&run('/usr/bin/id','-g',account(i))===d.gid,'Service folder or identity changed. Nothing replaced.');
 return home;
}
function accountInfo(i){
 const a=account(i);
 try{return run('/usr/bin/getent','passwd',a)}catch(e){if(e.status===2)return '';throw e}
}
function prepare(i,base,id){
 if(exists(record(i)))return pin(i,base);
 const a=account(i),home=join(base,i.name);
 need(volume(base)===id&&!exists(home)&&!accountInfo(i),'Storage or account changed.');
 run('/usr/sbin/useradd','--system','--user-group','--no-create-home','--home-dir',home,'--shell','/usr/sbin/nologin',a);
 const uid=run('/usr/bin/id','-u',a),gid=run('/usr/bin/id','-g',a);
 need(Number(uid)>0&&Number(gid)>0,'Invalid account.');
 fs.mkdirSync(home,{mode:0o700});fs.chownSync(home,Number(uid),Number(gid));
 const ino=String(fs.lstatSync(home,{bigint:true}).ino);
 write(record(i),JSON.stringify({base,uuid:id,ino,uid,gid}));
 return pin(i,base);
}
function service(i,base){
 const home=join(base,i.name),a=account(i);
 return core.systemd(i,root).replace('After=network-online.target','After=network-online.target\nRequiresMountsFor='+base)
 .replace('DynamicUser=yes\nUser='+i.name+'\nStateDirectory='+i.name+'\nStateDirectoryMode=0700',
   'User='+a+'\nGroup='+a+'\nReadWritePaths='+home+'\nExecStartPre='+root+'/node '+root+'/setup.cjs guard '+i.name)
 .replaceAll('/var/lib/'+i.name,home);
}
function state(i,key){return ctl('show',i.name+'.service','--property='+key,'--value')}
function owns(i){
 trusted(files(i),false);trusted(record(i),false);trusted(unit(i),false);
 const {base}=JSON.parse(read(record(i)));
 need(read(files(i))===JSON.stringify(i)&&read(unit(i))===service(i,base)&&state(i,'FragmentPath')===unit(i)&&
  !state(i,'DropInPaths')&&state(i,'User')===account(i)&&state(i,'NeedDaemonReload')==='no','Service ownership changed. Left '+i.name+' alone.');
}
async function free(i){
 for(const port of i.role==='node'?[i.port,core.nets[i.id].peer]:[i.port]){
  const server=net.createServer();
  await new Promise((ok,no)=>{server.once('error',()=>no(Error('Busy port '+port+'. No existing service changed.')));
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>server.close(ok))});
 }
}
function register(i,base,id){
 prepare(i,base,id);
 write(files(i),JSON.stringify(i));
 let made=false;
 try{write(unit(i),service(i,base));made=true;ctl('daemon-reload');owns(i)}
 catch(e){
   if(made&&read(unit(i))===service(i,base)){fs.unlinkSync(unit(i));ctl('daemon-reload')}
   fs.unlinkSync(files(i));throw e
 }
}
// Probe only the two local Mainnet defaults. A stalled or incompatible RPC
// is never a reason to stop another service or reuse its data.
function nodeInfo(i){
 try{
  const value=execFileSync('/usr/bin/setpriv',['--reuid=65534','--regid=65534','--clear-groups','--no-new-privs',
    root+'/node',root+'/setup.cjs','probe',i.id,String(i.port)],
    {timeout:5500,killSignal:'SIGKILL',encoding:'utf8',maxBuffer:4096,stdio:['ignore','pipe','ignore']});
  return JSON.parse(value.trim());
 }catch{return null}
}
async function probe(id,port){
 need(process.getuid()===65534&&Object.hasOwn(core.nets,id)&&
    [core.nets[id].rpc,core.nets[id].standard].includes(port),'Invalid probe');
 const {comparisonSdk}=await import('./index/packages/td-covenant-index/v11-sdk.mjs');
 const k=await comparisonSdk(),c=new k.RpcClient({networkId:id,url:core.local(port),encoding:k.Encoding.Borsh});
 try{
  await c.connect({strategy:'fallback',blockAsyncConnect:true,timeoutDuration:1400});
  const v=await c.getServerInfo();
  need(compatible(v,id),'Incompatible local source');
  console.log(JSON.stringify({synced:v.isSynced===true}));
 }finally{await c.disconnect().catch(()=>{});c.free()}
}
function compatible(v,id){return v?.networkId===id&&v.serverVersion==='2.3.0'&&v.hasUtxoIndex===true}
function ready(i,home){
 return i.role==='indexer'?exists(join(home,i.id+'.writer.lock')):!!nodeInfo(i);
}
function present(i){return exists(files(i))||exists(unit(i))||state(i,'LoadState')!=='not-found'}
function listening(port){
 return new Promise((resolve,reject)=>{
  const s=net.connect({host:'127.0.0.1',port});
  function done(ok){s.destroy();resolve(ok)}
  s.setTimeout(1200,()=>{s.destroy();reject(Error('Local connection timed out. Check port '+port))});
  s.once('connect',()=>done(true));
  s.once('error',e=>{if(e.code==='ECONNREFUSED')done(false);else reject(e)});
 });
}
async function automatic(){
 const [node]=core.plan({product:'node',network:'mainnet'});
 need(!present({name:'osp-indexer-mainnet'}),'Mainnet Indexer already configured. Run sudo osp-setup status.');
 for(const port of [node.port,core.nets.mainnet.standard]){
  if(!await listening(port))continue;
  const info=nodeInfo({...node,port});
  need(info,'Port '+port+' is busy. Check for Mainnet v2.3.0 Borsh with the UTXO index. No changes made.');
  return {product:'indexer',port,synced:info.synced};
 }
 need(!present(node),'Start your existing Mainnet node before automatic setup.');
 await free(node);
 return {product:'both',port:node.port};
}
function required(items){return items.reduce((v,i)=>v+(i.role==='node'?100:16),20)}
function drive(base){
 const uuid=volume(base),s=fs.statfsSync(base,{bigint:true});
 return {base,uuid,free:Number(s.bavail*s.bsize>>30n),size:Number(s.blocks*s.bsize>>30n)};
}
function drives(){
 const paths=['/var/lib'];
 if(exists('/mnt')){
  trusted('/mnt');
  for(const p of fs.readdirSync('/mnt').sort())if(/^[A-Za-z0-9][A-Za-z0-9_-]{0,48}$/.test(p))paths.push('/mnt/'+p);
 }
 const rows=[];
 for(const p of paths)try{rows.push(drive(p))}catch{/* skip unmounted, unreadable or unsafe directories */}
 return rows;
}
function checkDrive(row,gib){
 const current=drive(row.base);
 need(current.uuid===row.uuid,'The selected drive changed. Reconnect the original drive.');
 need(current.free>=gib,'Allow '+gib+' GiB on '+row.base);
}
async function wizard(rl){
 const ask=async label=>(await rl.question(label)).trim();
 const pick=async(label,values)=>{
  const n=await ask(label+' [1] ')||'1';
  need(/^[1-9][0-9]*$/.test(n)&&Number(n)<=values.length,'Choose a listed number.');
  return values[Number(n)-1];
 };
 console.log('Token Depot   /   Ubuntu 24.04   /   Unsigned operator pilot');
 const simple=await pick('1 Mainnet automatic   2 More options',[true,false]);
 let product,network='mainnet',detected;
 const sources={};
 if(simple){
  detected=await automatic();product=detected.product;
  sources.mainnet={primary:core.local(detected.port),witness:core.autoMain};
  console.log(product==='both'?'Node + Indexer. No node detected on the default ports. A separate v2.3.0 node will sync.':
    'Indexer only. Reusing the '+(detected.synced?'synced':'syncing')+' v2.3.0 node on port '+detected.port+'. It stays under its current manager.');
  console.log('Using a different port? Cancel and choose More options.');
 }else{
  product=await pick('1 Indexer only   2 Node + Indexer   3 Node only',['indexer','both','node']);
  network=await pick('1 Mainnet   2 Testnet-10   3 Both networks',['mainnet','testnet-10','both']);
  if(product!=='node')for(const id of core.networks(network)){
   const def=core.local(core.nets[id].rpc);
   const primary=product==='both'?def:await ask(id+' local Borsh ['+def+'] ')||def;
   const witness=id==='mainnet'?(await ask('Mainnet verifier [Enter for Token Depot or type independent Borsh] ')||core.autoMain):
     await ask('Testnet-10 independent Borsh witness: ');
   sources[id]={primary,witness};
  }
 }
 if(sources.mainnet?.witness===core.autoMain)console.log('Mainnet verification connects to Token Depot over HTTPS automatically.');
 const gib=required(core.plan({product,network,sources})),rows=drives();
 need(rows.length,'No suitable local drive. Check /var/lib or mount a local data drive under /mnt/name.');
 console.log('Choose a data drive with at least '+gib+' GiB free. No formatting.');
 rows.forEach((r,n)=>console.log(n+1,r.base,r.size+' GiB total, '+r.free+' GiB free'+(r.free<gib?' (too small)':'')));
 const row=await pick('Drive number',rows);
 console.log('New services start at boot. Retained data on the original drive will be reused.');
 if(product!=='node')console.log('Publishing needs two distinct synced sources. New coverage begins near the current tip.');
 await install(product,network,row,sources,async()=>{
   if(await ask('Type INSTALL to continue, or Enter to cancel: ')!=='INSTALL'){console.log('Cancelled. No services changed.');return false}
   if(simple){
    const now=await automatic();
    need(now.product===detected.product&&now.port===detected.port,'Local node changed. Review setup again.');
   }
   return true;
 });
}
function directory(i){return pin(i,JSON.parse(read(record(i))).base)}
async function start(i){
 owns(i);const home=directory(i);await free(i);
 need(state(i,'ActiveState')!=='active','Service already active.');
 ctl('start',i.name+'.service');
 for(let t=Date.now()+60000;Date.now()<t;){
  await delay(1100);
  need(state(i,'ActiveState')==='active','Startup failed. Check journalctl -u '+i.name);
  if(await ready(i,home)){
   const pid=Number(state(i,'MainPID'));
   need(pid>1&&fs.realpathSync('/proc/'+pid+'/exe')===core.commands(i,root,home,false)[0],'Wrong service worker.');
   ctl('enable',i.name+'.service');return
  }
 }
 throw Error(i.name+' startup timed out.');
}
function stop(i){
 owns(i);ctl('disable','--now',i.name+'.service');
 need(['inactive','failed'].includes(state(i,'ActiveState'))&&state(i,'MainPID')==='0','Still stopping. Keep data.');
}
function remove(i){
 stop(i);owns(i);fs.unlinkSync(unit(i));fs.unlinkSync(files(i));ctl('daemon-reload');
}
function selected(product,network){
 return core.managedItems({product,network},name=>exists(files({name}))?JSON.parse(read(files({name}))):null);
}
async function status(){
 for(const role of ['node','indexer'])for(const id of core.networks('both')){
  const name='osp-'+role+'-'+id;
  if(!exists(files({name}))){if(exists(record({name})))console.log(name,'removed, data retained');continue}
  const [i]=selected(role,id);owns(i);
  const s=state(i,'ActiveState'),home=directory(i);
  let msg='';
  if(s==='active'&&role==='indexer')msg=await core.lookupStatus(i);
  if(s==='active'&&role==='node'){const v=nodeInfo(i);msg=v?(v.synced?'v2.3.0 synced':'v2.3.0 waiting for sync'):'waiting for RPC'}
  console.log(name,s,home,msg);
 }
}
async function install(product,network,row,sources,review){
 const items=core.plan({product,network,sources}),{base,uuid:id}=row;
 checkDrive(row,required(items));
 const preflight=async i=>{
   need(volume(base)===id&&!exists(files(i))&&!exists(unit(i))&&state(i,'LoadState')==='not-found','Existing service or settings for '+i.name+'. Use Indexer only with an existing node.');
   if(exists(record(i)))pin(i,base);
   else need(!exists(join(base,i.name))&&!exists('/var/lib/private/'+i.name)&&!accountInfo(i),'Data or account already exists. No overwrite.');
   await free(i);
 };
 for(const i of items){await preflight(i);console.log(i.name,join(base,i.name),i.primary||'',i.witness||'')}
 if(!await review())return;
 checkDrive(row,required(items));
 const log=join(cfg,'setup-'+randomUUID()+'.jsonl');
 await core.activate(items,{preflight,create:i=>register(i,base,id),start,undo:remove,
   record:(stage,i)=>fs.appendFileSync(log,JSON.stringify({stage,name:i?.name})+'\n',{mode:0o600})});
}
async function main(){
 const [action='install',product,network,confirm]=process.argv.slice(2);
 need(root===__dirname&&process.arch==='x64'&&process.platform==='linux','Ubuntu 24.04 amd64 required.');
 if(action==='probe')return probe(product,Number(network));
 if(action==='guard'){
   need(known(product)&&process.getuid()!==0,'Invalid service');
   const i=JSON.parse(read(files({name:product})));
   need(i.name===product&&JSON.stringify(core.plan({product:i.role,network:i.id,sources:{[i.id]:i}})[0])===JSON.stringify(i),'Unexpected settings');
   need(process.cwd()===directory(i)&&process.getuid()===Number(JSON.parse(read(record(i))).uid),'Unexpected data directory');
   return
 }
 need(process.getuid()===0,'Run sudo osp-setup');
 const release=read('/etc/os-release');
 need(/^ID=ubuntu$/m.test(release)&&/^VERSION_ID="24\.04"$/m.test(release),'Use Ubuntu 24.04 LTS amd64.');
 verify();
 if(action==='verify')return console.log('Package integrity verified');
 if(!exists(cfg))fs.mkdirSync(cfg,{mode:0o755});
 trusted(cfg);
 if(action==='status')return status();
 const lock=join(cfg,'in-progress');
 write(lock,JSON.stringify({action,pid:process.pid}));
 try{
  if(action==='install'){
   need(process.stdin.isTTY,'Run the interactive installer in a terminal.');
   const rl=createInterface({input:process.stdin,output:process.stdout});
   try{await wizard(rl)}finally{rl.close()}
  }else{
   need(['pause','resume','remove'].includes(action)&&confirm==='--confirm','Use osp-setup pause|resume|remove node|indexer|both mainnet|testnet-10|both --confirm');
   const items=selected(product,network);
   for(const i of items)owns(i);
   if(action==='resume'){
     for(const i of items){directory(i);need(state(i,'ActiveState')==='inactive','Pause first');await free(i)}
     const attempted=[];
     try{for(const i of items){attempted.unshift(i);await start(i)}}catch(e){for(const i of attempted)stop(i);throw e}
   }else for(const i of items.reverse())(action==='remove'?remove:stop)(i);
  }
 }finally{fs.unlinkSync(lock)}
 await status();
}
main().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)});
