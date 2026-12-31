# What we tested

**0.4.0 RC3 · operator pilot · 31 December 2026**

## Live Mainnet publication

Two different synchronized Kaspad 2.3.0 identities supplied Mainnet data to isolated x64 guests. The local primary and the remote witness were reached over private connections. No public RPC was opened. Each guest installed the Indexer, created a disposable Ed25519 key, served its local snapshot, paused, restarted and published a successor.

| System | First signed snapshot DAA score | Next signed snapshot DAA score | Result |
| --- | ---: | ---: | --- |
| Windows 11 x64 | 633,311,086 | 633,311,352 | Passed |
| Ubuntu 24.04 LTS amd64 | 633,308,467 | 633,308,561 | Passed |

For each head, the verifier read the local HTTP response, checked the signature with the guest's public key, hashed the catalog, changes and hints, and required a fresh selected block that matched both live responses. Both source DAA scores had to advance. A changed manifest and a changed catalog were rejected. The second head had to advance the tip, retain the public key and link directly to the first digest. Only local test publications were produced.

## Installation and recovery

- **Windows 11 x64** — The native setup form detected MyKAI 0.5.8 and the existing v2.3 service. The 10 TB NTFS test volume appeared separately from the system disk. Both install modes, network choices and the dual-network space estimate were checked in the form. Installer actions were exercised through the same package's confirmed command interface. Mismatched storage and occupied ports were rejected. The test checked the Kaspad v2.1.0 binary hash, PID and listening ports before and after service changes within each boot. The combined services came back automatically after a guest restart. With the live test paths unavailable, Status warned against using the 251-second-old cached result. Removal unregistered both services, preserved the test data and left MyKAI running.

- **Ubuntu** — Installed the DEB, verified package integrity, exercised the interactive terminal setup and checked publication age and service control. A separate combined install brought up both systemd services after a real guest reboot. Removing both services and then the DEB retained the Indexer public key.
- **Offline regression tests** — 34 source tests in this checkout cover the service plan, storage choices, lifecycle, rollback and publication age. Simulated Mainnet and Testnet-10 fixtures cover duplicate or disagreeing sources, two-block replacement, restart continuity and modified signed data.
- **Delivery** — Rebuilt the tested EXE and DEB byte for byte from the pilot sources with the pinned inputs. Verified the Windows payload hashes and confirmed that the test observer and lab disk preparation were excluded.

## Limits

The live sync and signed publication checks used two already-synchronized Mainnet nodes. In the combined install checks the new node started without public peer access, so those checks cover installation, service recovery and removal. They do not time a new sync from an empty database or prove a new node can reach the tip under every network condition. No live Testnet-10 or simultaneous dual-network qualification is claimed.

The Windows capacity test used a thinly provisioned virtual drive. It checks how Setup handles a large volume and identifies it again. It does not measure sustained writes across 10 TB. An individual operator's hardware and witness need their own verification. No real wallet, production signing key, public failover or remote customer traffic was used.
