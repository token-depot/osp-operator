# What we tested

See the [RC6 checklist](INDEXER-CHECKLIST.md) for Mainnet capture, pruning, recovery and package results. The prior pilots below have separate evidence.

## Ubuntu 24.04 LTS amd64 · 0.4.0 RC5 · 31 December 2026

This unsigned pilot ran in a disposable Ubuntu 24.04.5 x86-64 VM. The guest had a virtual system disk and a separate blank 188 GiB virtual disk prepared by the lab before setup. No physical disk was attached. The VM could reach only a synchronized Mainnet source through a local relay and the Token Depot HTTPS verifier.

| Check | Observed result |
| --- | --- |
| Interactive setup | The DEB installed and verified. The terminal wizard found the running v2.3.0 node on port 38110 and offered Indexer only. The second drive was selected by number. Cancellation and an occupied lookup port left the data folder uncreated. |
| Mainnet publication | The configured HTTPS verifier and the local source reported distinct synchronized node identities. The Indexer signed two successive local snapshots at DAA 633,353,938 and 633,354,031 with a pause and resume between them. Both selected headers agreed and both tips advanced. |
| Verification | The same public key verified both signatures. The second snapshot linked to the first. The catalog, hints and changes matched their hashes. A modified manifest and altered catalog were rejected. |
| Node + Indexer | After removing the Indexer service and disconnecting the local relay, the wizard offered both components. Both used the selected mount and came back active and enabled after a real guest reboot. The new node reported that it was waiting for sync. |
| Removal | Early package removal was blocked while a managed service was present. After service removal the DEB could be uninstalled. The database remained on the mounted disk and the saved public key matched. |
| Build | All 44 automated tests passed, including the two default local ports, storage changes, low space, conflicting services and advanced choices. Mainnet and Testnet-10 recovery fixtures passed. A second DEB was byte-identical. The package check verified both pinned executables and all 60 file hashes. |

**Limits.** Live publication used a primary that was already synced. The paired install had no public peer access. Its restart test reused retained Indexer state and did not complete a fresh node sync. An existing snapshot can still be visible while the node catches up. Check that the node is synced and publications advance before relying on data. Testnet-10 and dual-network operation have no live qualification in this release. The HTTPS verifier has a shared usage limit. No wallet, production signing key, public customer route or automatic failover was involved.

---

## Windows 11 x64 · 0.4.0 RC4 · 31 December 2026

This is an unsigned pilot. The Windows 11 x64 test ran in a disposable virtual machine on a physical x64 host. The test used a MyKAI 0.5.8 installation running Kaspad 2.1.0 and a **virtual** 10 TB NTFS disk. No physical data disk was passed to Windows.

| Check | Observed result |
| --- | --- |
| First screen | With MyKAI alone, Setup offered a separate node and Indexer. The drive list displayed the drive letter, 10.00 TB capacity and free space. Install was disabled until a drive was selected. |
| Existing v2.3.0 node | With a synchronized Mainnet node on the Token Depot loopback port, Setup chose Indexer only and set the HTTPS verification service automatically. No second node was created. |
| Drive and service checks | A different volume ID, busy lookup port and occupied node port stopped installation. The new writer and restricted data folder were on the chosen drive. |
| Independent publication | Two distinct synchronized Mainnet nodes agreed. The Windows Indexer published signed snapshots at DAA 633,343,092 and 633,343,413 across pause and resume. The same public key verified the successor. A modified manifest and a changed catalog were rejected. |
| Coexistence | The existing MyKAI process, executable hash and listening ports stayed the same through installation and removal within a boot. The paired install reused retained Indexer data. |
| Restart and removal | After a real guest restart, the pair started automatically and the saved snapshot was flagged as stale. Removing the pair kept the data and left MyKAI running. |
| Build | 37 automated tests, Mainnet and Testnet-10 recovery fixtures, package contents and a byte-for-byte second build passed. The Windows test observer and virtual drive preparation are excluded from the download. |

The first private build failed to publish because the independent lookup sometimes ended one block early. After a bounded read-ahead correction, the same 27-block case passed and the check continued to reject a changed ending or non-selected block. The released client requires a matching, independently computed digest for the exact block data and rechecks the selected chain. During the live Windows test the guest could reach only the local Mainnet source and Token Depot HTTPS. The verifier is read-only, has a shared response budget and may pause when busy.

**Limits.** The live publication check used an already synchronized primary exposed to the guest via a private local relay. The paired install started a separate Kaspad with Internet peering disabled. A complete sync of a new pair from zero and a live Testnet-10 run are outside this test. The capacity test did not fill a real 10 TB drive. The screen check and automated install used the same EXE. The observer exercised the quick install action with a drive letter and volume ID. No wallet or real signing key was required.

---

## Prior release

**0.4.0 RC3 · operator pilot · 31 December 2026**

### RC3 live Mainnet publication

Two different synchronized Kaspad 2.3.0 identities supplied Mainnet data to isolated x64 guests. The local primary and the remote witness were reached over private connections. No public RPC was opened. Each guest installed the Indexer, created a disposable Ed25519 key, served its local snapshot, paused, restarted and published a successor.

| System | First signed snapshot DAA score | Next signed snapshot DAA score | Result |
| --- | ---: | ---: | --- |
| Windows 11 x64 | 633,311,086 | 633,311,352 | Passed |
| Ubuntu 24.04 LTS amd64 | 633,308,467 | 633,308,561 | Passed |

For each head, the verifier read the local HTTP response, checked the signature with the guest's public key, hashed the catalog, changes and hints, and required a fresh selected block that matched both live responses. Both source DAA scores had to advance. A changed manifest and a changed catalog were rejected. The second head had to advance the tip, retain the public key and link directly to the first digest. Only local test publications were produced.

## Installation and recovery

- **Windows 11 x64** — The native setup form detected MyKAI 0.5.8 and the existing v2.3 service. The 10 TB NTFS test volume appeared separately from the system disk. Both install modes, network choices and the dual-network space estimate were checked in the form. Installer actions were exercised through the same package's confirmed command interface. Mismatched storage and occupied ports were rejected. The test checked the Kaspad v2.1.0 binary hash, PID and listening ports before and after service changes within each boot. The combined services came back automatically after a guest restart. With the live test paths unavailable, Status warned against using the 251-second-old cached result. Removal unregistered both services, preserved the test data and left MyKAI running.

- **Ubuntu** — Installed the DEB, verified package integrity, exercised the interactive terminal setup and checked publication age and service control. A separate combined install brought up both systemd services after a real guest reboot. Removing both services and then the DEB retained the Indexer public key.
- **Offline regression tests** — 34 source tests in the RC3 checkout cover the service plan, storage choices, lifecycle, rollback and publication age. Simulated Mainnet and Testnet-10 fixtures cover duplicate or disagreeing sources, two-block replacement, restart continuity and modified signed data.
- **Delivery** — Rebuilt the tested EXE and DEB byte for byte from the pilot sources with the pinned inputs. Verified the Windows payload hashes and confirmed that the test observer and lab disk preparation were excluded.

### RC3 limits

The live sync and signed publication checks used two already-synchronized Mainnet nodes. In the combined install checks the new node started without public peer access, so those checks cover installation, service recovery and removal. They do not time a new sync from an empty database or prove a new node can reach the tip under every network condition. No live Testnet-10 or simultaneous dual-network qualification is claimed.

The Windows capacity test used a thinly provisioned virtual drive. It checks how Setup handles a large volume and identifies it again. It does not measure sustained writes across 10 TB. An individual operator's hardware and witness need their own verification. No real wallet, production signing key, public failover or remote customer traffic was used.
