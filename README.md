# Token Depot  ·  Kaspa Node + KCC20 Indexer

**Operator pilot 0.4.0 RC3**  ·  Windows 11 x64 and Ubuntu 24.04 LTS amd64  ·  Unsigned

Run the KCC20 Indexer with an existing compatible node, or install both services together. The software is free. Start with **Mainnet**. This is an early operator release. Keep a backup and read the [test results and limits](TESTING.md) before installation.

**[Download for Windows 11](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.3/TokenDepot-Indexer-0.4.0-rc3-Windows-11-x64.zip)**  ·  **[Download for Ubuntu](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.3/td-osp_0.4.0-rc3_amd64.deb)**  ·  [Checksums and release notes](https://github.com/token-depot/osp-operator/releases/tag/v0.4.0-rc.3)

## Which option do I need?

| What you have | Choose | Result |
| --- | --- | --- |
| The Token Depot v2.3.0 Mainnet pilot is already running | **Indexer only** | Keep the current node and its existing drive. The default local Borsh address is `ws://127.0.0.1:38110/`. |
| Another local v2.3.0 node with UTXO and covenant indexing | **Indexer only** | Enter its local Borsh wRPC address. Leave its configuration in place. |
| Only MyKAI with Kaspad v2.1.0, or no suitable node | **Node + Indexer** | Set up a separate Kaspad v2.3.0 with its own data directory and ports. Allow time for a new sync. |
| Ubuntu and only a node is needed | **Node only** | The Indexer and witness can be added later. |

**Using MyKAI?** Leave it installed. Setup never needs a MyKAI password, wallet, private key or chain folder. The combined option runs a second node. If you already installed the earlier Token Depot node, choose **Indexer only**. On Windows, an elevated PowerShell window can check for that service with `Get-Service osp-node-mainnet -ErrorAction SilentlyContinue`.

### Before downloading

1. **Arrange a second source for each Indexer.** Ask another operator for a synced Kaspa v2.3.0 **Borsh wRPC** endpoint on the same network. Use a bare `wss://host:port/` address, or a local `ws://127.0.0.1:port/` tunnel to that separate node. Keep an authorized tunnel available after restart. A JSON endpoint, web dashboard, peer port or second address for the same node will fail validation. Avoid credentials, paths and query strings. No witness or remote account is bundled. Without two distinct synced nodes the Indexer waits.
2. **Check space.** Allow at least 36 GiB free for Indexer only, 136 GiB for Node + Indexer or 120 GiB for Ubuntu Node only on one network. Both networks require 52, 252 or 220 GiB respectively. These are initial checks. Monitor growth, especially during sync. Reserve separate room for the OS and other applications.
3. **Check the download.** Compare the file's SHA-256 to the corresponding entry in [SHA256SUMS.txt](https://github.com/token-depot/osp-operator/releases/download/v0.4.0-rc.3/SHA256SUMS.txt). The checksum detects a changed download. It does not establish publisher identity. If a hash differs or the source is uncertain, stop. Keep Windows security protections enabled.

## Windows 11

![Illustrated Windows data drive and witness selection](docs/windows.svg)

1. Download the Windows **ZIP** above. Open PowerShell in the download folder and check it.

   ```powershell
   Get-FileHash .\TokenDepot-Indexer-0.4.0-rc3-Windows-11-x64.zip -Algorithm SHA256
   ```

2. Use **Extract All**. In the extracted folder, check the EXE against the EXE checksum in the same list.

   ```powershell
   Get-FileHash .\TokenDepot-Indexer-0.4.0-rc3-win11-x64.exe -Algorithm SHA256
   ```

3. If you trust the verified file, right-click the EXE and choose **Run as administrator**. Windows may report an unknown publisher. Allow a moment for Setup to check drives and services. If MyKAI stays in front, select **Token Depot | Indexer Setup** on the Windows taskbar. Keep the EXE for **Status**, **Pause**, **Resume** and **Remove**.
4. Select the components from the table and choose **Mainnet**. Choose the existing **fixed NTFS drive** by letter, capacity and free space. A 10 TB drive may have any letter. The illustration uses T as an example. Setup creates private folders. It does not repartition, format or move your existing data. If the drive is missing from the list, stop and check the drive type. Never reformat an occupied drive to make it appear here.
5. Confirm the local address and enter the separate witness. Click **Install**, read the services, folders and endpoints, then confirm only if they are correct. A combined install selects its own local address.
6. Run Setup again and select **Status**. Allow time for the new node to find peers and sync. Services use automatic delayed startup. After reboot, allow a few minutes for them to appear.

Program files remain under `C:\Program Files\Token Depot Indexer 0.4.0-rc3`. The new database folders start with `TokenDepot-osp-` on the chosen drive. Keep the same drive attached with the same letter. For troubleshooting read `service.log` in the corresponding service folder. Avoid sharing raw logs or private keys.

## Ubuntu 24.04 LTS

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
