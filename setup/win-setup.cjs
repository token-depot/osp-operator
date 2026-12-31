'use strict';
const {readFileSync,lstatSync,unlinkSync,
       openSync,closeSync,fsyncSync,writeSync,realpathSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const os=require('node:os'), net=require('node:net');
const {setTimeout:delay}=require('node:timers/promises');
const core=require('./core.cjs'),{need}=core;
const win=process.platform==='win32';
const root=__dirname, cfg=join(root,'cfg');
const sys=win?join(process.env.SystemRoot,'System32'):'/usr/bin';
const sc=join(sys,win?'sc.exe':'systemctl');
const ps=win?join(sys,'WindowsPowerShell','v1.0','powershell.exe'):'';
const file=i=>join(cfg,i.name+'.json');
const ctl=(...args)=>execFileSync(sc,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:320000});
const shell=(...args)=>execFileSync(ps,['-NoProfile','-NonInteractive',...args],
  {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const gui=win&&process.argv[2]==='gui';
function dialog(message,confirm=false){
  const program="Add-Type -AssemblyName System.Windows.Forms;"+
    "[Windows.Forms.MessageBox]::Show($env:OSP_MESSAGE,'Token Depot | Operator Setup',"+
    (confirm?"'YesNo','Warning','Button2'":"'OK','Information','Button1'")+
    ").ToString()";
  return execFileSync(ps,['-NoProfile','-NonInteractive','-STA','-Command',program],
    {encoding:'utf8',env:{...process.env,OSP_MESSAGE:message},stdio:['ignore','pipe','pipe']}).trim()==='Yes';
}
function existingWindowsNode(){
  // Only return a category. Do not read the operator's command lines,
  // wallets, app settings or node databases. HKCU is the elevated user.
  return shell('-Command',String.raw`
    $ErrorActionPreference='Stop'
    $running=@(Get-CimInstance Win32_Process -Property Name,ExecutablePath |
      Where-Object {$_.Name -match 'mykai|kdx|^kaspad\.exe$' -or $_.ExecutablePath -match 'mykai'})
    $apps=@(foreach($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
      'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
      'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')){
        if(Test-Path -LiteralPath $key){
          Get-ChildItem -LiteralPath $key | ForEach-Object { $_.GetValue('DisplayName') }
        }
    })
    if(($apps -match 'mykai') -or ($running | Where-Object {$_.Name -match 'mykai' -or $_.ExecutablePath -match 'mykai'})){'MyKAI'}
    elseif($running | Where-Object {$_.Name -match 'kdx'}){'KDX'}
    elseif($running){'Kaspad'}
  `);
}
function write(f,value){
  const fd=openSync(f,'wx',0o644);
  try{writeSync(fd,value);fsyncSync(fd)}finally{closeSync(fd)}
}
function exists(path){
  try{lstatSync(path);return true}catch(e){if(e.code==='ENOENT')return false;throw e}
}
function digest(f){return createHash('sha256').update(readFileSync(f)).digest('hex')}
function verify(){
  const pins=JSON.parse(readFileSync(join(root,'integrity.json')));
  for(const [rel,pin] of Object.entries(pins)){
    const path=join(root,rel);
    need(lstatSync(path).isFile() && digest(path)===pin,'Integrity check failed for '+rel);
  }
}
async function available(port){
  const s=net.createServer();
  await new Promise((resolve,reject)=>{
    s.on('error',()=>reject(Error('Port '+port+' is occupied. The current owner will be left alone.')));
    s.listen({host:'127.0.0.1',port,exclusive:true},()=>s.close(resolve));
  });
}
async function nodeStatus(i,detect=false){
  const {comparisonSdk}=await import('./index/packages/td-covenant-index/v11-sdk.mjs');
  const k=await comparisonSdk(), c=new k.RpcClient({networkId:i.id,url:core.local(i.port),encoding:k.Encoding.Borsh});
  try{
    await c.connect({strategy:'fallback',blockAsyncConnect:true,timeoutDuration:1200});
    const info=await c.getServerInfo();
    need(info.networkId===i.id&&info.serverVersion==='2.3.0'&&info.hasUtxoIndex===true,'Unexpected local node');
    if(detect)return {synced:info.isSynced===true};
    const peers=await c.getConnectedPeerInfo();
    return (info.isSynced?'Synced':peers.peerInfo.length?'Syncing':'Finding peers')+
      ' | '+peers.peerInfo.length+' peers | DAA '+info.virtualDaaScore;
  }catch{return null}finally{await c.disconnect().catch(()=>{});c.free()}
}

const store=require('./storage.cjs'),fs=require('node:fs');
const host=join(root,'host.exe'), meta=i=>join(cfg,i.name+'.volume.json');
function volumes(){
  const rows=shell('-Command',"$ErrorActionPreference='Stop'; $v=@(Get-CimInstance Win32_Volume -Filter 'DriveType=3' | Where-Object { $_.DriveLetter -and $_.FileSystem -eq 'NTFS' } | ForEach-Object { @{ drive=$_.DriveLetter;volume=$_.DeviceID;kind=$_.DriveType;fs=$_.FileSystem;size=$_.Capacity;free=$_.FreeSpace } }); ConvertTo-Json -Compress -InputObject $v");
  return JSON.parse(rows).filter(store.eligible).sort((a,b)=>a.drive.localeCompare(b.drive));
}
function svc(i){
  need(/^osp-(node|indexer)-(mainnet|testnet-10)$/.test(i.name),'Wrong service');
  return JSON.parse(execFileSync(host,['query',i.name],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000,windowsHide:true}));
}
function read(i){
  return core.managedItems({network:i.id,product:i.role},()=>JSON.parse(readFileSync(file(i),'utf8')))[0];
}
function ours(i){
  const s=svc(i);
  need(store.checkService(i,s,root)&&readFileSync(file(i),'utf8')===JSON.stringify(i),
    i.name+' belongs to another installation or changed. Left alone.');
  return s;
}
function location(i,drive){
  const loc=JSON.parse(readFileSync(meta(i),'utf8'));
  const dir=store.location(i.name,loc);
  need(!drive||drive.drive===loc.drive&&drive.volume.toLowerCase()===loc.volume.toLowerCase(),
    'Retained data for '+i.name+' is on '+loc.drive+' Reconnect its original drive. No new database created.');
  try{execFileSync(host,['check',i.name],{stdio:'pipe',timeout:15000})}
  catch{throw Error('Check the original disk and folder permissions for '+dir+'. No replacement created.')}
  return dir;
}
function register(i,drive){
  write(file(i),JSON.stringify(i));
  let made=false;
  try{
    ctl('create',i.name,'binPath=','"'+host+'" '+i.name,'start=','demand','obj=','NT SERVICE\\'+i.name,
      'DisplayName=','Token Depot '+i.role+' '+core.nets[i.id].label);
    made=true;ours(i);
    if(!exists(meta(i))){
      const loc={drive:drive.drive,volume:drive.volume,tag:require('node:crypto').randomBytes(12).toString('hex'),inode:''};
      const dir=store.location(i.name,loc);
      execFileSync(host,['prepare',i.name,loc.drive,loc.volume,loc.tag],{stdio:'pipe',timeout:15000});
      const st=lstatSync(dir,{bigint:true});
      need(st.isDirectory()&&st.ino>0n,'Failed to identify new data folder.');
      loc.inode=String(st.ino);
      write(meta(i),JSON.stringify(loc));
    }
    location(i,drive);
  }catch(e){
    if(made){need(ours(i).State==='Stopped','Unexpected start during installation. Check status.');ctl('delete',i.name)}
    unlinkSync(file(i));throw e;
  }
}
async function stop(i){
  let sent=false;
  if(ours(i).StartMode!=='Disabled')ctl('config',i.name,'start=','disabled');
  for(let t=Date.now()+150000;Date.now()<t;){
    const s=ours(i);
    if(s.State==='Stopped'&&s.StartMode==='Disabled')return;
    if(s.State==='Running'&&!sent){ctl('stop',i.name);sent=true}
    await delay(800);
  }
  throw Error(i.name+' still stopping. No forced termination. Check status.');
}
async function remove(i){
  await stop(i);
  need(ours(i).State==='Stopped','Stop incomplete');
  ctl('delete',i.name);
  unlinkSync(file(i));
}
async function ports(i){
  await available(i.port);
  if(i.role==='node')await available(core.nets[i.id].peer);
}
async function start(i){
  const dir=location(i);
  need(ours(i).State==='Stopped','Check status before resuming.');
  await ports(i);
  ctl('config',i.name,'start=','demand');
  ctl('failure',i.name,'reset=','86400','actions=','restart/30000/restart/120000/none/0');
  ctl('failureflag',i.name,'1');
  ctl('start',i.name);
  for(let until=Date.now()+70000; Date.now()<until;){
    await delay(1000);
    const s=ours(i);
    need(s.State!=='Stopped',i.name+' exited ('+s.ExitCode+'/'+s.ServiceSpecificExitCode+'). Check '+dir+'\\service.log');
    if(s.State!=='Running')continue;
    const ready=i.role==='node'?await nodeStatus(i):exists(join(dir,i.id+'.writer.lock'));
    if(!ready)continue;
    if(!s.Worker||ours(i).ProcessId!==s.ProcessId)continue;
    ctl('config',i.name,'start=','delayed-auto');return;
  }
  throw Error('Worker startup not confirmed. Review '+dir+'\\service.log');
}
async function status(){
  const lines=[];
  for(const id of core.networks('both'))for(const role of ['node','indexer']){
    const i={role,id,name:'osp-'+role+'-'+id};
    if(!exists(file(i))){
      if(exists(meta(i)))lines.push(i.name+' removed. Data kept on '+JSON.parse(readFileSync(meta(i),'utf8')).drive);
      continue;
    }
    try{
      const item=read(i),s=ours(item),dir=location(i);
      let msg=s.State+' / '+s.StartMode;
      if(s.State==='Running'){
        if(role==='node')msg+=' / '+(await nodeStatus(item)||'Waiting for local node');
        else msg+=' / '+await core.lookupStatus(item,fetch);
      }
      lines.push(i.name+'   '+msg+'\n'+dir);
    }catch(e){lines.push(i.name+'   '+e.message)}
  }
  return lines.join('\n\n')||'No services from this installer. Existing nodes are managed separately.';
}
async function detectMainnet(existing,rows){
  const prior=svc({name:'osp-node-mainnet'}),idx=svc({name:'osp-indexer-mainnet'});
  if(idx)return store.mainnetChoice({existing,rows,prior,idx,detected:[]});
  const candidates=new Set([38110,17110]);
  const detected=[];
  for(const port of candidates){
    const open=await new Promise(resolve=>{
      const socket=net.connect({host:'127.0.0.1',port});
      const finish=ok=>{socket.destroy();resolve(ok)};
      socket.setTimeout(900,()=>finish(false));
      socket.once('connect',()=>finish(true)).once('error',()=>finish(false));
    });
    if(!open)continue;
    const value=await Promise.race([nodeStatus({id:'mainnet',port},true),delay(4500,null)]);
    if(!value&&port===38110)return store.mainnetChoice({existing,rows,prior,idx,occupied:true,detected});
    if(value){detected.push({port,synced:value.synced});break}
  }
  let occupied=false;
  if(!detected.length)try{await available(38110);await available(38111)}catch{occupied=true}
  return store.mainnetChoice({existing,rows,prior,idx,occupied,detected});
}
function promptWindow(filename,options){
  return execFileSync(ps,['-NoProfile','-NonInteractive','-STA','-Command',readFileSync(join(root,filename),'utf8')],
    {encoding:'utf8',env:{...process.env,OSP_OPTIONS:JSON.stringify(options)},stdio:['ignore','pipe','pipe']}).trim();
}
async function quickInstall(plan,selection){
  const c=store.quickChoice(plan,selection.drive,selection.volume);
  const now=await detectMainnet('',volumes());
  need(!now.blocked&&now.product===plan.product&&now.port===plan.port,
    'Your node changed. Reopen Setup to review the new choice.');
  return apply(c,true);
}

async function friendlyStatus(){
  const lines=[];
  for(const role of ['node','indexer']){
    const name='osp-'+role+'-mainnet',label=role==='node'?'Mainnet node':'Mainnet Indexer';
    if(!exists(file({name})))continue;
    const item=read({name,id:'mainnet',role}),service=ours(item);
    location(item);
    if(service.State!=='Running'){lines.push(label+' is '+service.State.toLowerCase()+'.');continue}
    if(role==='node'){
      const node=await nodeStatus(item,true);
      lines.push(node?.synced?'Your new node has caught up.':'Your new node is starting or catching up.');
      continue;
    }
    const info=await core.lookupStatus(item),age=info.match(/^Snapshot \d+ is (\d+)s old/);
    lines.push(age?'Indexer running. Last update '+age[1]+' seconds ago.':
      /future/.test(info)?'Check your PC clock. Do not use the saved data.':
      'Waiting for fresh data from both nodes. Keep your node running and check again later. Saved data may be out of date.');
  }
  if(lines.length)return lines.join('\n\n');
  if(svc({name:'osp-indexer-mainnet'}))return 'Another installation manages your Indexer. Open its original Setup to check it.';
  return 'No Mainnet services installed by this version. Your other apps are managed separately.';
}
async function apply(c,quick=false){
  const requested=store.select(c), installing=c.action==='install';
  let items=requested;
  if(!installing){
    items=requested.filter(i=>exists(file(i))).map(read);
    need(items.length,'No matching services from this setup. Existing nodes are managed separately.');
    for(const i of items)ours(i);
  }
  let summary=c.action.toUpperCase()+'   |   '+items.map(i=>i.name).join(', ')+'\n\n';
  if(installing){
    const disk=store.choose(c,volumes(),items);
    summary+=disk.drive+'   '+(disk.size/1e12).toFixed(2)+' TB   |   '+Math.floor(disk.free/1e9)+' GB free\n';
    for(const i of items){
      if(svc(i)||exists(file(i)))throw Error(i.name+' already exists. '+(i.role==='node'?'Choose Indexer only to use the existing v2.3 node.':'Use Status to check it.'));
      if(exists(meta(i)))summary+='Reuse '+location(i,disk)+'\n';
      if(i.role==='indexer')summary+='\n'+i.primary+'   +   '+i.witness+'\n';
    }
    summary+='\nNew services start at boot. A new node uses disk, RAM and bandwidth to sync.';
  }else summary+='All service data and signing keys stay in place.';
  if(quick){
    summary='Install the '+(c.product==='both'?'new Mainnet node and Indexer':'Mainnet Indexer')+' on '+c.drive+'?\n\n'+
      (items.some(i=>exists(meta(i)))?'Your previous Token Depot data will be reused.\n\n':'')+
      'Verification with Token Depot is automatic. New services will start with Windows.';
  }
  if(gui&&!dialog(summary+'\n\nMyKAI and separately installed nodes stay untouched. Continue?',true))return;
  const lock=join(cfg,'in-progress');
  need(!exists(lock),'Another action is in progress or was interrupted. Check status before recovery.');
  write(lock,JSON.stringify({action:c.action,services:items.map(i=>i.name)}));
  try{
    if(installing){
      const drive=store.choose(c,volumes(),items);
      await core.activate(items,{
        async preflight(i){
          need(!svc(i)&&!exists(file(i)),i.name+' already registered. No changes made.');
          if(exists(meta(i)))location(i,drive);
          await ports(i);
        },
        record(stage,i){fs.appendFileSync(lock,'\n'+stage+' '+(i?.name||''))},
        create:i=>register(i,drive),start,undo:remove
      });
    }else if(c.action==='resume'){
      for(const i of items){location(i);need(ours(i).State==='Stopped','Pause the selection first.');await ports(i)}
      const started=[];
      try{for(const i of items){started.unshift(i);await start(i)}}catch(e){
        const failed=await Promise.allSettled(started.map(stop));
        need(!failed.some(r=>r.status==='rejected'),'Resume incomplete. Check status.');throw e
      }
    }else for(const i of items.reverse())await (c.action==='pause'?stop(i):remove(i));
  }finally{unlinkSync(lock)}
  if(quick&&gui)return 'Installed on '+c.drive+'. Open Setup and choose Check status any time.\n\n'+await friendlyStatus();
  return (c.action==='remove'?'Services removed. Data retained.':'Operation complete.')+'\n\n'+await status();
}
async function main(){
  need(win&&process.arch==='x64'&&Number(os.release().split('.')[2])>=22000,'Use Windows 11 x64.');
  need(lstatSync(cfg).isDirectory()&&realpathSync.native(cfg).toLowerCase()===cfg.toLowerCase(),'Unexpected settings folder.');
  verify();
  const [mode,data,confirm]=process.argv.slice(2);
  if(mode==='verify')return 'Package verified.';
  if(mode==='status')return status();
  if(mode==='volumes')return JSON.stringify(volumes());
  need(shell('-Command',"(Get-CimInstance Win32_Processor | Select-Object -First 1).Architecture")==='9'&&
       shell('-Command',"(Get-CimInstance Win32_OperatingSystem).ProductType")==='1','Use Windows 11 on an x64 PC.');
  if(mode==='apply'&&confirm==='--confirm')return apply(JSON.parse(Buffer.from(data,'base64').toString('utf8')));
  need(gui||mode==='inspect'||mode==='quick'&&confirm==='--confirm','Open Setup as administrator.');
  const rows=volumes(),existing=existingWindowsNode(),plan=await detectMainnet(existing,rows);
  if(mode==='inspect')return JSON.stringify({existing,product:plan.product,port:plan.port,blocked:plan.blocked});
  if(mode==='quick')return quickInstall(plan,JSON.parse(Buffer.from(data,'base64').toString('utf8')));
  const selected=promptWindow('simple.ps1',plan);
  if(!selected)return;
  if(selected==='status')return friendlyStatus();
  if(selected!=='more')return quickInstall(plan,JSON.parse(selected));
  const answer=promptWindow('choose.ps1',{rows,existing,hasPilot:!!svc({name:'osp-node-mainnet'})});
  if(!answer)return;
  const c=JSON.parse(answer);
  if(c.sources?.mainnet?.witness==='Automatic')c.sources.mainnet.witness=core.autoMain;
  return c.action==='status'?status():apply(c);
}
main().then(s=>{if(s){if(gui)dialog(s);else console.log(s)}}).catch(e=>{
  const m=e.status===21?'Drive identity or private folder creation failed. Check the original drive.':
    (e.message||String(e)).replace(/^Command failed: [^\n]+(?:powershell\.exe|sc\.exe)[^\n]*/i,'Windows operation failed.').slice(0,850);
  if(gui)dialog(m);else console.error(m);
  process.exitCode=1;
}).then(()=>process.exit(process.exitCode||0));
