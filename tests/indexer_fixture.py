"""Exercise the pinned managed indexer offline, using a fresh test directory."""
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
builder = runpy.run_path(str(root / 'tools/build_osp.py'))
with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as tmp:
    work = Path(tmp)
    index = work / 'index'
    builder['indexer'](Path(sys.argv[1]).resolve(), index)
    shutil.copyfile(root / 'setup/core.cjs', work / 'core.cjs')
    source = (index / 'managed.mjs').read_text()
    prefix, boundary, _ = source.partition('\nmanaged().catch(')
    assert boundary and 'async function managed()' in prefix
    fixture = index / 'fixture.mjs'
    fixture.write_text(prefix + '\n' + (root / 'tests/indexer_fixture.mjs').read_text())
    for net in ['mainnet', 'testnet-10']:
        home = work / ('state-' + net)
        home.mkdir(mode=0o700)
        subprocess.run(['node', str(fixture), 'run', net], check=True, cwd=home, timeout=30)
        subprocess.run(['node', str(index / 'operator.mjs'), 'status', net], cwd=home,
                       env={'PATH':os.environ['PATH'], 'KCC20_HOME':str(home)}, check=True, timeout=30)
    assert (work / 'state-mainnet/mainnet/public.pem').read_bytes() != (
        work / 'state-testnet-10/testnet-10/public.pem').read_bytes()
