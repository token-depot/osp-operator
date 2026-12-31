'use strict';
const {join}=require('node:path');
const autoMain='https://token-depot.com/api/osp/v1/mainnet/verify';
const nets=Object.freeze({
  mainnet:{label:'Mainnet',rpc:38110,peer:38111,lookup:38796,standard:17110},
  'testnet-10':{label:'Testnet-10',rpc:38210,peer:38211,lookup:38797,standard:17210}
});
function need(ok,message){if(!ok)throw Error(message)}
function choices(choice,list){
  need(choice==='both'||list.includes(choice),'Choose '+[...list,'both'].join(', '));
  return choice==='both'?list:[choice];
}
function networks(s){return choices(s,Object.keys(nets))}
function products(s){return choices(s,['node','indexer'])}
function local(port){return 'ws://127.0.0.1:'+port+'/'}
function endpoint(s,localOnly=false){
  need(typeof s==='string'&&s.length<=240&&/^(?:ws|wss):\/\/[a-zA-Z0-9.:[\]-]+\/?$/.test(s),
       'Use a bare loopback WS or remote WSS address with port. No credentials, query or path.');
  const url=new URL(s);
  if(['localhost','[::1]','127.0.0.1'].includes(url.hostname)){
    need(url.protocol==='ws:'&&Number(url.port)>=1024,'Specify a loopback WS port above 1023.');
    return local(Number(url.port));
  }
  need(!localOnly && url.protocol==='wss:' && url.hostname.includes('.') &&
    /^[a-z0-9.-]+$/.test(url.hostname),'Primary must be local. Remote witnesses require WSS.');
  return url.href;
}
function plan({network,product,sources={}}){
  const ids=networks(network), roles=products(product), result=[],urls=new Set();
  for(const role of roles)for(const id of ids){
    const net=nets[id],item={role,id,name:'osp-'+role+'-'+id};
    if(role==='indexer'){
      const src=sources[id]||{};
      const primary=endpoint(src.primary||local(net.rpc),true), witness=id==='mainnet'&&src.witness===autoMain?autoMain:endpoint(src.witness);
      if(roles.includes('node'))need(primary===local(net.rpc),'Use the selected managed primary.');
      for(const url of [primary,witness]){
        need(!urls.has(url),'Every primary and witness must be distinct, including across networks.');
        urls.add(url);
        for(const [other,profile] of Object.entries(nets)){
          if(other!==id)need(url!==local(profile.rpc)&&url!==local(profile.standard),'Opposite network RPC port.');
          need(url!==local(profile.peer)&&url!==local(profile.lookup),'A peer or lookup is not a Borsh source.');
        }
      }
      item.primary=primary;item.witness=witness;item.port=net.lookup;
    }else item.port=net.rpc;
    result.push(item);
  }
  return result;
}
// Reconstruct only fixed names from the UI. Reject an edited name, role,
// network, port or extra arguments before any service control operation.
function managedItems(choice,read){
  const items=[];
  for(const role of products(choice.product))for(const id of networks(choice.network)){
    const name='osp-'+role+'-'+id;
    const stored=read(name);
    if(stored===null)continue;
    const [item]=plan({product:role,network:id,sources:{[id]:stored}});
    need(JSON.stringify(stored)===JSON.stringify(item),'Unexpected service configuration for '+name);
    items.push(item);
  }
  need(items.length>0,'No matching Operator Setup services. MyKAI and other nodes are managed separately.');
  return items;
}
function nodeArgs(id,home){
  const n=nets[id];need(Object.hasOwn(nets,id),'Unrecognized network');
  return [...(id==='testnet-10'?['--testnet','--netsuffix=10']:[]),'--appdir='+home,
    '--listen=127.0.0.1:'+n.peer,'--maxinpeers=0','--outpeers=5','--disable-upnp','--nogrpc',
    '--rpclisten-borsh=127.0.0.1:'+n.rpc,'--utxoindex','--covenant-index','--nologfiles'];
}
function commands(item,root,home,win){
  if(item.role==='node')return [join(root,win?'kaspad.exe':'kaspad'),...nodeArgs(item.id,home)];
  return [join(root,win?'node.exe':'node'),join(root,'index','managed.mjs'),'run',item.id];
}
function systemd(item,root){
  const args=commands(item,root,'/var/lib/'+item.name,false);
  return '[Unit]\nDescription=Token Depot '+item.role+' '+nets[item.id].label+
    '\nWants=network-online.target\nAfter=network-online.target\nStartLimitIntervalSec=600\nStartLimitBurst=4\n\n'+
    '[Service]\nType=exec\nDynamicUser=yes\nUser='+item.name+'\nStateDirectory='+item.name+
    '\nStateDirectoryMode=0700\nEnvironment=HOME=/var/lib/'+item.name+'\nWorkingDirectory=/var/lib/'+item.name+'\nExecStart='+args.join(' ')+
    '\nRestart=on-failure\nRestartSec=30\nKillSignal=SIGINT\nTimeoutStopSec=300\n'+
    'LimitNOFILE=65536\nUMask=0077\nNoNewPrivileges=yes\nPrivateTmp=yes\nPrivateDevices=yes\n'+
    'ProtectSystem=strict\nProtectHome=yes\nProtectKernelModules=yes\nProtectKernelTunables=yes\n'+
    'ProtectControlGroups=yes\nCapabilityBoundingSet=\nRestrictSUIDSGID=yes\n'+
    'RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK\nIPAddressDeny=169.254.169.254/32\n'+
    'LogRateLimitIntervalSec=60\nLogRateLimitBurst=250\n\n[Install]\nWantedBy=multi-user.target\n';
}
function paired(a,b,id){
  need(Object.hasOwn(nets,id),'Unrecognized network');
  for(const src of [a,b]){
    need(src.networkId===id&&src.serverVersion==='2.3.0','Expected Kaspa v2.3.0 on '+id);
    need(src.isSynced===true,'Waiting for synchronized sources');
    need(typeof src.p2pId==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(src.p2pId),
         'Missing source identity');
  }
  need(a.p2pId.toLowerCase()!==b.p2pId.toLowerCase(),'Both endpoints use the same node');
}
// A saved head survives losing either source. Status describes recency only.
function headAge(m,id,now=Date.now()){
  const b=m?.body,t=b?.stamp?.time,n=b?.sequence;
  need(b?.network===id&&Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(t)&&t>0&&
       typeof m.signature==='string'&&m.signature.length>0,'Missing head');
  const age=Math.floor((now-t)/1000);
  const value='Snapshot '+n;
  if(age< -5)return value+' has a future timestamp. Check the clock. Do not use it.';
  if(age>90)return 'Waiting for two synced v2.3 sources or a new publication. Cached snapshot '+n+' is '+age+'s old. Do not use it.';
  return value+' is '+Math.max(0,age)+'s old. Verify its signature and source agreement before use.';
}
async function lookupStatus(i,request=fetch){
  try{
    const url='http://127.0.0.1:'+i.port+'/covenant-index/v2/'+i.id+'/head';
    const r=await request(url,{redirect:'error',signal:AbortSignal.timeout(2200)});
    need(r.ok,'No head');
    const chunks=[];let count=0;
    for await(const v of r.body){
      count+=v.length;need(count<=65536,'Oversize head');chunks.push(v);
    }
    return headAge(JSON.parse(Buffer.concat(chunks)).manifest,i.id);
  }catch{return 'Waiting for two synced v2.3 sources or initial publication'}
}
// Journal the intent before each service change. Only a successful create confers ownership.
async function activate(items,ops){
  for(const item of items)await ops.preflight(item);
  const created=[];
  try{
    for(const item of items){
      await ops.record('preparing',item);
      await ops.create(item);
      created.push(item);
      await ops.record('registered',item);
      await ops.start(item);
      await ops.record('started',item);
    }
    await ops.record('complete',null);
  }catch(err){
    const held=[];
    for(const item of created.reverse()){
      try{await ops.undo(item)}catch{held.push(item.name)}
    }
    await ops.record(held.length?'manual recovery':'rolled back',null);
    throw Error(err.message+' — '+(held.length?'review '+held.join(', '):'new services rolled back; data kept'));
  }
}
module.exports={autoMain,headAge,lookupStatus,managedItems,need,nets,networks,products,local,endpoint,plan,nodeArgs,commands,systemd,paired,activate};
