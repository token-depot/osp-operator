# Build and verify the operator pilot

The package builder uses local archives and checks hashes before extraction. The Windows launcher and service are built from `setup/windows`. This branch builds RC6 candidates for both platforms. Use the [RC5 checkout](https://github.com/token-depot/osp-operator/tree/v0.4.0-rc.5) for the published Ubuntu pilot. To reproduce the published Windows ZIP with its original documents, use the [RC4 checkout](https://github.com/token-depot/osp-operator/tree/v0.4.0-rc.4). The original Kaspa executable stays intact.

## Pinned inputs

Use an empty assets directory. Keep the original archive names.

| File | Source |
| --- | --- |
| `rusty-kaspa-v2.3.0-win64.zip` or `rusty-kaspa-v2.3.0-linux-amd64.zip` | [Kaspa v2.3.0](https://github.com/kaspanet/rusty-kaspa/releases/tag/v2.3.0). See [archive and binary checksums](release/upstream.json). |
| `kaspa-license` | Save the exact [upstream license](https://raw.githubusercontent.com/kaspanet/rusty-kaspa/2607c4629fe3eddad4e957247c6955358fc96e04/LICENSE) under that name. |
| `node-v24.24.0-win-x64.zip` or `node-v24.24.0-linux-x64.tar.xz` | [Node.js 24.24.0](https://nodejs.org/dist/v24.24.0/). This runtime executes the installer and Indexer. |
| `kcc20-indexer-0.2.2.zip` | [KCC20 Indexer v0.2.2](https://github.com/token-depot/kcc20-indexer/releases/tag/v0.2.2). Use the named release asset. |

The [builder](tools/build_osp.py) pins the archive, license and adapter preimages. It checks the original source, adapts the entry point to a service, validates two connected node identities and packages the local reader. Windows uses a service-account check and same-directory write-through moves to publish each generation. Test observers and private connection details are excluded.

## Rebuild Ubuntu RC6

The release used Python 3.13.5 on macOS with Node.js 24.1.0 for the fixture tests. The DEB contains the separately pinned Linux Node.js 24.24.0 runtime. Run from this checkout on a POSIX build host with `ASSETS` set to the absolute directory of pinned inputs. Use fresh output and staging directories outside the checkout. Compression can vary between toolchains.

```sh
set -eu
: "${ASSETS:?Set ASSETS first}"
export TMPDIR="$(mktemp -d)"
export TD_BUILD_OUTPUT="$TMPDIR/out"
export SOURCE_DATE_EPOCH=1798761600
node --test tests/*.test.cjs tests/capture.test.mjs
python3 -IB tests/exercise.py "$ASSETS"
python3 -IB tools/build_osp.py deb "$ASSETS"
python3 -IB tests/check_ubuntu_deb.py "$TD_BUILD_OUTPUT"/*.deb
cat "$TD_BUILD_OUTPUT/SHA256SUMS.txt"
```

The two unsigned candidate outputs are `td-osp_0.4.0-rc6_amd64.deb` and `SHA256SUMS.txt`. The package manager version is `0.4.0~rc6`. The installer uses an unprivileged subprocess for read-only loopback detection. The independent HTTPS verifier runs separately.

## Rebuild Windows RC6

Use a POSIX build host with Python 3.13.5, Node.js 24.24.0 and, for Windows, Go 1.27.5. Keep inputs and output outside the source tree. The release was built on macOS. Exact compression and compiler outputs can vary by toolchain. Run the following from this checkout with `ASSETS` set to the absolute path of the assets directory. Use a new output directory for every build.

```sh
set -eu
: "${ASSETS:?Set ASSETS first}"
export TMPDIR="$(mktemp -d)"
export TD_BUILD_OUTPUT="$TMPDIR/out"
export SOURCE_DATE_EPOCH=1798761600
export GOROOT="$(go env GOROOT)"
export GOPATH="$(go env GOPATH)"
(cd setup/windows && go mod download && go mod verify)
export GOPROXY=off
node --test tests/*.test.cjs tests/capture.test.mjs
python3 -IB tests/exercise.py "$ASSETS"
python3 -IB tools/build_osp.py exe "$ASSETS"
python3 -IB tests/check_windows_exe.py "$TD_BUILD_OUTPUT"/*.exe
echo "$TD_BUILD_OUTPUT"
```

Verify the EXE after extracting the release ZIP. The packaged Windows client includes a fixed HTTPS address for automatic Mainnet checks. The independent verification service runs separately.

## Test the two extracted candidates

Keep the DEB and EXE together with their checksum files in a clean directory named by `BUILT`. Run the following on a disposable Linux system with Node.js 24.24.0. These checks use local fixtures, ephemeral keys and loopback. The Windows modules run under Linux here. Test Windows installation in a separate guest.

```sh
export TD_BUILD_OUTPUT="$(mktemp -d)"
python3 -IB tests/extract_packages.py "$BUILT"
python3 -IB tests/replay_packages.py "$TD_BUILD_OUTPUT/windows" "$TD_BUILD_OUTPUT/ubuntu"
```

## Scope and notices

The included upstream components retain their own license files and notices. The pilot includes the installer source for inspection and rebuilding. This release does not add a separate license grant for the installer. It includes no private production endpoints, production signing keys, test executables, DOS or Oracle integration.

To prepare the Windows release assets, save the build output path and set `TD_BUILD_OUTPUT` to a new empty directory. Run `python3 -IB tools/package_pilot.py "$BUILT"` with `BUILT` set to the saved path. This bundles the EXE, illustrations and license notices. The checksum list covers the Windows ZIP and the extracted EXE.
