# carl-allen implementation and acceptance plan

30 December 2026 · Proposed work · [Functional readiness audit](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/docs/audits/2026-12-30-functional-readiness.md) · [Planning baseline](https://github.com/splitintech/carl-allen/commit/eff18e9c71a910e3e22d34db82abaf48c1086e54).

**Starting point.** The CLI/MCP backend runs locally. Provider-backed publishing still needs channel-level acceptance.

**Accountable roles.** Outreach maintainer for import, queue and adapters. The operator of each publishing account owns its staging receipt.

**Prepare before starting.** Use a clean Node 22 or 24 checkout, private canonical SQLite paths, synthetic campaigns, a test agent host and an authorised test destination for each channel.

## Remaining audit items

| Audited workflow | Open work recorded in the audit | Steps |
| --- | --- | --- |
| Connect an agent | Run the same path in each supported agent host with a newly provisioned workspace. | 3, 4, 6 |
| Review and publish | For each enabled channel, record a reviewed submission, upstream receipt, retry handling and final delivery before claiming account readiness. | 3, 4, 5 |
| Restore operational state | Use a canonical private backup directory and run a restore on the deployment volume with realistic data. | 1, 2, 6 |

The public version queries returned [@splitin/outreach-cli@0.0.0](https://registry.npmjs.org/@splitin%2Foutreach-cli/0.0.0) (HTTP 404), [@splitin/outreach-core@0.0.0](https://registry.npmjs.org/@splitin%2Foutreach-core/0.0.0) (HTTP 404). The release steps below use those results as the starting point.

## Implementation sequence

### 1. Separate the import regression from backup-path failures

Run the import preview on 100,000 generated rows on the same machine with an idle process, then with concurrent packages. Capture elapsed time, peak memory, rows classified and SQLite calls. Compare the canonical temporary-directory case with the macOS symlinked path already rejected by backup validation.

**Acceptance.** The maintainer can reproduce or bound the 10-second miss and account for the initial backup failures without loosening the backup directory checks.

### 2. Meet the existing preview budget

Profile parsing, matching and database access separately. Batch lookups or streamline the measured hot path, preserving deduplication and row-level reasons. Rerun the original 100k assertion and smaller datasets alongside the queue and CLI suites.

**Acceptance.** All 100,000 rows get the expected decisions within the existing budget on the recorded reference environment. Repeated isolated measurements, memory use and full-suite results accompany the change.

### 3. Review the shared mail work and its actual consumers

Review the MIME and OAuth changes on [draft PR #17](https://github.com/splitintech/carl-allen/pull/17) against the source and installable versions of the public Spiderman modules it consumes. Test real artifact imports, token refresh with a fixture and message formatting. Record whether the operators will use source-built artifacts or a versioned release.

**Acceptance.** A clean consumer loads the reviewed dependency versions and the mail adapter tests pass. The project records merge or deferral of the existing draft and the supported installation path.

### 4. Qualify agent-to-worker handoff

Launch the built stdio server in each supported client selected for release, list the ten allowed tools, create or inspect a disposable campaign, and compare the agent-visible result with SQLite and the operator review screen. Restart the worker after it claims a job.

**Acceptance.** The same campaign ID and approved payload survive reconnect and restart. The agent can see an actionable error or a durable final status.

### 5. Qualify each enabled publishing channel

Use the adapters actually configured in the release. Run a text post and, where supported, an original media attachment. Compare review, dispatch, upstream receipt and final post. Simulate a lost acknowledgement and reconcile by the original idempotency identity before any retry.

**Acceptance.** The operator retains one redacted receipt per enabled channel and records which channels remain fixture-only. Replaying the approved job creates one published item.

### 6. Restore and release a candidate

Stop dispatch, snapshot a disposable database using the supported backup directory, restore it to a fresh private volume and reconcile queued and ambiguous jobs. Run the packed CLI and MCP from a clean checkout. Replace development version placeholders only for a distribution elected for release.

**Acceptance.** The restored operator can reopen the campaign, see the same decisions and resume only confirmed pending work. The release record identifies artifact versions, supported clients and qualified channels.

## Verification

- Compile the public clients and server. `npm run build`.
- Exercise the complete suite including the 100k preview. `npm test`.
- Check the real stdio handshake. `npm run mcp:smoke`.
- Inspect the consumer packages. `npm run check:packed`.

## Recovery and handoff

Keep the prior CLI, adapter versions and SQLite snapshot together. If a submission lacks a reliable receipt, pause that channel and reconcile it in the provider console before resuming the queue.

## Source and test references

- [scripts/mcp-smoke.mjs](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/scripts/mcp-smoke.mjs)
- [packages/outreach-store-sqlite/src/backup.ts](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/packages/outreach-store-sqlite/src/backup.ts)
- [packages/outreach-import/src/importer.test.ts](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/packages/outreach-import/src/importer.test.ts)
- [docs/runbook.md](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/docs/runbook.md)
- [docs/maintenance.md](https://github.com/splitintech/carl-allen/blob/eff18e9c71a910e3e22d34db82abaf48c1086e54/docs/maintenance.md)
