"""Run the OSP fixture with an extra two-block recovery case, without modifying the installer."""
import os, sys, shutil, runpy, tempfile, subprocess
from pathlib import Path
here=Path(__file__).resolve().parent
repo=Path.cwd()
assert __debug__
tmp=Path(os.environ['TMPDIR']).resolve(strict=True)
with tempfile.TemporaryDirectory(dir=tmp) as t:
    workspace=Path(t)
    build=runpy.run_path(str(repo/'tools/build_osp.py'))
    folder=workspace/'index'
    build['indexer'](Path(sys.argv[1]).resolve(strict=True),folder)
    shutil.copyfile(repo/'setup/core.cjs',workspace/'core.cjs')
    head,cut,_=(folder/'managed.mjs').read_text().partition('\nmanaged().catch(')
    assert cut and 'async function managed()' in head
    entry=folder/'recovery-fixture.mjs'
    entry.write_text('\n'.join([head,(repo/'tests/indexer_fixture.mjs').read_text(),(here/'two-block.mjs').read_text()]))
    for network in ['mainnet','testnet-10']:
        home=workspace/network
        home.mkdir(mode=0o700)
        subprocess.run(['node',str(entry),'run',network],cwd=home,check=True,timeout=30,env={'PATH':os.environ['PATH'],'TMPDIR':str(tmp)})
