import {isMainThread,workerData,Worker} from 'node:worker_threads';
import {setTimeout as delay} from 'node:timers/promises';
import {captureStep,journal} from './capture.mjs';

export async function collect({file,seed,url,reserve},signal){
  const {connect}=await import('./packages/td-covenant-index/chain.mjs');
  const {k}=await import('./packages/td-covenant-index/sdk.mjs');
  const store=journal(file,seed,{reserve});
  let rpc,retry=1000,width=64,lastLog=0;
  function log(event,extra){
    console.log(JSON.stringify({time:new Date().toISOString(),event,revision:store.head().revision,...extra}));
  }
  try{
    while(!signal?.aborted){
      let wait;
      try{
        rpc??=await connect(k,'mainnet',url);
        const identity=await rpc.identity();
        if(identity.networkId!=='mainnet'||!identity.isSynced||identity.serverVersion!=='2.3.0')
          throw Object.assign(Error('unexpected source'),{code:'CAPTURE_SOURCE'});
        const count=await captureStep(store,rpc,width);
        if(count&&(Date.now()-lastLog>=60000||retry>1000)){
          log('captured',{blocks:count});lastLog=Date.now();
        }
        retry=1000;
        width=count?Math.min(96,width*2):Math.min(4096,width*2);
        wait=count>=16?200:2500;
      }catch(e){
        const reason=/^CAPTURE_[A-Z_]+$/.test(e.code)?e.code:'CAPTURE_READ_OR_STORAGE';
        log('capture-held',{reason,retryMs:retry});
        await rpc?.close().catch(()=>{});rpc=undefined;
        wait=retry;retry=Math.min(30000,retry*2);width=Math.max(1,Math.floor(width/2));
      }
      await delay(wait);
    }
  }finally{store.close();await rpc?.close()}
}
if(!isMainThread&&workerData?.mode==='mainnet-capture')
  await collect(workerData);

export function startCapture(file,seed,url,log){
  journal(file,seed).close();
  const reader=journal(file,seed,{readOnly:true});
  let active=true,worker,retry;
  function launch(){
    worker=new Worker(new URL(import.meta.url),{workerData:{mode:'mainnet-capture',file,seed,url},
      resourceLimits:{maxOldGenerationSizeMb:384},env:{SystemRoot:process.env.SystemRoot||''}});
    worker.on('error',()=>log('capture-error',{}));
    worker.on('exit',()=>{
      if(active){log('capture-restarting',{});retry=setTimeout(launch,5000)}
    });
  }
  launch();
  return {summary:reader.summary,read:reader.read,async stop(){
    active=false;clearTimeout(retry);reader.close();await worker.terminate();
  }};
}
