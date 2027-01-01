// Mainnet local evidence only. No keys, exports, signer or witness connection.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {existsSync,statfsSync,writeFileSync,readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {serialize,deserialize} from 'node:v8';

const valid=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function require(ok,code='CAPTURE_CONFLICT'){
  if(!ok)throw Object.assign(Error(code),{code});
}
const digest=(prev,bytes)=>createHash('sha256').update(prev).update(bytes).digest('hex');
// Preserve BigInt amounts, optional undefined fields and array positions.
// Use the pinned runtime's structured clone format, then checksum compressed bytes.
const encode=object=>{
  const bytes=serialize(object);
  require(bytes.length<128*1024*1024,'CAPTURE_DENSE');
  return deflateRawSync(bytes,{level:2});
};
const decode=b=>deserialize(inflateRawSync(b,{maxOutputLength:128*1024*1024}));
const fields='hash,prev,n,body,checksum';
function unpack(row){
  require(row&&row.checksum===digest(row.prev,row.body),'CAPTURE_DAMAGED');
  const {block,accepted}=decode(row.body);
  require(block.hash===row.hash&&accepted.length===row.n&&Array.isArray(block.transactions),'CAPTURE_DAMAGED');
  return {block,accepted};
}
export function journal(file,seed,{readOnly=false,reserve=2600*1024**2}={}){
  const marker=file+'.origin';
  require(valid(seed)&&Number.isSafeInteger(reserve)&&reserve>=0);
  const exists=existsSync(file);
  require(exists||(!readOnly&&!existsSync(marker)),'CAPTURE_MISSING');
  const db=new DatabaseSync(file,{readOnly});
  function tx(body,write=false){
    db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
    try{const r=body();db.exec('COMMIT');return r}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function room(){
    const {bavail,bsize}=statfsSync(dirname(file));
    require(bavail*bsize>reserve+128*1024**2,'CAPTURE_SPACE');
  }
  const head=()=>db.prepare('SELECT * FROM cursor WHERE id=1').get();
  const at=h=>db.prepare('SELECT '+fields+',active FROM evidence WHERE hash=?').get(h);
  try{
    db.exec('PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;');
    if(!readOnly){
      db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
      if(!exists)tx(()=>{
        room();
        db.exec(`CREATE TABLE cursor(id INTEGER PRIMARY KEY CHECK(id=1),origin TEXT,tip TEXT,revision INTEGER) STRICT;
          CREATE TABLE evidence(hash TEXT PRIMARY KEY,prev TEXT NOT NULL,n INTEGER NOT NULL,body BLOB NOT NULL,
            checksum TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN (0,1))) STRICT;
          CREATE UNIQUE INDEX one_child ON evidence(prev) WHERE active=1;`);
        db.prepare('INSERT INTO cursor VALUES(1,?,?,0)').run(seed,seed);
      },true);
    }
    const {origin,tip}=head();
    require(valid(origin)&&valid(tip),'CAPTURE_DAMAGED');
    if(!existsSync(marker)&&!readOnly&&origin===seed)
      writeFileSync(marker,origin,{flag:'wx',mode:0o600,flush:true});
    require(readFileSync(marker,'utf8')===origin,'CAPTURE_ORIGIN');
    if(origin!==tip){const last=at(tip);require(last?.active===1,'CAPTURE_DAMAGED');unpack(last)}
  }catch(e){db.close();throw e}
  function parent(from,removed){
    let h=from;
    for(const hash of removed){
      require(h===hash,'CAPTURE_FORK');
      const row=at(h);
      require(row?.active===1,'CAPTURE_DEEP_FORK');
      unpack(row);
      h=row.prev;
    }
    return h;
  }
  function append(token,removed,records){
    room();
    require(records.length>0);
    const items=records.map(({block,accepted})=>{
      const body=encode({block,accepted});
      require(body.length<128*1024**2&&valid(block.hash));
      return {block,accepted,body};
    });
    return tx(()=>{
      const now=head();
      require(now.tip===token.tip&&now.revision===token.revision,'CAPTURE_STALE');
      let prev=parent(now.tip,removed);
      for(const hash of removed)
        db.prepare('UPDATE evidence SET active=0 WHERE hash=?').run(hash);
      const add=db.prepare('INSERT INTO evidence VALUES(?,?,?,?,?,1)');
      for(const {block,accepted,body} of items){
        const h=block.hash,old=at(h);
        require(h!==now.origin&&!removed.includes(h));
        if(old){
          require(old.prev===prev&&!old.active&&old.checksum===digest(prev,body));
          unpack(old);
          db.prepare('UPDATE evidence SET active=1 WHERE hash=?').run(h);
        }else add.run(h,prev,accepted.length,body,digest(prev,body));
        prev=h;
      }
      db.prepare('UPDATE cursor SET tip=?,revision=revision+1 WHERE id=1').run(prev);
      return head();
    },true);
  }
  // Build a bounded count from previously cross-checked groups. The path still
  // comes from a current node probe. A peer must independently derive the page.
  function summary(base,path,width){
    return tx(()=>{
      let prev=base,count=0,bytes=0;
      const added=[],sizes=[];
      const next=db.prepare('SELECT hash,n,length(body) AS bytes FROM evidence WHERE prev=? AND active=1');
      for(const hash of path.added.slice(0,Math.min(96,width))){
        const row=next.get(prev);
        if(!row)break;
        require(row.hash===hash,'CAPTURE_MISMATCH');
        if(added.length&&(count+row.n>6000||bytes+row.bytes>8*1024**2))break;
        added.push(hash);sizes.push(row.n);prev=hash;count+=row.n;bytes+=row.bytes;
      }
      require(added.length,'CAPTURE_WAIT');
      return {added,sizes,removed:[...path.removed]};
    });
  }
  function read(base,summary){
    return tx(()=>{
      const blocks=[];
      let prev=base;
      const next=db.prepare('SELECT '+fields+' FROM evidence WHERE prev=? AND active=1');
      for(const [i,hash] of summary.added.entries()){
        const row=next.get(prev);
        if(!row)break;
        require(row.hash===hash&&row.n===summary.sizes[i],'CAPTURE_MISMATCH');
        const {block,accepted}=unpack(row);
        if(summary.ids)require(same(summary.ids[i],accepted.map(t=>t.verboseData.transactionId)),'CAPTURE_MISMATCH');
        blocks.push(block);
        prev=hash;
      }
      require(blocks.length,'CAPTURE_WAIT');
      return {blocks,removed:[...summary.removed]};
    });
  }
  return {head,room,parent,append,summary,read,record:h=>unpack(at(h)),close:()=>db.close()};
}

// V2 bodies, then an ordered V1 transaction-ID read over the same path.
// All requests are local. A race, pruning gap or incomplete reply commits nothing.
export async function captureStep(store,rpc,width=64){
  store.room();
  const token=store.head(),from=token.tip;
  const header=await rpc.header(from);
  const top=await rpc.header((await rpc.info()).sink);
  require(header.hash===from&&Number.isSafeInteger(top.blue),'CAPTURE_GAP');
  if(header.selected&&top.blue-header.blue<=12)return 0;
  const window=BigInt(Math.max(12,top.blue-header.blue-width));
  const full=await rpc.prefix(from,window,true);
  if(!full.blocks.length)return 0;
  const prev=store.parent(from,full.removed);
  const first=await rpc.header(full.blocks[0].hash);
  require(first.selected&&first.parent===prev,'CAPTURE_GAP');
  const end=full.blocks.at(-1),last=await rpc.header(end.hash);
  const after=await rpc.header((await rpc.info()).sink);
  require(last.hash===end.hash&&last.selected&&last.time===end.time&&last.daa===end.daa&&
    Number.isSafeInteger(after.blue)&&after.blue-last.blue>=12,'CAPTURE_DRIFT');
  const counts=await rpc.prefix(from,BigInt(Math.max(12,after.blue-last.blue-2)),false);
  require(same(full.removed,counts.removed)&&full.rows?.length===full.blocks.length,'CAPTURE_GAP');
  const records=full.blocks.map((block,i)=>{
    const accepted=full.rows[i];
    require(counts.added[i]===block.hash&&counts.sizes[i]===accepted.length&&
      same(counts.ids[i],accepted.map(t=>t.verboseData?.transactionId)),'CAPTURE_GAP');
    return {block,accepted};
  });
  store.append(token,full.removed,records);
  return records.length;
}
