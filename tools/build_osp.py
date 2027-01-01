"""Build self-contained test packages from pinned local archives. No downloads, signing or deployment."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tarfile
import tempfile
import zipfile

REPO = Path(__file__).resolve().parents[1]
SRC = REPO / 'setup'
PINS = json.loads((REPO / 'release/upstream.json').read_text())
VERSION = '0.4.0~rc6'
INDEX = 'kcc20-indexer-0.2.2'
NODE = 'node-v24.24.0-'
RUNTIMES = {
    'win-x64': ('zip', '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
                'node.exe', '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'),
    'linux-x64': ('tar.xz', 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
                  'bin/node', '33a44002e9325102d5c6b62ded489d780fa5de598991538bc3c83187718ce48f')
}
def verify(data, expected):
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('Digest mismatch: ' + expected)
    return data

def write(path, data, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as f:
        f.write(data.encode() if isinstance(data, str) else data)
    path.chmod(mode)

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError('Upstream contract changed: '+old)
    return text.replace(old, new)

def indexer(assets, root):
    z = verify((assets/(INDEX+'.zip')).read_bytes(),
               'a1a33b91146bb38e42f69ca4d2bc4f256646534f34abdf55b9f7159aecf7b882')
    with zipfile.ZipFile(io.BytesIO(z)) as archive:
        for entry in archive.infolist():
            path = Path(entry.filename).relative_to(INDEX)
            if entry.is_dir() or path.name.startswith('.'):
                continue
            if '..' in path.parts or '\\' in entry.filename or stat.S_ISLNK(entry.external_attr >> 16):
                raise ValueError('Unexpected archive path')
            write(root/path, archive.read(entry))
    # Adapt the entry point in the package, never edit the upstream checkout.
    op = verify((root/'operator.mjs').read_bytes(),
                'c7775ef84033d76870c921cb69b085c640f4d5a0f322f4fdcf8f0b8cc4d5e2b6').decode()
    op = op[:op.index('async function main()')]
    op = replace_once(op, "resolve(env.KCC20_HOME || join(homedir(), '.local/share/kcc20-indexer'))",
                      'process.cwd()')
    op = replace_once(op, 'const env = process.env;', 'const env = {}; delete process.env.KCC20_SOCKET;')
    if op.count('st.uid === process.getuid() && !(st.mode & 0o077)') != 2:
        raise ValueError('Private state checks changed')
    op = op.replace('st.uid === process.getuid() && !(st.mode & 0o077)', 'protectedPath(path,st)')
    op = replace_once(op, 'witness ??= await connect(k, network, peer);',
                      'witness ??= await connect(k, network, peer);\n        await verifyPair(rpc,witness);')
    write(root/'mainnet-witness.mjs',(SRC/'mainnet-witness.mjs').read_bytes())
    op = replace_once(op,'witness ??= await connect(k, network, peer);','witness ??= await witnessConnection(k, network, peer);')
    op = replace_once(op,'let interval = 2500;','let interval = peer===automatic?7500:2500;')
    op = replace_once(op,"paired:network === 'testnet-10'","paired:network === 'testnet-10', remote:peer===automatic")
    # The hosted verifier independently normalizes the full page. Exchange
    # a digest for that exact page, with fresh controls on each side.
    path=root/'packages/td-covenant-index/reorg.mjs'
    recovery=replace_once(path.read_text(),'other,additional,paired=false','other,additional,paired=false,remote=false')
    recovery=replace_once(recovery,'divided??(forward?await pairRead','divided??(forward&&!remote?await pairRead')
    recovery=replace_once(recovery,'?await witness(other,from,page,depth,parent,child,width(),pair?.peer):null;',
      '?remote?await (await other()).attest(from,page,depth,parent):await witness(other,from,page,depth,parent,child,width(),pair?.peer):null;')
    # Capture full local evidence independently, then verify the same bodies
    # under fresh path, identity, depth, peer and publication checks.
    for module in ['capture.mjs','capture-worker.mjs']:
        write(root/module,(SRC/module).read_bytes())
    op = replace_once(op, "const stop = new AbortController();",
        """const stop = new AbortController();
  const capture = network==='mainnet'
    ? startCapture(join(target,'capture.sqlite'),ledger.get('live').tip,url,log) : null;""")
    op = replace_once(op,'remote:peer===automatic','remote:peer===automatic, capture')
    op = replace_once(op,'if (filtered && error.code ===',"""if(error.code==='CAPTURE_WAIT'){
          await delay(900); continue;
        }
        if (filtered && error.code ===""")
    op = replace_once(op,'ledger.close();\n    await disconnect();','await capture?.stop();\n    ledger.close();\n    await disconnect();')
    recovery=replace_once(recovery,'paired=false,remote=false','paired=false,remote=false,capture=null')
    recovery=replace_once(recovery,'forward&&!remote?await pairRead','forward&&!remote&&!capture?await pairRead')
    recovery=replace_once(recovery,'let page=pair?.page??await readPrefix',
        'let page=capture?capture.read(parent.hash,summary):pair?.page??await readPrefix')
    recovery=replace_once(recovery,"if(e.code==='TD_DEEP')return 'deep fork';",
        "if(/^CAPTURE_[A-Z_]+$/.test(e.code))return e.code;\n  if(e.code==='TD_DEEP')return 'deep fork';")
    recovery=replace_once(recovery,"const summary=forward","const summary=capture?capture.summary(parent.hash,path,width()):forward")
    path.write_text(recovery)
    write(root/'managed.mjs', op+(SRC/'managed-tail.mjs').read_text())
    chain = root/'packages/td-covenant-index/chain.mjs'
    raw = verify(chain.read_bytes(),'5e80afdbdc2ec35a6adf46359e16cfbe586f2ac7cfd13d3c7031b6aa84ab99c7').decode()
    # Non-enumerable raw groups are private to local intake and cannot
    # change the canonical wire format or enter a signed document.
    raw = replace_once(raw,'if (!expired) return normalize(k, hash, reply);',
        """if (!expired) {
        const page=normalize(k,hash,reply);
        return Object.defineProperty(page,'rows',{value:reply.chainBlockAcceptedTransactions.map(b=>b.acceptedTransactions)});
      }""")
    raw = replace_once(raw,'return {added,removed,sizes};',
        "return Object.defineProperty({added,removed,sizes},'ids',{value:groups.map(g=>g.acceptedTransactionIds)});")
    # Long witness outages can leave more than one probe window. Only
    # truncate the added header suffix. Never truncate removals, Full or IDs.
    raw=replace_once(raw,"const probe=(hash,minConfirmationCount=0)=>query(hash,async()=>hashes(hash,await bounded(",
        """function boundedPath(hash,reply){
    if(network==='mainnet'&&Array.isArray(reply.addedChainBlockHashes)&&reply.addedChainBlockHashes.length>16384)
      return hashes(hash,{...reply,addedChainBlockHashes:reply.addedChainBlockHashes.slice(0,16384)});
    return hashes(hash,reply);
  }
  const probe=(hash,minConfirmationCount=0)=>query(hash,async()=>boundedPath(hash,await bounded(""")
    raw=replace_once(raw,".then(v=>hashes(from,v)):null",".then(v=>boundedPath(from,v)):null")
    chain.write_text(replace_once(raw, 'return Object.freeze({info,page,close,probe,header,prefix,controls,filtered,endpointUrl});',
        """async function identity() {
    const server=await bounded(primary.getServerInfo(),8000);
    const {p2pId}=await bounded(primary.getInfo(),8000);
    return {networkId:server.networkId,isSynced:server.isSynced,serverVersion:server.serverVersion,p2pId};
  }
  return Object.freeze({identity,info,page,close,probe,header,prefix,controls,filtered,endpointUrl});"""))

def payload(assets, root, windows):
    target = 'win-x64' if windows else 'linux-x64'
    suffix, digest, binary, binary_hash = RUNTIMES[target]
    base = NODE + target
    archive = io.BytesIO(verify((assets/(base+'.'+suffix)).read_bytes(), digest))
    with (zipfile.ZipFile(archive) if windows else tarfile.open(fileobj=archive)) as runtime:
        def read(member):
            rel = base+'/'+member
            return runtime.read(rel) if windows else runtime.extractfile(rel).read()
        write(root/Path(binary).name, verify(read(binary), binary_hash), 0o755)
        write(root/'NODE-LICENSE', read('LICENSE'))
    pin = PINS['win64' if windows else 'linux']
    data = verify((assets/pin['name']).read_bytes(),pin['sha256'])
    with zipfile.ZipFile(io.BytesIO(data)) as node:
        write(root/Path(pin['member']).name,verify(node.read(pin['member']),pin['memberSha256']),0o755)
    write(root/'KASPA-LICENSE',verify((assets/'kaspa-license').read_bytes(),
            'fb06b99a835c4cdade7f2f180fd87c0198d552cf1e0cd14c34716411b009a92f'))
    indexer(assets, root/'index')
    if windows:
        publisher=root/'index/packages/td-covenant-index/publish.mjs'
        body=replace_once(publisher.read_text(),"readdir,rename,rmdir","readdir,rename as nativeRename,rmdir")
        publisher.write_text(replace_once(body,"async function sync(path) {","""import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
async function rename(a,b) {
  if(process.platform!=='win32')return nativeRename(a,b);
  execFileSync(fileURLToPath(new URL('../../../host.exe',import.meta.url)),['publish',a,b],
    {windowsHide:true,timeout:30000,stdio:'ignore'});
}
async function sync(path) {
  if(process.platform==='win32'){check((await lstat(path)).isDirectory(),'directory');return;}"""))
    for name in (['core.cjs','storage.cjs','win-setup.cjs'] if windows else ['core.cjs','ubuntu.cjs']):
        write(root/('setup.cjs' if name in ('ubuntu.cjs','win-setup.cjs') else name),(SRC/name).read_bytes())
    write(root/'NOTICE.txt','Token Depot operator tools. Operator pilot. Unsigned.\n'
        'Kaspa 2.3.0 ISC, Node.js 24.24.0, KCC20 Indexer 0.2.2 MIT. See included licenses.\n'
        'The managed entry point and chain module add local service and source checks.\n')
    if windows:
        write(root/'simple.ps1',(SRC/'windows/simple.ps1').read_bytes())
        write(root/'choose.ps1',(SRC/'windows/choose.ps1').read_bytes())

def seal(root):
    pins = {p.relative_to(root).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.rglob('*')) if p.is_file()}
    write(root/'integrity.json', json.dumps(pins,indent=2)+'\n')

def tar(directory):
    buf=io.BytesIO()
    with tarfile.open(fileobj=buf,mode='w:gz',format=tarfile.GNU_FORMAT,compresslevel=4) as tf:
        for p in sorted(directory.rglob('*')):
            info=tf.gettarinfo(str(p),'./'+p.relative_to(directory).as_posix())
            info.uid=info.gid=0
            info.uname=info.gname='root'
            info.mtime=0
            if p.is_dir():
                info.mode=0o755
                tf.addfile(info)
            else:
                tf.addfile(info,io.BytesIO(p.read_bytes()))
    # Keep the upstream test build's gzip timestamps reproducible.
    blob = buf.getvalue()
    if 'SOURCE_DATE_EPOCH' in os.environ:
        assert blob[:4] == bytes.fromhex('1f8b0800')
        blob = blob[:4] + int(os.environ['SOURCE_DATE_EPOCH']).to_bytes(4,'little') + blob[8:]
    return blob

def deb(assets,work,out):
    target=out/('td-osp_'+VERSION.replace('~','-')+'_amd64.deb')
    tree=work/'data'
    root=tree/'opt/td-osp'
    payload(assets,root,False)
    seal(root)
    write(tree/'usr/bin/osp-setup',"""#!/bin/sh
set -eu
cd /opt/td-osp
exec /usr/bin/env -i HOME=/root LANG=C.UTF-8 PATH=/usr/bin:/bin /opt/td-osp/node /opt/td-osp/setup.cjs "$@"
""",0o755)
    ctrl=work/'control'
    write(ctrl/'preinst',"""#!/bin/sh
set -eu
for item in /opt/td-osp /usr/bin/osp-setup; do
 if test -e "$item" || test -L "$item"; then
   echo "Another installation exists. Left it unchanged." >&2
   exit 1
 fi
done
""",0o755)
    write(ctrl/'control',f"""Package: td-osp
Version: {VERSION}
Architecture: amd64
Maintainer: Token Depot <info@token-depot.co>
Depends: systemd, util-linux, mount, passwd, libc6 (>= 2.39), libstdc++6, libgcc-s1
Section: utils
Priority: optional
Description: Operator Setup preview for Kaspa and KCC20
 Run sudo osp-setup install to review services and data locations.
""")
    write(ctrl/'prerm',"""#!/bin/sh
set -eu
for name in osp-node-mainnet osp-node-testnet-10 osp-indexer-mainnet osp-indexer-testnet-10; do
 if test -e /etc/systemd/system/$name.service; then
   echo "Deactivate installer services before removing or replacing the package." >&2
   exit 1
 fi
done
""",0o755)
    with target.open('xb') as stream:
        stream.write(b'!<arch>\n')
        for name,data in [('debian-binary',b'2.0\n'),('control.tar.gz',tar(ctrl)),('data.tar.gz',tar(tree))]:
            stream.write(f'{name:<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}\x60\n'.encode()+data)
            if len(data)%2:stream.write(b'\n')
    return target

def exe(assets,work,out):
    root=work/'win'
    payload(assets,root,True)
    build=work/'source'
    shutil.copytree(SRC/'windows',build)
    def compile_go(name,dest,gui=False):
        env=dict(os.environ,GOOS='windows',GOARCH='amd64',CGO_ENABLED='0',GOTOOLCHAIN='local')
        subprocess.run(['go','build','-mod=readonly','-trimpath','-ldflags','-s -w'+(' -H=windowsgui' if gui else ''),
                        '-o',str(dest),'./'+name],cwd=build,env=env,check=True)
    compile_go('host',root/'host.exe',True)
    write(root/'GO-LICENSE',(Path(os.environ['GOROOT'])/'LICENSE').read_bytes())
    write(root/'GO-SYS-LICENSE',(Path(os.environ['GOPATH'])/'pkg/mod/golang.org/x/sys@v0.38.0/LICENSE').read_bytes())
    seal(root)
    with zipfile.ZipFile(build/'launch/payload.zip','x',compression=zipfile.ZIP_DEFLATED,compresslevel=4) as z:
        for p in sorted(root.rglob('*')):
            if p.is_file():z.writestr(zipfile.ZipInfo(p.relative_to(root).as_posix()),p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=4)
    target=out/'TokenDepot-Indexer-0.4.0-rc6-win11-x64.exe'
    if target.exists():raise FileExistsError(target)
    compile_go('launch',target)
    return target

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('target',choices=['deb','exe'])
    p.add_argument('assets',type=Path)
    args=p.parse_args()
    dest=Path(os.environ['TD_BUILD_OUTPUT']).resolve()
    dest.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as td:
        target=(deb if args.target=='deb' else exe)(args.assets.resolve(),Path(td),dest)
    stamp=hashlib.sha256(target.read_bytes()).hexdigest()+'  '+target.name+'\n'
    write(Path(str(target)+'.sha256'),stamp)
    if args.target=='deb':
        write(dest/'SHA256SUMS.txt',stamp)
    print(stamp,end='')
