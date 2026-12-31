// A Mainnet-only adapter for the built-in Token Depot confirmation service.
// The local node supplies the actual blocks. The other node derives the same
// normalized full blocks independently. We compare every byte via SHA-256.
import {setTimeout as delay} from 'node:timers/promises';
import {createHash,randomUUID} from 'node:crypto';
export const automatic='https://token-depot.com/api/osp/v1/mainnet/verify';
const valid=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const natural=n=>Number.isSafeInteger(n)&&n>0;
function require(ok){if(!ok)throw Error('Independent Mainnet verification unavailable or disagrees')}
export function fingerprint(removed,blocks){
  return createHash('sha256').update(JSON.stringify([removed,blocks])).digest('hex');
}
function checkHeader(h){
  require(h?.selected===true&&valid(h.hash)&&valid(h.parent)&&natural(h.time)&&natural(h.blue)&&natural(h.daa));
}
export async function exchange(body){
  const r=await fetch(automatic,{method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{'Content-Type':'application/json','Accept-Encoding':'identity'},body:JSON.stringify(body)});
  if(!r.ok){
    await r.body?.cancel();
    throw Object.assign(Error('Verification service unavailable'),{status:r.status});
  }
  const chunks=[];let length=0;
  for await(const chunk of r.body){
    length+=chunk.length;require(length<4096);chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}
export function remote(network,send=exchange){
  require(network==='mainnet');
  let peer,last,checked,closed=false;
  async function request(args){
    require(!closed);
    let data,nonce;
    for(let attempt=0;;attempt++){
      nonce=randomUUID();
      try{data=await send({...args,nonce});break}
      catch(error){
        if(attempt||error.status!==503)
          throw Object.assign(Error('Independent Mainnet connection unavailable'),{code:'OSP_UNAVAILABLE'});
        await delay(1300);
      }
    }
    const {identity,top,head}=data;
    require(data.nonce===nonce&&identity?.networkId===network&&identity.isSynced===true&&
      identity.serverVersion==='2.3.0'&&typeof identity.p2pId==='string'&&
      /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(identity.p2pId)&&
      (!peer||peer===identity.p2pId));
    checkHeader(top);
    require(natural(head?.daa)&&head.sink===top.hash&&top.daa<=head.daa&&
      Date.now()-top.time>=-15000&&Date.now()-top.time<45000);
    peer=identity.p2pId;last=data;
    return data;
  }
  return {
    endpointUrl:automatic,
    async identity(){
      if(!last||Date.now()-last.top.time>10000)await request({kind:'tip'});
      return last.identity;
    },
    async info(){require(last&&!closed);return last.head},
    async header(hash){
      require(valid(hash)&&!closed);
      if(last&&last.top.hash===hash)return last.top;
      const {header,top,head}=await request({kind:'header',hash});
      checkHeader(header);
      require(header.hash===hash&&top.blue-header.blue>=12&&header.daa<=head.daa);
      checked=hash;
      return header;
    },
    async probe(hash){
      // The server ran an actual path check. Never offer this adapter to
      // general replay functions as a substitute for a complete local path.
      require(!closed&&hash===checked&&last?.header?.hash===hash&&last.noRemovals===true);
      checked=undefined;
      return {removed:[]};
    },
    async attest(from,page,depth,parent){
      const tail=page.blocks.at(-1);
      require(depth===12&&valid(from)&&valid(tail?.hash)&&valid(parent.hash));
      const {proof,top,head}=await request({kind:'page',from,tail:tail.hash,count:page.blocks.length});
      checkHeader(proof?.base);checkHeader(proof?.last);
      for(const field of ['hash','parent','time','daa','blue'])
        require(proof.base[field]===parent[field]);
      const h=proof.last;
      require(h.hash===tail.hash&&h.time===tail.time&&h.daa===tail.daa&&
        h.parent===(page.blocks.at(-2)?.hash??parent.hash)&&h.daa<=head.daa&&top.blue-h.blue>=depth&&
        proof.digest===fingerprint(page.removed,page.blocks));
      return {count:page.blocks.length,blue:h.blue};
    },
    async close(){closed=true;last=checked=undefined}
  };
}
