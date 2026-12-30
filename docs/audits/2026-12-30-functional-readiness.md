# carl-allen functional readiness audit

30 December 2026 · Reviewed `main` at [c594c12d4e](https://github.com/splitintech/carl-allen/commit/c594c12d4e95d5a65a48784bfc99efd358090359).

**The CLI/MCP backend runs locally. Provider-backed publishing still needs channel-level acceptance.**

The workflow stores campaigns and approvals, supports SQLite persistence and workers, and exposes CLI, HTTP and local MCP clients. The Publishing Studio can use browser fixtures. External delivery depends on configured channel adapters.

## User workflows and backend coverage

| Workflow | Evidence at this revision | Remaining boundary |
| --- | --- | --- |
| Connect an agent | The built stdio subprocess completed a real MCP handshake, exposed the expected ten-tool allowlist and returned status. | Run the same path in each supported agent host with a newly provisioned workspace. |
| Review and publish | The source separates campaign preparation, human review, queued work, provider submissions and receipts. The browser fixture uses simulated accounts and uploads. | For each enabled channel, record a reviewed submission, upstream receipt, retry handling and final delivery before claiming account readiness. |
| Restore operational state | The repository has on-demand and scheduled SQLite backup validation. The first local run rejected the macOS symlinked temporary path and missed a 100k-row performance threshold. | Use a canonical private backup directory and run a restore on the deployment volume with realistic data. |

## Verification record

| Check | Entry point | Observed result |
| --- | --- | --- |
| build | `npm run build` | Passed |
| mcp-smoke | `npm run mcp:smoke` | Passed |
| tests-canonical-temp | `npm test` | Failed · 1 failed \| 685 passed \| 106 skipped (792) |
| tests | `npm test` | Failed · 17 failed \| 669 passed \| 106 skipped (792) |

GitHub reported **success** on the reviewed commit.

- [gateway](https://github.com/splitintech/carl-allen/actions/runs/52283440091/job/161689014131) — success.
- [browser-fixtures](https://github.com/splitintech/carl-allen/actions/runs/52283440112/job/161689013950) — success.
- [check (22)](https://github.com/splitintech/carl-allen/actions/runs/52283440209/job/161689014921) — success.
- [check (24)](https://github.com/splitintech/carl-allen/actions/runs/52283440209/job/161689014382) — success.

The canonical temporary directory resolved the backup failures. In the full rerun the 100,000-row import preview still exceeded its 10-second budget on the audit machine. GitHub’s checked platforms passed.

## Distribution and hosted evidence

GitHub listed no published release for this repository at the time of review. The source revision is identified above.

| Exact package checked | Registry response |
| --- | --- |
| [@splitin/outreach-cli@0.0.0](https://registry.npmjs.org/@splitin%2Foutreach-cli/0.0.0) | HTTP 404 · version unavailable from the public registry |
| [@splitin/outreach-core@0.0.0](https://registry.npmjs.org/@splitin%2Foutreach-core/0.0.0) | HTTP 404 · version unavailable from the public registry |

The [public engineering page](https://www.splitin.net/engineering/open-internal-tools/carl-allen) returned HTTP 200 with Vercel’s `react-request-ssr` response header and a heading in the original HTML. This checks the product page. The workflow results above describe the executable itself.

## Implemented on an open development branch

[Draft PR #17](https://github.com/splitintech/carl-allen/pull/17) at [e7b7e143a1](https://github.com/splitintech/carl-allen/commit/e7b7e143a1a9c6acc0bac7c7c524c7395aab1f0d) changes the outreach MIME and provider OAuth modules and their integration tests to use shared Spiderman helpers. GitHub reported successful checks on the draft. Its integration is additional branch work and does not establish real mailbox delivery on the audited default revision.

## Acceptance still open

Validate one authorised end-to-end campaign per advertised live channel, including media, review, receipts and restore behavior. Keep unresolved provider or performance conditions visible.

## Reviewed source

- [scripts/mcp-smoke.mjs](https://github.com/splitintech/carl-allen/blob/c594c12d4e95d5a65a48784bfc99efd358090359/scripts/mcp-smoke.mjs)
- [packages/outreach-store-sqlite/src/backup.ts](https://github.com/splitintech/carl-allen/blob/c594c12d4e95d5a65a48784bfc99efd358090359/packages/outreach-store-sqlite/src/backup.ts)
- [packages/outreach-import/src/importer.test.ts](https://github.com/splitintech/carl-allen/blob/c594c12d4e95d5a65a48784bfc99efd358090359/packages/outreach-import/src/importer.test.ts)
- [docs/runbook.md](https://github.com/splitintech/carl-allen/blob/c594c12d4e95d5a65a48784bfc99efd358090359/docs/runbook.md)
- [docs/maintenance.md](https://github.com/splitintech/carl-allen/blob/c594c12d4e95d5a65a48784bfc99efd358090359/docs/maintenance.md)
