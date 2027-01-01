# Token Depot Mainnet Node and KCC20 Indexer

**Run a Kaspa v2.3.0 node and Indexer, or add the Indexer to a compatible running node.** Both installers can detect a local Mainnet node, let you choose a data drive and automatically check new results against Token Depot's separate node. The software is free. No account, wallet or router changes are needed.

**RC6 development** — See the [Indexer checklist and incident record](INDEXER-CHECKLIST.md). Independent Mainnet capture is under test. The downloads below are the earlier pilots. Keep existing installations and their data in place.

| Choose your computer | Download | Setup guide | Verify |
| --- | --- | --- | --- |
| Windows 11 x64 | [Windows ZIP · RC4](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.4/TokenDepot-Indexer-0.4.0-rc4-Windows-11-x64.zip) | [Windows instructions](#install-on-windows) | [SHA-256](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.4/SHA256SUMS.txt) |
| Ubuntu 24.04 LTS amd64 | [Ubuntu DEB · RC5](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/td-osp_0.4.0-rc5_amd64.deb) | [Ubuntu instructions](#ubuntu-2404-lts) | [Signatures](#verify-ubuntu-rc5) · [SHA-256](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/SHA256SUMS.txt) |

**Mainnet beta** [Verify the Ubuntu RC5 signatures](#verify-ubuntu-rc5) before installing. Windows RC4 remains unsigned. Check your download before running it and back up important data. The Indexer signs local updates covering KCC20 activity from the point it starts. A fresh node needs time to sync. [What we tested and what remains untested](TESTING.md)

## Install on Windows

Leave MyKAI running. If you have already installed a Token Depot v2.3 node, start it before you open Setup. You only need to choose where the new data goes.

1. **Download and unzip.** Use the Windows ZIP above. Right-click it, choose **Extract All** and open the extracted folder. Keep a backup of important files. This pilot is unsigned. Windows may say **Unknown publisher**. [Check the download](#check-the-download) before running it. Leave Windows protection turned on.
2. **Open Setup.** Double-click `TokenDepot-Indexer-0.4.0-rc4-win11-x64.exe`. Approve the Windows administrator prompt only if you trust the verified file. Leave the progress window open while Setup checks your PC. This can take a couple of minutes.
3. **Read the first screen.** If it says **Add the Indexer**, Setup found a compatible v2.3.0 Mainnet node and will use it. If you have only MyKAI v2.1, **Set up your node and Indexer** adds a separate v2.3.0 node. MyKAI stays in place. If you expected Setup to find an existing v2.3 node and it offers to add another, close Setup and start your existing node first.
4. **Choose your drive.** Find the correct letter and size in the list, for example **T:   10.00 TB**. The letter can be different on your PC. Select **Install** and confirm the drive and choice. You can cancel at the confirmation prompt.

![Example of the Mainnet setup screen with a 10 TB drive selected](docs/windows.svg)

**Check progress.** Keep the EXE. Open it again and select **Check status**. A new node may need a day or more to catch up. Leave the computer on and connected. The Indexer waits for both nodes, then shows the age of the last update. Services installed here start automatically after Windows restarts. Allow a few minutes. Keep any separately managed node running too.

**Can't see the drive?** Setup lists existing local, fixed NTFS drives with a drive letter. It never formats, repartitions or moves existing data. Do not erase a drive to make it show up. Allow 36 GiB free for the Indexer or 136 GiB for the pair, plus space for growth. The 10 TB example is optional. Program files stay on the Windows system drive. Keep the data drive attached with its original letter.

**Already installed an Indexer?** Use its original version of Setup. This release does not replace a previous installation. Use **More options** for Pause, Resume or Remove. Removing services preserves your databases and keys. A separately installed node and MyKAI remain under their own managers.

### Check the download

Use the [release checksums](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.4/SHA256SUMS.txt). In File Explorer open the folder with the ZIP, right-click empty space and select **Open in Terminal**. In PowerShell paste this line and press Enter.

```powershell
Get-FileHash .\TokenDepot-Indexer-0.4.0-rc4-Windows-11-x64.zip -Algorithm SHA256
```

Repeat in the extracted folder for the installer.

```powershell
Get-FileHash .\TokenDepot-Indexer-0.4.0-rc4-win11-x64.exe -Algorithm SHA256
```

Match each result with the line for that file. The letters can be upper or lower case. A matching checksum checks file integrity. It cannot identify the publisher. Stop if anything differs or you are unsure of the source.

## Verify Ubuntu RC5

These detached signatures cover the original RC5 installer and its checksum file. Check both before installation. Double-clicking the installer skips this check.

[Ubuntu installer](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/td-osp_0.4.0-rc5_amd64.deb) · [Installer signature](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/td-osp_0.4.0-rc5_amd64.deb.asc) · [Checksums](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/SHA256SUMS.txt) · [Checksum signature](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/SHA256SUMS.txt.asc) · [Token Depot public key](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/token-depot-release.asc)

Save all five files in a new folder. Open that folder in Terminal and run each command separately. Stop if any command fails.

```sh
gpg --show-keys --with-fingerprint token-depot-release.asc
```

Check that you see exactly one public key. Compare its full fingerprint with the one on [Token Depot’s website](https://token-depot.com/help/ubuntu.html#fingerprint). Ignore spaces. Stop if it differs.

`A518 61F1 5039 8228 FF4F 1CDB D92F 476D 61FF 847E`

```sh
gpg --dearmor < token-depot-release.asc > token-depot-release.gpg
gpgv --keyring ./token-depot-release.gpg SHA256SUMS.txt.asc SHA256SUMS.txt
gpgv --keyring ./token-depot-release.gpg td-osp_0.4.0-rc5_amd64.deb.asc td-osp_0.4.0-rc5_amd64.deb
sha256sum -c SHA256SUMS.txt
```

Look for two “Good signature” messages from Token Depot Corp. (Software Releases) and “OK” beside the installer filename. If any check fails or a file is missing, stop before installing. Expected SHA-256 for the installer is `3327f46e5482e9a6b467bdaccf98662420730a655ec968f9fa59d4c15ca60b75`. The local key file stays in this folder. You do not need to import it into your personal keyring.

## Ubuntu 24.04 LTS

**[Download the Ubuntu DEB · RC5](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/td-osp_0.4.0-rc5_amd64.deb)** · [SHA-256 file](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.5/SHA256SUMS.txt)

Use a 64-bit Intel or AMD computer with Ubuntu 24.04 LTS and systemd. Start your existing v2.3.0 Mainnet node first if you have one. Allow **36 GiB free for Indexer only** or **136 GiB for Node + Indexer**, plus room for growth. For an earlier td-osp installation, keep using its original setup and retain your data. This package is for a new installation.

1. **[Verify Ubuntu RC5](#verify-ubuntu-rc5).** Continue only after both signatures and the checksum pass.

2. **Open setup.** Run each command in order. Stop if any step reports an error.

   ```sh
   sudo dpkg -i ./td-osp_0.4.0-rc5_amd64.deb
   sudo osp-setup verify
   sudo osp-setup install
   ```

3. **Press Enter for Mainnet automatic.** If Setup finds your compatible node, it offers **Indexer only**. Otherwise it offers **Node + Indexer** with a separate v2.3.0 node. If you expected an existing node, cancel and check it first. For a custom port use **More options**. Keep automatic Mainnet verification for a simple setup.
4. **Choose your drive number.** Check the name and free space. `/var/lib` uses the filesystem holding that folder. For a separate drive, have it mounted persistently under a name such as `/mnt/indexdata` before setup. Eligible drives use ext4, XFS or Btrfs with a persistent UUID and a root-owned mount point protected against other users writing to it. Setup never formats a disk. Keep it connected after installation.
5. **Review the plan.** Type `INSTALL` and press Enter to start. Pressing Enter alone at this final prompt cancels the service installation.

![Example showing automatic Mainnet setup and the number for a separate Ubuntu data drive](docs/ubuntu.svg)

**Check progress** with `sudo osp-setup status`. New services start at boot. Keep any separately managed node running. Wait for both nodes to sync and the snapshot number to advance. For details, run `sudo journalctl -u osp-indexer-mainnet -n 30 --no-pager`. See [verification](#how-verification-works) and [recovery](#check-progress-and-recover) below.

## How verification works

Setup checks local Mainnet nodes on the Token Depot and standard Borsh ports (38110 and 17110) for v2.3.0 and UTXO indexing. Existing nodes need covenant indexing for full operation. The Indexer gets data locally. Token Depot's separate node checks Mainnet through HTTPS. Requests include public block references, counts and a random request ID. As with any HTTPS connection the server sees your IP address. Your wallet, signing key and database stay on your machine. If either source is unavailable, disagrees or reaches a usage limit, wait for fresh verified results. The Indexer signs updates locally and covers KCC20 activity from its starting point forward. Automatic checks cover recent blocks. A prolonged outage can put a saved checkpoint outside the service window. If updates stay stale after both nodes catch up, keep your data and contact the operator before attempting recovery.

### More options

Use the first screen for automatic Mainnet setup. **More options** also supports custom local ports, Testnet-10 and both networks. Keep **Automatic** for Mainnet or enter your own separate verifier. Testnet-10 requires a second synced v2.3.0 Testnet-10 Borsh source. Use a bare `wss://host:port/` address or a local `ws://127.0.0.1:port/` tunnel to an independent operator. Keep the tunnel running after reboot. A JSON address, a peer port or a second address for the same node cannot provide independent verification. Node only needs 120 GiB for one network. Both networks need 52 GiB free for Indexers or 252 GiB for two pairs. Check the [pilot limits](TESTING.md) before relying on either setup.

## Check progress and recover

| Network | Managed local Borsh | Local Indexer |
| --- | --- | --- |
| Mainnet | `ws://127.0.0.1:38110/` | [Local Mainnet head](http://127.0.0.1:38796/covenant-index/v2/mainnet/head) |
| Testnet-10 | `ws://127.0.0.1:38210/` | [Local Testnet-10 head](http://127.0.0.1:38797/covenant-index/v2/testnet-10/head) |

Open local links only on the machine running that Indexer. Look for an advancing `body.sequence` and `body.stamp.daa` over successive publications. A running process alone cannot prove sync. Status shows snapshot age and flags a saved snapshot older than 90 seconds. Readers must independently validate the operator's public key, signature, file hashes, freshness and continuity before trusting data. Keep the signing key private. The Indexer covers KCC20 activity from its checked starting point forward. It does not rebuild earlier history.

- **Waiting** — Check both nodes' network, exact version, sync and distinct identities. Keep the witness reachable. If you see a cached snapshot, wait for a new publication.
- **Occupied port or existing service** — Leave the existing process alone. Use Indexer only if the running node is compatible. Check that you selected the right network and drive.
- **Missing or changed disk** — Reconnect the original volume. Do not create empty replacement folders or delete state to force startup.
- **Pause or remove** — Select the originally installed components and network. Windows **Pause** disables automatic start until **Resume**. **Remove** unregisters the selected services and keeps their data, keys and storage records. A separate MyKAI or pilot node stays under its own manager. On Ubuntu, use one command at a time. Replace `indexer` with `both` only if you intend to manage both services installed by this package.

```sh
sudo osp-setup pause indexer mainnet --confirm
sudo osp-setup resume indexer mainnet --confirm
sudo osp-setup remove indexer mainnet --confirm
```

Once all managed services have been removed, Ubuntu users can remove the program files with `sudo dpkg -r td-osp`. Keep protected state for recovery. Neither package sets up public RPC, customer traffic, DNS, automatic failover, Oracle feeds or DOS.

[Build from source](BUILD.md) · [Test report](TESTING.md) · [KCC20 Indexer](https://github.com/token-depot/kcc20-indexer/releases/tag/v0.2.2) · [Rusty Kaspa](https://github.com/kaspanet/rusty-kaspa/releases/tag/v2.3.0)
