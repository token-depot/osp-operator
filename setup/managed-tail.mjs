import {startCapture} from './capture-worker.mjs';

// This adapter is appended to the verified upstream operator at packaging time.
// The service account has one private root, one fixed config and no shell inputs.
import {remote,automatic} from './mainnet-witness.mjs';
function witnessConnection(k,id,url){
  if(url===automatic)return remote(id);
  return connect(k,id,url);
}
import core from '../core.cjs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
const win=process.platform==='win32';
function protectedPath(path,st){
  if(!win)return st.uid===process.getuid() && !(st.mode&0o077);
  // Service root DACL set by setup. Child objects must be inheriting, with
  // no allow entry for another user. Never rely on POSIX modes on Windows.
  const expected='osp-indexer-'+network;
  const helper=fileURLToPath(new URL('../host.exe',import.meta.url));
  try{
    execFileSync(helper,['private',expected,path],{timeout:30000,stdio:'ignore',windowsHide:true});
  }catch{throw Error('Service account or private folder validation failed. Keep the original disk and permissions.')}
  return true;
}
async function verifyPair(a,b){
  const [left,right]=await Promise.all([a.identity(),b.identity()]);
  core.paired(left,right,network);
}
async function managed(){
  check(command==='run' && Object.hasOwn(core.nets,network) && !extra,'Bad service parameters');
  const cfgPath=win?new URL('../cfg/osp-indexer-'+network+'.json',import.meta.url)
                   :'/etc/td-osp/osp-indexer-'+network+'.json';
  const cfg=JSON.parse(readFileSync(cfgPath));
  const [item]=core.plan({product:'indexer',network,sources:{[network]:cfg}});
  check(item.id===cfg.id && item.name===cfg.name && item.port===cfg.port,'Service mismatch');
  privateDir(home);
  const target=join(home,network), dbfile=join(target,network+'.db');
  const first=!existsSync(target);
  if(first)check(!readdirSync(home).some(f=>f.startsWith('.'+network+'-init-')||f==='initialized'),
    'Interrupted or missing state. Preserve keys and recover manually.');
  const lock=new DatabaseSync(join(home, network+'.writer.lock'));
  try{
    lock.exec('BEGIN EXCLUSIVE');
    let a,b;
    if(first){
      while(true){
        try{
          a=await connect(k,network,item.primary);
          b=await witnessConnection(k,network,item.witness);
          await verifyPair(a,b);
          try{await init(target,a,b)}catch(error){
            // Retry a lost HTTPS connection only before creating any local state.
            if(error.code!=='OSP_UNAVAILABLE'||existsSync(target)||
               readdirSync(home).some(f=>f.startsWith('.'+network+'-init-'))){
              await a.close();await b.close();throw Object.assign(error,{initialization:true});
            }
            throw error;
          }
          break;
        }catch(e){
          if(e.initialization)throw e;
          await a?.close();await b?.close();a=b=null;
          log('waiting',{reason:String(e.message).includes('same node')?'duplicate source':'check both synchronized v2.3.0 sources'});
          await delay(30000);
        }
      }
      await a.close();await b.close();
    }
    privateDir(target);file(dbfile);
    const receipt=join(home,'initialized');
    if(!existsSync(receipt))writeFileSync(receipt,network,{flag:'wx',mode:0o600,flush:true});
    check(readFileSync(file(receipt),'utf8')===network,'Wrong state receipt');
    const server=serve(home,item.port);
    try{await follow(target,dbfile,item.primary,item.witness)}
    finally{server.closeAllConnections();server.close()}
  }finally{lock.close()}
}
// The SDK can keep background handles open after follow has drained both
// peers. Finish only once its ledger, HTTP server and writer lock are closed.
managed().catch(e=>{console.error(String(e.message).includes('://')?'Source configuration failed':e.message);process.exitCode=1}).then(()=>process.exit(process.exitCode||0));
