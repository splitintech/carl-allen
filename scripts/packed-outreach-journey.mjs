// Copied beside the installed packages by check-packed.mjs. All delivery stays on loopback.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { IDEMPOTENCY_HEADER, verifyAuditChain } from '@splitin/outreach-contracts';
import {
  addContact, authenticate, createApiToken, createCampaign, createEngine, createTemplate,
  engagedKillSwitch, registerProviderAccount, setSendGate,
} from '@splitin/outreach-core';
import { FakeGmailServer } from '@splitin/outreach-fakes';
import { gmailAdapter, googleRefreshTokenSource } from '@splitin/outreach-provider-email-gmail';
import { createApp } from '@splitin/outreach-server';
import { openSqliteDatabase } from '@splitin/outreach-store-sqlite';

const run = promisify(execFile);
const directory = process.cwd();
const source = join(directory, 'journey.sqlite');
const cli = join(directory, 'node_modules', '.bin', 'outreach');
const mcp = join(directory, 'node_modules', '.bin', 'outreach-mcp');
const config = join(directory, 'test-provider.mjs');
const recipient = 'recipient@example.com';
const scheduled = () => db.prepare(
  'SELECT id, state, payload, content_hash, idempotency_key, rfc_message_id FROM scheduled_actions WHERE campaign_id = ? ORDER BY id',
).all(campaignId).map((row) => ({ ...row }));

const gmail = await new FakeGmailServer({ replaceMessageId: true }).start();
const env = { PATH: process.env.PATH, FIXTURE_GRANT: gmail.grant(), FIXTURE_GMAIL: gmail.url };
const invoke = async (path, args, extraEnv = {}) => {
  const { stdout } = await run(process.execPath, [cli, '--db', path, '--json', ...args], {
    cwd: directory, env: { ...env, ...extraEnv }, timeout: 90_000,
  });
  return JSON.parse(stdout);
};
async function withAgent(path, test) {
  const client = new Client({ name: 'packed-consumer', version: '1' }, { capabilities: { elicitation: { form: {} } } });
  const transport = new StdioClientTransport({ command: process.execPath, args: [mcp, '--db', path], stderr: 'pipe' });
  try {
    await client.connect(transport);
    const names = (await client.listTools()).tools.map(({ name }) => name).sort();
    assert.deepEqual(names, [
      'outreach_approvals_list', 'outreach_campaign_get', 'outreach_campaign_prepare', 'outreach_commit',
      'outreach_import_preview', 'outreach_pause', 'outreach_review_list', 'outreach_sequence_preview',
      'outreach_status', 'outreach_task_done',
    ]);
    return await test(client, async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, JSON.stringify(result.content));
      const { data, trust } = JSON.parse(result.content[0].text);
      assert.equal(trust, 'untrusted_data');
      return data;
    });
  } finally {
    await client.close();
    await transport.close();
  }
}

let db;
let campaignId;
try {
  await invoke(source, ['init']);
  db = openSqliteDatabase(source);
  const engine = createEngine({
    db,
    adapters: [gmailAdapter({ api: gmail.url, tokens: googleRefreshTokenSource({ tokenUrl: `${gmail.url}/token` }), purposes: ['automated_outreach'], settleMs: 0 })],
    secrets: { get: async () => gmail.grant() },
    workerId: 'packed-preparation',
  });
  const identity = db.prepare('SELECT external_ref FROM principals LIMIT 1').get().external_ref;
  const admin = authenticate(db, 'default', identity, 'cli', 'fixture');
  const accountId = await registerProviderAccount(engine, admin, {
    provider: 'gmail', externalAccountId: gmail.mailbox, purposes: ['automated_outreach'], secretRef: 'env:FIXTURE_GRANT',
    sender: { name: 'Synthetic Sender', address: gmail.mailbox, postalAddress: '1 Example Street' },
  });
  setSendGate(engine, admin, { mode: 'allowlist', allow: [recipient] }, 'Synthetic Gmail API fixture');
  addContact(engine, admin, { fullName: 'Synthetic Recipient', email: recipient, timezone: 'UTC', consentBasis: 'legitimate_interest' });
  const apiToken = createApiToken(engine, admin, { principalId: admin.principalId, name: 'Synthetic review', roleCeiling: 'admin', ttlDays: 1 }).token;
  const app = createApp({ engine });
  const operator = async (path, body) => {
    const headers = { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' };
    const response = await app.request(path, body ? { headers, method: 'POST', body: JSON.stringify(body) } : { headers });
    assert(response.ok, `Operator API ${path}: ${response.status}`);
    return response.json();
  };
  createTemplate(db, admin, { name: 'fixture', channel: 'email', subject: 'Synthetic approved subject', text: 'Synthetic approved body.' }, engine.now());
  ({ campaignId } = createCampaign(engine, admin, { name: 'Synthetic packed journey', providerAccountId: accountId, playbook: `
apiVersion: outreach.splitin.net/v1alpha1
kind: Playbook
metadata: { name: packed-journey }
spec:
  purpose: automated_outreach
  policy:
    approval: first_batch_then_campaign
    firstBatchSize: 2
    unsubscribe: reply
    window: { timezone: UTC, fallback: UTC, days: [Mon, Tue, Wed, Thu, Fri, Sat, Sun], start: "00:00", end: "23:59" }
    limits: { accountPerDay: 50, domainPerDay: 10, recipientMinGap: P1D }
  steps:
    - { id: intro, type: email.send, template: fixture@1 }
` }));

  const approve = async (id, hash) => operator(`/v1/approvals/${id}/decide`, { decision: 'approved', operationHash: hash });
  const action = await withAgent(source, async (_client, call) => {
    const status = await call('outreach_status', {});
    assert(status.campaigns.some(({ id }) => id === campaignId));
    return call('outreach_campaign_prepare', { campaignId });
  });
  const pending = (await operator('/v1/approvals')).approvals.find(({ id }) => id === action.preview.approvalId);
  assert.equal(pending.operation_hash, action.preview.operationHash);
  await approve(pending.id, pending.operation_hash);
  await withAgent(source, async (client, call) => {
    const { ElicitRequestSchema } = await import('@modelcontextprotocol/sdk/types.js');
    client.setRequestHandler(ElicitRequestSchema, (request) => {
      assert(request.params.message.includes(action.operationHash));
      return { action: 'accept', content: { confirm: true } };
    });
    const argumentsForCommit = { operationId: action.operationId, operationHash: action.operationHash };
    await call('outreach_commit', argumentsForCommit);
    const replay = await client.callTool({ name: 'outreach_commit', arguments: argumentsForCommit });
    assert.equal(replay.isError, true);
  });
  const batch = (await operator('/v1/approvals')).approvals.find(({ id }) => id !== pending.id);
  assert(batch);
  assert.equal(scheduled().length, 1);
  const [{ id, payload, content_hash: contentHash, idempotency_key: key, rfc_message_id: messageId }] = scheduled();
  const [reviewed] = batch.preview.actions;
  assert.equal(reviewed.id, id);
  assert.equal(reviewed.contentHash, contentHash);
  assert.equal(reviewed.subject, JSON.parse(payload).subject);
  await approve(batch.id, batch.operation_hash);

  writeFileSync(config, `import { gmailAdapter, googleRefreshTokenSource } from '@splitin/outreach-provider-email-gmail';
const api = process.env.FIXTURE_GMAIL;
const gmail = gmailAdapter({ api, tokens: googleRefreshTokenSource({ tokenUrl: api + '/token' }), purposes: ['automated_outreach'], settleMs: 0 });
const send = gmail.email.send;
const email = { ...gmail.email, async send(...args) {
  const result = await send(...args);
  if (result.kind === 'accepted' && process.env.FIXTURE_EXIT_AFTER_ACCEPT === '1') process.kill(process.pid, 'SIGKILL');
  return result;
}};
export default { adapters: [{ ...gmail, email }], execution: { executeLeaseMs: 1000, reconcileDelayMs: 0 } };
`);
  const worker = ['worker', '--once', '--config', config];
  await assert.rejects(invoke(source, worker, { FIXTURE_EXIT_AFTER_ACCEPT: '1' }), { signal: 'SIGKILL' });
  assert.equal(scheduled()[0].state, 'executing');
  const delivered = () => gmail.messages.filter(({ labelIds }) => labelIds.includes('SENT'));
  assert.equal(delivered().length, 1);
  assert.equal(delivered()[0].headers.find(({ name }) => name.toLowerCase() === IDEMPOTENCY_HEADER.toLowerCase()).value, key);
  assert.equal(delivered()[0].headers.find(({ name }) => name === 'Subject').value, 'Synthetic approved subject');

  const backupDirectory = mkdtempSync(join(directory, 'backups-'));
  const snapshot = await invoke(source, ['backup', '--backup-dir', backupDirectory, '--backup-every-hours', '24']);
  assert.equal(snapshot.status, 'created');
  const restoredPath = join(mkdtempSync(join(directory, 'restored-')), 'journey.sqlite');
  const restored = await invoke(restoredPath, ['restore', '--snapshot', snapshot.path]);
  assert.equal(restored.dispatchPaused, true);
  assert.deepEqual(restored.actions, [{ state: 'executing', count: 1 }]);
  db.close();
  db = openSqliteDatabase(restoredPath);
  assert.equal(engagedKillSwitch(db, 'default', accountId, campaignId), 'global');
  assert.deepEqual(scheduled(), [{ id, state: 'executing', payload, content_hash: contentHash, idempotency_key: key, rfc_message_id: messageId }]);

  // Wait for the dead worker's real SQLite lease to expire before running a new process.
  const { lease_expires_at: expiresAt } = db.prepare('SELECT lease_expires_at FROM scheduled_actions WHERE id = ?').get(id);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, expiresAt - Date.now() + 2)));
  const report = await invoke(restoredPath, worker);
  assert.equal(report.reconcile.found, 1);
  await invoke(restoredPath, worker);
  assert.equal(delivered().length, 1);
  assert.deepEqual(scheduled(), [{ id, state: 'succeeded', payload, content_hash: contentHash, idempotency_key: key, rfc_message_id: messageId }]);
  await withAgent(restoredPath, async (_client, call) => {
    const status = await call('outreach_campaign_get', { campaignId });
    assert.deepEqual(status, await invoke(restoredPath, ['campaign', 'status', campaignId]));
    assert.equal(status.actions.succeeded, 1);
  });
  assert.equal(verifyAuditChain(db).ok, true);
  console.log('Packed CLI and real stdio SDK client shared a campaign and approval, then restored a killed worker and reconciled one Gmail fixture delivery.');
} finally {
  db?.close();
  await gmail.stop();
}
