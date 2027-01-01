"""Validate the published ar and tar members without installing the DEB."""
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import sys
import tarfile

if not __debug__:
    raise RuntimeError("Run without -O")
source=Path(__file__).resolve().parents[1]
deb=Path(sys.argv[1]).resolve(strict=True)
raw=deb.read_bytes()
sha=lambda b: hashlib.sha256(b).hexdigest()
stamp=sha(raw)+'  '+deb.name+'\n'
assert deb.with_name('SHA256SUMS.txt').read_text()==stamp==Path(str(deb)+'.sha256').read_text()
ar=io.BytesIO(raw)
assert ar.read(8)==b'!<arch>\n'
def member(expected):
    h=ar.read(60)
    assert h[:16].strip()==expected and h[-2:]==b'\x60\n'
    n=int(h[48:58])
    data=ar.read(n)
    assert len(data)==n and (n%2==0 or ar.read(1)==b'\n')
    return data

def contents(name):
    files={}
    seen=set()
    with tarfile.open(fileobj=io.BytesIO(member(name)),mode='r:gz') as tf:
        for entry in tf:
            path=PurePosixPath(entry.name)
            assert not path.is_absolute() and '..' not in path.parts and path not in seen
            seen.add(path)
            assert (entry.isdir() or entry.isfile()) and not entry.uid and not entry.gid
            assert entry.mode in (0o644,0o755)
            if entry.isfile():
                files[str(path)]=tf.extractfile(entry).read()
    return files

assert member(b'debian-binary')==b'2.0\n'
ctrl=contents(b'control.tar.gz')
assert set(ctrl)=={'control','prerm','preinst'}
assert b'Package: td-osp\nVersion: 0.4.0~rc6\nArchitecture: amd64\n' in ctrl['control']
assert b'/etc/systemd/system/' in ctrl['prerm'] and b'/opt/td-osp' in ctrl['preinst']
data=contents(b'data.tar.gz')
assert not ar.read(1)
assert b'/usr/bin/env -i' in data.pop('usr/bin/osp-setup')
prefix='opt/td-osp/'
assert all(k.startswith(prefix) for k in data)
files={k[len(prefix):]:v for k,v in data.items()}
pins=json.loads(files.pop('integrity.json'))
assert {n:sha(value) for n,value in files.items()}==pins
for n in files:
    assert not n.lower().endswith(('.pfx','.key','.pem','.db','.env','.sqlite','.qcow2','.iso','.exe','.sh','.py'))
    assert not any(x in n.lower() for x in ('guest/','private-lab','qa.log','dropbox'))
assert pins['node']=='33a44002e9325102d5c6b62ded489d780fa5de598991538bc3c83187718ce48f'
assert pins['kaspad']==json.loads((source/'release/upstream.json').read_text())['linux']['memberSha256']
for n in ('kaspad','node'):
    assert files[n][:6]==b'\x7fELF\x02\x01' and files[n][18:20]==b'\x3e\x00'
for packaged,original in [('setup.cjs','ubuntu.cjs'),('core.cjs','core.cjs'),('index/mainnet-witness.mjs','mainnet-witness.mjs'),('index/capture.mjs','capture.mjs'),('index/capture-worker.mjs','capture-worker.mjs')]:
    assert files[packaged]==(source/'setup'/original).read_bytes()
assert files['index/managed.mjs'].endswith((source/'setup/managed-tail.mjs').read_bytes())
print('PASS Ubuntu amd64, pinned runtimes, controls, source and',len(pins),'file hashes')
print(stamp,end='')
