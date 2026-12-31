# Token Depot for Windows 11 · Mainnet Indexer

**[Download the Windows 11 ZIP](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.4/TokenDepot-Indexer-0.4.0-rc4-Windows-11-x64.zip)**   ·   [Checksums](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.4/SHA256SUMS.txt)   ·   [Test results](TESTING.md)   ·   [Ubuntu instructions](#ubuntu-2404-lts)

Free pilot for Windows 11 x64. Leave MyKAI running. If you have already installed a Token Depot v2.3 node, start it before you open Setup. **You only need to choose where the new data goes.** Mainnet verification connects to Token Depot automatically. No account, wallet, server address or router changes are required.

## Install on Windows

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

### How verification works

Setup checks local Mainnet nodes on the Token Depot and standard Borsh ports (38110 and 17110) for v2.3.0 and UTXO indexing. Existing nodes need covenant indexing for full operation. The Indexer gets data locally. Token Depot's separate node checks Mainnet through HTTPS. Requests include public block references, counts and a random request ID. As with any HTTPS connection the server sees your IP address. Your wallet, signing key and database stay on your machine. If either source is unavailable, disagrees or reaches a usage limit, wait for fresh verified results. The Indexer signs updates locally and covers KCC20 activity from its starting point forward. Automatic checks cover recent blocks. A prolonged outage can put a saved checkpoint outside the service window. If updates stay stale after both nodes catch up, keep your data and contact the operator before attempting recovery.

### More options

Use the first screen for automatic Windows Mainnet setup. **More options** also supports custom local ports, Testnet-10 and both networks. Keep **Automatic** for Mainnet or enter your own separate verifier. For Testnet-10 and the Ubuntu RC3 Indexer you need a second synced v2.3.0 Borsh source on each selected network. Use a bare `wss://host:port/` address or a local `ws://127.0.0.1:port/` tunnel to an independent operator. Keep the tunnel running after reboot. A JSON address, a peer port or a second address for the same node cannot provide independent verification. Both networks need 52 GiB free for Indexers or 252 GiB for two pairs. Check the [pilot limits](TESTING.md) before relying on either setup.

## Ubuntu 24.04 LTS

**[Download Ubuntu amd64 RC3](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.3/td-osp_0.4.0-rc3_amd64.deb)**  ·  [Ubuntu checksums](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.3/SHA256SUMS.txt)

The Ubuntu installer still uses manual source selection. Allow 36 GiB free for the Indexer, 120 GiB for the node or 136 GiB for the pair on one network.

![Illustrated Ubuntu terminal choices](docs/ubuntu.svg)

1. Download the **DEB**, then run the checksum command in that folder. Compare the result before running either administrator command.

   ```sh
   sha256sum td-osp_0.4.0-rc3_amd64.deb
   ```

2. Install the tools, verify them and start the interactive wizard.

   ```sh
   sudo dpkg -i ./td-osp_0.4.0-rc3_amd64.deb
   sudo osp-setup verify
   sudo osp-setup install
   ```

3. Select **1** for Indexer only, **2** for Node + Indexer or **3** for Node only. Choose **1** for Mainnet. Press Enter for `/var/lib` or name an existing, persistent local mount such as `/mnt/indexdata`. Use ext4, XFS or Btrfs, with a root-owned mount point protected against other users writing to it. Setup checks the filesystem identity before reuse.
4. Provide the requested endpoints. Review the plan, type `INSTALL` to continue or press Enter to cancel. Check with `sudo osp-setup status`. For the Mainnet Indexer, inspect recent messages with `sudo journalctl -u osp-indexer-mainnet -n 30 --no-pager`.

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
