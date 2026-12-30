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

## Candidate qualification on 30 December

| Step | Implemented and verified locally | Operator acceptance |
| --- | --- | --- |
| 1–2. Import and backup paths | On macOS 27.2.1 arm64 with Node 24.13.1, an earlier source replay classified 100,000 rows in 10.67 s. The timed phases were 0.44 s parsing, 0.76 s normalization, 5.31 s duplicate matching, 1.21 s classification and canonical hashing, and 2.84 s staging writes. The worker process reported about 346 MiB peak RSS. On a fresh workspace this meant 100,000 email and 100,000 organization/name lookups. The candidate skips those lookups after two scoped existence probes, adds a case-folded name index for populated workspaces, and streams the existing canonical preview digest. A focused rerun passed in 5.36 s. During heavy machine load the candidate classified all rows in 12.49 s with 0.14 s spent matching and about 238 MiB peak RSS. A separate focused run under load took 12.37 s. The 10-second budget stays in force. Temporary backup test directories now start from the canonical OS path. Tests still reject symlinked and otherwise unsafe backup paths. | Capture the target host’s timings with its usual load and data. |
| 3. Shared mail | Reviewed the MIME and loopback OAuth changes from [draft PR #17](https://github.com/splitintech/carl-allen/pull/17). This candidate incorporates the transport changes on current main via the public MIT alpha.2 archives. Both npm SHA-512 values matched the lockfile and the release points to source commit `bb20f39733e7327c28b8e8cb0c44ec510a118aeb`. The adapter keeps `X-Outreach-Key`, the message-ID contract and immediate wrong-state rejection. The upstream alpha.2 helper returns a bare HTTP 400 for a wrong-state callback. Use the Node 22 or 24 source-built tarballs for this candidate. [Spiderman release](https://github.com/splitintech/spiderman/releases/tag/v0.1.0-alpha.2) | The original draft remains open. The candidate is built from source, with no Carl Allen npm release or version change. |
| 4. Agent handoff | An isolated Codex App Server profile listed the ten tools and called `outreach_status` against a disposable workspace. Claude Code reported `Connected` for the built stdio server in a separate profile. Cursor Agent listed all ten tools after approving only the synthetic project’s server in an isolated profile. The packed SDK fixture exercised host form confirmation on reconnect and matched the reviewed action and content hash against the operator HTTP endpoint. | Claude Code and Cursor Agent still need human-reviewed form submissions. Hosted ChatGPT and Papr desktop operator checks remain open. |
| 5. Channel qualification | Local provider suites exercise Gmail and Microsoft Graph OAuth refresh, MIME, receipts and lost-ack reconciliation. Zoho supports read and reviewed drafts with manual completion in Zoho. A focused Chromium job passed 12 cases, including video receipts for LinkedIn, X, Instagram and TikTok, image uploads for LinkedIn, X and Instagram, and an ambiguous submit held for review. When the adapter lacks a reliable upstream receipt, the review workflow requires the operator to confirm the outcome before retry. | Approve disposable accounts and one destination per enabled real channel. Keep the dated redacted receipt, original action identity and final provider record for each text or supported media test. |
| 6. Restore and release | `outreach restore` validates and migrates an existing snapshot in a private staging directory, verifies its audit chain and engages the global kill switch before creating a fresh target with atomic no-overwrite semantics. Regression tests reject corrupt and symlinked sources, existing targets and existing sidecars. The installed fixture killed a worker after one Gmail fixture acceptance. The restored copy retained the same campaign, approved payload, idempotency key and message ID. A new worker reconciled the receipt, a further pass left the delivery count at one, and MCP and CLI agreed on the final status. | Repeat the restore on the deployment volume with a stopped worker and current suppression data. An admin releases the kill switch after upstream reconciliation. |


### Check results

- `npm run build`, workspace typecheck, package boundaries, secret scan, line limits and migration inventory passed. The Node 22 `npm run mcp:smoke` check passed.
- `npm run check:packed` installed 14 tarballs into a clean consumer. All 14 package entry points loaded from both ESM and CommonJS, and the stdio approval, worker recovery and restore journey passed.
- `npm test -- --maxWorkers=2` finished with 685 passed, 106 skipped and two failures under heavy host load. The 100,000-row import exceeded its 10-second budget, and the Papr worker-wrapper fixture timed out waiting for its child to start. The broad Chromium run was stopped after five document UI timeouts. The focused browser publishing run passed 12 tests across two files.
- Reproduce the original import check with `npm test -- packages/outreach-import/src/importer.test.ts --maxWorkers=1 -t 'previews 100k'`.
- The public product page returned HTTP 200 and reported `react-request-ssr`. This is a hosted product page verification. The GitHub release listing had no Carl Allen release. [Carl Allen product page](https://www.splitin.net/engineering/open-internal-tools/carl-allen)

### GitHub Actions evidence

For the `55171da28b3f9b3f88d98f66b807143982480f19` source revision, GitHub Actions ran on Ubuntu for PR #23 and its matching branch push. All four Node jobs passed the full test suite and the packed consumer journey. The import durations below are the 100,000-row test timings reported by Vitest. [PR #23](https://github.com/splitintech/carl-allen/pull/23)

| Event | Node | Tests | 100,000-row test |
| --- | --- | --- | --- |
| PR #23 | 22 | 687 passed, 106 skipped | 2.786 s · [Job](https://github.com/splitintech/carl-allen/actions/runs/52829406831/job/163534979465) |
| PR #23 | 24 | 687 passed, 106 skipped | 3.373 s · [Job](https://github.com/splitintech/carl-allen/actions/runs/52829406831/job/163534979504) |
| Branch push | 22 | 687 passed, 106 skipped | 2.825 s · [Job](https://github.com/splitintech/carl-allen/actions/runs/52829394438/job/163534936618) |
| Branch push | 24 | 687 passed, 106 skipped | 2.032 s · [Job](https://github.com/splitintech/carl-allen/actions/runs/52829394438/job/163534936140) |

The pull request’s gateway and dependency review passed. Its browser suite passed all 147 tests across 28 files. [Gateway](https://github.com/splitintech/carl-allen/actions/runs/52829406662/job/163534978087) · [Dependency review](https://github.com/splitintech/carl-allen/actions/runs/52829406871/job/163534979475) · [Browser fixtures](https://github.com/splitintech/carl-allen/actions/runs/52829406599/job/163534977914)

The browser check on the documentation follow-up `72f78a5e` passed 146 of 147 tests. The host-CSP fixture rendered the source but did not collect a selection message after clicking Reference. The same test passed in the earlier PR, branch push and audited main runs. The previous UI could expose the iframe while its bridge was still initializing and discard an early selection. The preview now waits for the trusted acknowledgement before exposing controls. A timeout opens the document for reading while scheduling stays closed. The focused Chromium checks covered readiness, fallback, reload, stale messages and the actual host CSP. [Failed job](https://github.com/splitintech/carl-allen/actions/runs/52831676073/job/163542703054) · [Earlier branch push](https://github.com/splitintech/carl-allen/actions/runs/52829394435/job/163534935766) · [Audited main](https://github.com/splitintech/carl-allen/actions/runs/52283440112/job/161689013950)
