import { afterEach, describe, expect, it } from 'vitest';
import { WorkPackageManifest, sha256Hex } from '@splitin/outreach-contracts';
import { makeDomainEnv, type DomainTestEnv } from './domain.test-util';
import { registerProviderAccount } from './operations';
import { repairWorkPackage, storeWorkPackage } from './work-packages';
import { prepareWorkPackage } from './work-package-prepare';
import { decideApproval } from './approvals';
import { enqueueAction } from '../execution/enqueue';
import { claimActions, preflight } from '../execution/preflight';
import { workerActor } from '../execution/actions-repo';

const opened: DomainTestEnv[] = [];
afterEach(() => { for (const env of opened.splice(0)) env.engine.db.close(); });

describe('local provider and missed-slot fixtures', () => {
  it('returns a publication slot older than one hour to review and does not send it', async () => {
    const env = await makeDomainEnv();
    opened.push(env);
    const account = await registerProviderAccount(env.engine, env.admin, { provider: 'fake-social', externalAccountId: 'slot-owner', sender: { name: 'Slot', address: 'owner@example.invalid' }, purposes: ['social_publishing', 'social_messaging'], secretRef: 'env:FAKE_SOCIAL', executionPlacement: 'daytona-browser' });
    const now = env.now();
    const manifest = WorkPackageManifest.parse({ schemaVersion: 1, packageId: 'missed-slot', revision: 1, name: 'Missed slot', accountRefs: [{ id: 'a', channel: 'linkedin', label: 'First' }], publishingPlans: [{ id: 'day20', accountRef: 'a', channel: 'linkedin', text: 'Unsent late post', scheduledFor: new Date(now + 20 * 86_400_000).toISOString() }, { id: 'day31', accountRef: 'a', channel: 'linkedin', text: 'Later post', scheduledFor: new Date(now + 31 * 86_400_000).toISOString() }] });
    const html = '<html>missed slot fixture</html>';
    const stored = storeWorkPackage(env.engine, env.operator, { name: manifest.name, html, manifest, issues: [], sourceHash: sha256Hex(html) });
    repairWorkPackage(env.engine, env.operator, stored.id, { accountMap: { a: account } });
    const plan = prepareWorkPackage(env.engine, env.operator, stored.id);
    decideApproval(env.engine, env.approver, { approvalId: plan.authorizationId!, operationHash: plan.operationHash!, decision: 'approved' });
    env.setNow(now + 20 * 86_400_000 + 2 * 3_600_000);
    await env.engine.runOnce();
    expect(env.social.publishCalls).toBe(0);
    expect(env.engine.db.prepare('SELECT state, state_reason FROM scheduled_actions ORDER BY due_at LIMIT 1').get()).toEqual({ state: 'review', state_reason: 'missed_publishing_slot' });
    expect(env.engine.db.prepare('SELECT state FROM scheduled_actions ORDER BY due_at LIMIT 1 OFFSET 1').get()).toEqual({ state: 'scheduled' });
  });

  it('keeps a provider action unsent when no account credentials are attached', async () => {
    const env = await makeDomainEnv();
    opened.push(env);
    const actor = { kind: 'principal' as const, id: env.operator.principalId, source: 'test', traceId: 'unsent' };
    const action = enqueueAction(env.engine.db, { workspaceId: 'ws', kind: 'email.send', providerAccountId: null, recipient: 'ada@example.invalid', purpose: 'automated_outreach', payload: { text: 'No credentials' }, idempotencyKey: 'unsent', dueAt: env.now() }, actor, env.now()).action;
    const [claimed] = claimActions(env.engine.exec, workerActor(env.engine.exec.workerId, 'unsent'), 1);
    expect(claimed).toBe(action.id);
    expect(preflight(env.engine.exec, action.id, workerActor(env.engine.exec.workerId, 'unsent'))).toEqual({ kind: 'stopped', verdict: 'review' });
    expect(env.engine.db.prepare('SELECT state, state_reason FROM scheduled_actions WHERE id=?').get(action.id)).toEqual({ state: 'review', state_reason: 'provider_account_missing' });
    expect(env.engine.db.prepare('SELECT COUNT(*) AS n FROM action_attempts').get()).toEqual({ n: 0 });
    expect(env.fake.sendCalls).toBe(0);
    expect(env.social.publishCalls).toBe(0);
  });
});
