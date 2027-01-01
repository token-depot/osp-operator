"""Exercise extracted package logic with disposable keys on the test host."""
import json,os,subprocess,sys,tempfile
from pathlib import Path
assert __debug__
root=Path(__file__).resolve().parents[1]
os.umask(0o077)
def change(s,a,b):
 assert s.count(a)==1,a
 return s.replace(a,b)
init=(root/'tests/indexer_fixture.mjs').read_text()
pair=(root/'tests/two-block.mjs').read_text()
single=change(pair,'make(3002,old1,3,false)','make(3002,fork,2,false)')
single=change(single,'[old2.hash,old1.hash]','[old2.hash]')
single=change(single,'recovered.rewound,2','recovered.rewound,1')
single=change(single,'two-block rewind','one-block rewind')
single=change(single,"book.apply('live',headers[0].hash,{blocks:[fork,old1,old2],removed:[]});", """
book.apply('live',headers[0].hash,{blocks:[fork],removed:[]});
const liveRoot=join(target,'exports');
const priorReport=book.report();
const firstHead=await publish(liveRoot,network,secret,priorReport,book.get('published'));
await commitFeed(book,liveRoot,firstHead,priorReport,secret);
book.apply('live',fork.hash,{blocks:[old2],removed:[]});
const oldReport=book.report();
const abandoned=await publish(liveRoot,network,secret,oldReport,book.get('published'));
assert.equal(abandoned.sequence,2);
if(committed) await commitFeed(book,liveRoot,abandoned,oldReport,secret);
book.close();
book=openLedger(dbfile,network);
assert.equal(book.get('published').sequence,committed?2:1);
assert.ok(!book.get('publisher:pending'));
""")
single=change(single,"assert.ok(!book.get('published'));","assert.equal(book.get('published').sequence,committed?2:1);")
single=change(single,"book.put('recheckPublication',false);","""assert.equal(sent.sequence,3);
const verifyDB=new DatabaseSync(dbfile,{readOnly:true});
try{
 const deliveries=verifyDB.prepare('SELECT seq FROM ix_delivery ORDER BY seq').all().map(x=>x.seq);
 assert.deepEqual(deliveries,committed?[1,2,3]:[1,3]);
 const receipt=JSON.parse(verifyDB.prepare('SELECT body FROM ix_receipt WHERE seq=3').get().body);
 assert.equal(receipt.reset,!committed);
 assert.equal(receipt.stamp.tip,new3.hash);
 assert.equal(receipt.previous,abandoned.digest);
 assert.equal(receipt.digest,sent.digest);
} finally {verifyDB.close()}
book.put('recheckPublication',false);""")
auto=change(single,"const left=proofSource('fixture-primary'),right=proofSource('fixture-witness');","""
import {fingerprint} from './mainnet-witness.mjs';
const left=proofSource('fixture-primary');
function automaticFixture(changed){
 const id=identity();
 return remote(network,async ({kind,nonce,from,tail,count,hash})=>{
  const response={nonce,identity:id,head:await left.info(),top:high};
  if(kind==='page'){
   assert.equal(from,old2.hash);assert.equal(tail,new3.hash);assert.equal(count,3);
   const {blocks}=await proofSource('fixture-witness',changed).prefix(from,4,true);
   response.proof={base:fork,last:new3,digest:fingerprint(displaced,blocks)};
  }else if(kind==='header'){
   response.header=byHash.get(hash);response.noRemovals=true;
  }else assert.equal(kind,'tip');
  return response;
 });
}
const right=automaticFixture(false);
await right.identity();
""")
auto=change(auto,"paired:network==='testnet-10'","remote:true")
auto=change(auto,"advance(proofSource('fixture-witness',true)),/replacement evidence mismatch/","advance(automaticFixture(true)),/verification unavailable or disagrees/")

def archived(test):
    insert="""
import {journal} from './capture.mjs';
const spool=join(target,'capture.sqlite');
const records=xs=>xs.map(({hash,daa,time,transactions})=>({block:{hash,daa,time,transactions},accepted:[]}));
let archive=journal(spool,fork.hash);
const old=displaced.slice().reverse().map(h=>byHash.get(h));
archive.append(archive.head(),[],records(old));
archive.append(archive.head(),displaced,records(path));
archive.close();
archive=journal(spool,old2.hash,{readOnly:true});
assert.equal(archive.record(old2.hash).block.hash,old2.hash);
left.prefix=async()=>assert.fail('pruned local bodies or counts requested');
"""
    test=change(test,'let book=openLedger(dbfile,network);',insert+'let book=openLedger(dbfile,network);')
    test=change(test,"lane:'live',rpc:left","lane:'live',capture:archive,rpc:left")
    return test+'\narchive.close();\n'

for folder in sys.argv[1:]:
    stage=Path(folder).resolve(strict=True)
    prefix,call,rest=(stage/'index/managed.mjs').read_text().partition('\nmanaged().catch(')
    assert call and 'async function managed()' in prefix and 'startCapture(' in prefix
    for suffix,test,commit in [('two',pair,False),('interrupted',single,False),('committed',single,True),('automatic-interrupted',auto,False),('automatic-committed',auto,True)]:
        print(stage.name,suffix,flush=True)
        with tempfile.TemporaryDirectory(dir=stage) as tree:
            state=Path(tree)
            fx=stage/'index'/f'{suffix}.mjs'
            with fx.open('x') as script:
                script.write(prefix+'\nconst committed='+json.dumps(commit)+';\n'+init+'\n'+archived(test))
            try:
                subprocess.run([os.environ.get('NODE','node'),'--no-warnings',str(fx),'run','mainnet'],
                    env={'PATH':os.environ['PATH'],'HOME':tree,'TMPDIR':tree},cwd=tree,check=True,timeout=30)
            finally:
                fx.unlink()
    print('PASS',stage.name,'5 isolated signed archive scenarios')
