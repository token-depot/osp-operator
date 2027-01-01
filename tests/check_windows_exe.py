"""Inspect a Go embedded installer without executing Windows code."""
import hashlib
import io
import json
from pathlib import Path
import struct
import sys
import zipfile

source = Path(__file__).resolve().parents[1]
exe = Path(sys.argv[1]).resolve(strict=True)
raw = exe.read_bytes()
digest = hashlib.sha256(raw).hexdigest()
assert Path(str(exe)+'.sha256').read_text() == digest+'  '+exe.name+'\n'

def x64(data):
    assert data[:2]==b'MZ'
    pos=struct.unpack_from('<I',data,0x3c)[0]
    assert data[pos:pos+6]==b'PE\0\0\x64\x86'

x64(raw)
idx=raw.rfind(b'PK\x05\x06')
assert idx>0
_,disk,first,n,count,size,offset,comment=struct.unpack_from('<4s4H2IH',raw,idx)
assert disk==first==comment==0 and n==count
arc=zipfile.ZipFile(io.BytesIO(raw[idx-size-offset:idx+22]))
assert arc.testzip() is None
names=arc.namelist()
assert len(names)==len(set(name.lower() for name in names))==n
pins=json.loads(arc.read('integrity.json'))
assert set(names)==set(pins)|{'integrity.json'}
for name in names:
    assert not name.startswith('/') and not any(t in name for t in ['..','\\',':'])
    assert not name.lower().endswith(('.pfx','.key','.pem','.db','.env','.sqlite','.qcow2','.iso'))
    assert not any(s in name.lower() for s in ['test.exe','exercise.ps1','tester.go','qa.log','mykai','guest/','dropbox'])
    if name in pins: assert hashlib.sha256(arc.read(name)).hexdigest()==pins[name],name
assert {name for name in names if name.endswith('.exe')}=={'node.exe','host.exe','kaspad.exe'}
for name in ['node.exe','host.exe','kaspad.exe']:
    x64(arc.read(name))
assert pins['kaspad.exe']==json.loads((source/'release/upstream.json').read_text())['win64']['memberSha256']
assert pins['node.exe']=='48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
for name,local in [('setup.cjs','win-setup.cjs'),('choose.ps1','windows/choose.ps1'),('simple.ps1','windows/simple.ps1'),('index/mainnet-witness.mjs','mainnet-witness.mjs'),('index/capture.mjs','capture.mjs'),('index/capture-worker.mjs','capture-worker.mjs'),('storage.cjs','storage.cjs'),('core.cjs','core.cjs')]:
    assert (source/'setup'/local).read_bytes()==arc.read(name)
    for verb in [b'Format-Volume',b'Initialize-Disk',b'Clear-Disk',b'Stop-Process',b'diskpart.exe']:
        assert verb.lower() not in arc.read(name).lower()
assert arc.read('index/managed.mjs').endswith((source/'setup/managed-tail.mjs').read_bytes())
print('PASS x64 installer, all',n,'embedded entries, hashed payload, pinned binaries, matching setup and adapter sources, no guest observer or disk tools')
print(digest,exe.name)
