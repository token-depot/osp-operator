"""Prepare the operator ZIP, Debian download and checksum list from a tested build."""
import hashlib
import os
from pathlib import Path
import runpy
import shutil
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
built = Path(sys.argv[1]).resolve(strict=True)
dest = Path(os.environ['TD_BUILD_OUTPUT']).resolve(strict=True)
exe = built/'TokenDepot-Indexer-0.4.0-rc3-win11-x64.exe'
deb = built/'td-osp_0.4.0~rc3_amd64.deb'
zip_target = dest/'TokenDepot-Indexer-0.4.0-rc3-Windows-11-x64.zip'
deb_target = dest/'td-osp_0.4.0-rc3_amd64.deb'
checks = dest/'SHA256SUMS.txt'
assert __debug__ and not any(p.exists() for p in (zip_target,deb_target,checks))

def stamp(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()+'  '+path.name+'\n'

for binary in [exe,deb]:
    assert stamp(binary) == Path(str(binary)+'.sha256').read_text()
sys.argv=['check_windows_exe.py',str(exe)]
payload=runpy.run_path(str(root/'tests/check_windows_exe.py'))['arc']
files={exe.name:exe.read_bytes(),exe.name+'.sha256':stamp(exe).encode()}
for path in ['README.md','TESTING.md','BUILD.md','docs/windows.svg','docs/ubuntu.svg']:
    files[path]=(root/path).read_bytes()
for name in payload.namelist():
    if 'license' in name.lower() or name=='NOTICE.txt':
        files['notices/'+name]=payload.read(name)
assert 'notices/index/LICENSE' in files and 'notices/KASPA-LICENSE' in files
with zipfile.ZipFile(zip_target,'x') as z:
    for name,content in sorted(files.items()):
        info=zipfile.ZipInfo(name)
        info.external_attr=0o100644<<16
        z.writestr(info,content,compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
with zipfile.ZipFile(zip_target) as z:
    assert z.testzip() is None and set(z.namelist())==set(files)
    assert all(z.read(n)==v for n,v in files.items())
shutil.copyfile(deb,deb_target)
assert deb.read_bytes()==deb_target.read_bytes()
checks.write_text(''.join(map(stamp,(zip_target,exe,deb_target))))
print(checks.read_text())
