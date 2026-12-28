import { z } from 'zod';
import { extractWorkPackage, workPackageTemplate } from '@splitin/outreach-import';
import {
  ConflictError, decideApproval, getWorkPackage, listWorkPackages, prepareWorkPackage,
  repairWorkPackage, requireRole, storeWorkPackage, type Engine,
} from '@splitin/outreach-core';
import type { Hono } from 'hono';
import { auth, type ServerEnv } from './app';

const page = z.object({ cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }).passthrough();
const repair = z.object({
  manifest: z.unknown().optional(),
  accountMap: z.record(z.string(), z.string()).optional(),
  mediaMap: z.record(z.string(), z.string()).optional(),
}).strict();

export function registerWorkPackageRoutes(app: Hono<ServerEnv>, engine: Engine): void {
  app.get('/v1/work-packages/template', (c) => { requireRole(auth(c), 'viewer'); return c.json({ html: workPackageTemplate() }); });
  app.post('/v1/work-packages', async (c) => {
    const input = z.object({ name: z.string().min(1).max(200), html: z.string().min(1).max(20 * 1024 * 1024) }).strict().parse(await c.req.json());
    let extracted;
    try { extracted = extractWorkPackage(input.html); }
    catch (e) { throw new ConflictError((e as Error).message); }
    return c.json({ package: storeWorkPackage(engine, auth(c), { ...input, ...extracted }) }, 201);
  });
  app.get('/v1/work-packages', (c) => {
    const q = page.parse(c.req.query());
    const packages = listWorkPackages(engine, auth(c), q.cursor, q.limit);
    return c.json({ packages, nextCursor: packages.length === q.limit ? packages.at(-1)?.id : null });
  });
  app.get('/v1/work-packages/:id', (c) => c.json({ package: getWorkPackage(engine, auth(c), c.req.param('id')) }));
  app.patch('/v1/work-packages/:id', async (c) => c.json({ package: repairWorkPackage(engine, auth(c), c.req.param('id'), repair.parse(await c.req.json())) }));
  app.post('/v1/work-packages/:id/prepare', (c) => c.json(prepareWorkPackage(engine, auth(c), c.req.param('id'))));
  app.post('/v1/plan-authorizations/:id/approve', async (c) => {
    const input = z.object({ operationHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(await c.req.json());
    const approval = decideApproval(engine, auth(c), { approvalId: c.req.param('id'), decision: 'approved', ...input });
    engine.db.prepare("UPDATE work_packages SET status='scheduled',updated_at=? WHERE workspace_id=? AND id=?").run(engine.now(), auth(c).workspaceId, approval.subject_id);
    const actions = engine.db.prepare('SELECT id FROM scheduled_actions WHERE approval_id=?').all<{ id: string }>(approval.id);
    return c.json({ approved: true, packageId: approval.subject_id, actionIds: actions.map((a) => a.id) });
  });
  app.post('/v1/plan-authorizations/:id/reject', async (c) => {
    const input = z.object({ operationHash: z.string().regex(/^[a-f0-9]{64}$/), reason: z.string().max(500).optional() }).strict().parse(await c.req.json());
    const approval = decideApproval(engine, auth(c), { approvalId: c.req.param('id'), decision: 'rejected', operationHash: input.operationHash, reason: input.reason ?? 'Plan rejected in Publishing Studio' });
    engine.db.prepare("UPDATE work_packages SET status='needs_repair',authorization_id=NULL,updated_at=? WHERE workspace_id=? AND id=?").run(engine.now(), auth(c).workspaceId, approval.subject_id);
    return c.json({ rejected: true });
  });
}
