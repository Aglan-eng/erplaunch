/**
 * Phase 70.1 — go-live readiness gate.
 *
 * UAT → GOLIVE advance must refuse to advance while any IssueItem with
 * priority = CRITICAL is still open (status != RESOLVED). Non-CRITICAL
 * issues never block. The gate mirrors the closeout dual-signoff gate
 * one stage up.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import bcrypt from 'bcryptjs';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { engagementRoutes } from '../../src/routes/engagements.js';
import { getDb, bootstrapFirmAdmin, createIssue, updateIssue } from '../../src/db/index.js';

const JWT_SECRET = 'goliveGate-test-secret';
let cleanup: () => void;
let app: FastifyInstance;

async function buildTestApp(): Promise<FastifyInstance> {
  const f = Fastify({ logger: false });
  await f.register(cookie);
  await f.register(jwt, { secret: JWT_SECRET, cookie: { cookieName: 'token', signed: false } });
  await f.register(jwt, {
    namespace: 'portal',
    secret: 'portal-goliveGate-test-secret',
    cookie: { cookieName: 'portal_token', signed: false },
  });
  await f.register(engagementRoutes, { prefix: '/api/v1' });
  await f.ready();
  return f;
}

async function seedAtUat(): Promise<{ engagementId: string; token: string }> {
  const db = getDb();
  const firmId = createId();
  const userId = createId();
  const engagementId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?,?,?,?,?)`,
    args: [firmId, 'GoLive Firm', `golive-${createId()}`, 'STARTER', now],
  });
  const passwordHash = await bcrypt.hash('irrelevant', 4);
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt) VALUES (?,?,?,?,?,?,?)`,
    args: [userId, firmId, `${userId}@example.com`, 'Test', passwordHash, 'CONSULTANT', now],
  });
  await db.execute({
    sql: `INSERT INTO Engagement (id, firmId, clientName, status, createdAt, updatedAt) VALUES (?,?,?,?,?,?)`,
    args: [engagementId, firmId, 'GoLive Client', 'UAT', now, now],
  });
  await bootstrapFirmAdmin({ firmId, userId });
  const token = app.jwt.sign({
    userId,
    firmId,
    role: 'CONSULTANT',
    name: 'Test',
    email: `${userId}@example.com`,
  });
  return { engagementId, token };
}

beforeAll(async () => {
  ({ cleanup } = await setupTestDb());
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
  cleanup();
});
beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM RoleAuditLog`);
  await db.execute(`DELETE FROM EngagementRole`);
  await db.execute(`DELETE FROM FirmRole`);
  await db.execute(`DELETE FROM ActivityLog`);
  await db.execute(`DELETE FROM Message`);
  await db.execute(`DELETE FROM ConversationThread`);
  await db.execute(`DELETE FROM GenerationJob`);
  await db.execute(`DELETE FROM IssueItem`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
});

describe('POST /engagements/:id/advance — UAT → GOLIVE readiness gate', () => {
  it('blocks the transition when a CRITICAL issue is unresolved', async () => {
    const { engagementId, token } = await seedAtUat();
    await createIssue(engagementId, {
      title: 'Tax-rate calc returns wrong total',
      priority: 'CRITICAL',
    });

    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/engagements/${engagementId}/advance`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: { code: string; message: string; blocking: Array<{ title: string; priority: string }> };
    };
    expect(body.error.code).toBe('GOLIVE_READINESS_BLOCKED');
    expect(body.error.message).toContain('Go-live');
    expect(body.error.message).toContain('1 unresolved critical issue');
    expect(body.error.blocking).toHaveLength(1);
    expect(body.error.blocking[0]).toEqual({
      title: 'Tax-rate calc returns wrong total',
      priority: 'CRITICAL',
    });
  });

  it('returns the blocking array with every offending issue when multiple are open', async () => {
    const { engagementId, token } = await seedAtUat();
    await createIssue(engagementId, { title: 'Issue A', priority: 'CRITICAL' });
    await createIssue(engagementId, { title: 'Issue B', priority: 'CRITICAL' });

    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/engagements/${engagementId}/advance`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: { code: string; message: string; blocking: Array<{ title: string }> };
    };
    expect(body.error.code).toBe('GOLIVE_READINESS_BLOCKED');
    expect(body.error.message).toContain('2 unresolved critical issues');
    expect(body.error.blocking.map((b) => b.title).sort()).toEqual(['Issue A', 'Issue B']);
  });

  it('allows the transition when there are no CRITICAL issues at all', async () => {
    const { engagementId, token } = await seedAtUat();

    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/engagements/${engagementId}/advance`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { transition: { to: string } };
    expect(body.transition.to).toBe('GOLIVE');
  });

  it('allows the transition when the only CRITICAL issue is RESOLVED', async () => {
    const { engagementId, token } = await seedAtUat();
    const issue = await createIssue(engagementId, {
      title: 'Was critical, now fixed',
      priority: 'CRITICAL',
    });
    await updateIssue((issue as { id: string }).id, { status: 'RESOLVED' });

    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/engagements/${engagementId}/advance`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { transition: { to: string } };
    expect(body.transition.to).toBe('GOLIVE');
  });

  it('does not block on HIGH / MEDIUM / LOW priority issues', async () => {
    const { engagementId, token } = await seedAtUat();
    await createIssue(engagementId, { title: 'High but open', priority: 'HIGH' });
    await createIssue(engagementId, { title: 'Medium open', priority: 'MEDIUM' });
    await createIssue(engagementId, { title: 'Low open', priority: 'LOW' });

    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/engagements/${engagementId}/advance`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { transition: { to: string } };
    expect(body.transition.to).toBe('GOLIVE');
  });
});
