# Mainnet Indexer • RC6 qualification

Updated 1 January 2027 UTC. This is a source candidate. The Windows RC4 and Ubuntu RC5 downloads are unchanged.

## Incidents and expected behavior

| Issue | Finding | Required response |
|---|---|---|
| Reader disagreement | A selected branch can change during comparison. A stale proof must never authorize a replacement. | Hold the verified tip, retain both branches and require fresh agreement. |
| Interrupted publication | A block changed after signing and before promotion. A service upgrade also left the pending recovery check pinned to an older build. | Rehearse interrupted and committed generations. Check every recovery profile alongside its writer before rollout. Preserve sequence continuity and the displaced evidence. |
| Pruning and slow verification | Both previous combined pilots exceeded the 90-second freshness objective during the same interval. The independent node paused for about 89 seconds during pruning. Timing supports a common cause. Per-request traces were unavailable. | Record locally while the verifier is unavailable. Keep stale data visibly stale. Preserve failed samples in the reliability record. |
| Storage pressure | A disk reserve and a separate trial file limit can each stop intake. | Measure the journal and the ledger separately. Retain pending data, alert on a held cursor and expand storage before reaching the reserve. |
| Data fidelity | Initial JSON round-tripping omitted optional fields. A second fixture used a different field order from the normalizer. | Use the pinned runtime's structured serialization. Compare the full records and the ordered verification digest. Keep strict disagreement checks. |

## Two checkpoints

After the initial two-source Mainnet anchor, a dedicated worker reads the local node. Each transaction group is checked against the node's separately requested, ordered acceptance IDs. The worker stores the original records and normalized blocks in a private SQLite journal with compressed bodies, checksums, WAL and full synchronous commits. A single commit covers the page, branch changes and local cursor. A restart resumes that cursor. A missing journal with an existing origin receipt stops intake.

The verified Indexer consumes stored pages under a fresh selected path, confirmation depth, distinct reader identity and independent page proof. Only that path can advance the verified ledger and publish a signed result. A captured transaction is not proof of a wallet balance. No capture data is served over HTTP. The original Testnet-10 path is unchanged.

Keep the whole private data directory together, including SQLite sidecars when present. Use a consistent backup or stop the service cleanly before copying. The journal retains accepted bodies and displaced branches and will grow. No automatic deletion is enabled. Check free space before prolonged operation. Never delete the journal to clear an error.

If local pruning removes a body already recorded, recovery uses the saved body and ordered counts. If an unseen range has vanished, or a required header or independent proof is unavailable, preserve the last checkpoint. Recover missing evidence from an independently validated source. Never silently skip ahead or initialize a replacement database.

## Evidence and remaining work

- [x] Simulated verification outage and restart. Compared 160 groups and 480 ordered accepted transaction IDs with an uninterrupted control.
- [x] Held on incomplete evidence, reversed IDs, missing parent, conflicting writer, deep rewind, low space, corruption and missing state. Confirmed an interrupted database transaction rolled back.
- [x] Beelink live Mainnet comparison with local count and body reads disabled during replay. All 68 accepted records from 47 blocks matched an independent fresh local read after recovery. The remote verifier confirmed the normalized page. No customer export.
- [x] Abrupt Linux collector process kill, restart and SQLite integrity check. One transient gap held and retried. All 65 selected groups and 93 accepted transactions remained contiguous.
- [x] Built both candidates. Verified the Windows x64 executable and Ubuntu amd64 package against the pinned binaries and manifests. The five core acquisition and replay modules match byte for byte. Passed 47 JavaScript cases and both network fixtures.
- [x] Extracted each package on the Beelink. Five signed cases per package passed using throwaway keys. Covered one- and two-block replacements, interrupted and committed signatures, direct and automatic readers, altered result rejection and unavailable local bodies.
- [x] Managed Mainnet loop in a private Linux directory. Four verification attempts failed as injected. Capture progressed and the verified ledger stayed at its original anchor. The first private signed delivery followed recovery without a manual restart.
- [x] Longer verification outage on the Beelink. The Windows payload ran under Linux. For 120 seconds the lab blocked only verifier access. At 118 seconds, 45 batches were durable, seven verification attempts had failed and no delivery had been signed. Automatic publication resumed about six seconds after access returned. All 165 block links and 241 accepted transactions through the new signed tip were present. This tests an injected outage, not a physical Windows reboot or actual deletion of live chain data.
- [x] Reconstructed 65 stored groups and all 93 accepted transactions offline with the pinned public normalizer. All 18 normalized entries matched and included the required spent-output data.
- [ ] Repeat a complete fresh install, reboot, recovery, removal and data preservation with RC6 on Windows 11 x64 and Ubuntu 24.04. Protect any pre-existing MyKAI instance.
- [ ] Complete sustained sync, actual pruning-cycle coverage and a continuous 24-hour freshness run on the new candidates. A simulated outage does not establish an uptime guarantee.
- [ ] Qualify capacity growth, recovery beyond the available header window, and safe signed handover independently. Keep production signing authority unchanged.
- [ ] Approve public binaries, checksums, signatures and user instructions only after native qualification. Keep the earlier tagged downloads available.
