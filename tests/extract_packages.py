"""Validate and copy only the Indexer modules into a fresh fixture tree."""
import os, sys, runpy
from pathlib import Path
assert __debug__
tests=Path(__file__).resolve().parent
packages=Path(sys.argv[1]).resolve(strict=True)
out=Path(os.environ["TD_BUILD_OUTPUT"]).resolve(strict=True)
for label,ext,script in [('windows','exe','check_windows_exe'),('ubuntu','deb','check_ubuntu_deb')]:
    package,=packages.glob('*.'+ext)
    sys.argv=[script,str(package)]
    data=runpy.run_path(str(tests/(script+'.py')))
    read=data['arc'].read if ext=='exe' else data['files'].__getitem__
    stage=out/label
    stage.mkdir(mode=0o700)
    for name in sorted(data['pins']):
        if name!='core.cjs' and not name.startswith('index/'):continue
        target=stage/name
        assert stage in target.resolve().parents
        target.parent.mkdir(parents=True,exist_ok=True)
        with target.open('xb') as f:f.write(read(name))
for mod in ('capture.mjs','capture-worker.mjs','managed.mjs','packages/td-covenant-index/reorg.mjs','packages/td-covenant-index/chain.mjs'):
    assert (out/'ubuntu/index'/mod).read_bytes()==(out/'windows/index'/mod).read_bytes()
print('PASS common acquisition and replay modules identical')
