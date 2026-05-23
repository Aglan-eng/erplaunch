/**
 * Phase 70.4 — handover gate on PATCH /customers/:id/stage.
 *
 * The customer HYPERCARE → LIVE_SLA transition is the equivalent of
 * the engagement CLOSEOUT → SLA_ACTIVE. Both must refuse to advance
 * until CLIENT_SIGNOFF and SLA_TEAM_ACCEPT are both DONE or NA.
 *
 * Shared helper buildCloseoutBlockedResponse keeps the 409 envelope
 * identical between the two sites.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { customersRoutes } from '../../src/routes/customers.js';
import {
  getDb,
  insertCustomer,
  createCloseoutChecklist,
  updateCloseoutChecklistItem,
  bootstrapFirmAdmin,
} from '../../src/db/index.js';

const JWT_SECRET = 'handoverGate-test-secret';

let cleanup: () => void;
let app: FastifyInstance;

async function buildApp(): Promise<FastifyInstance> {
  const f = Fastify({ logger: false });
  await f.register(cookie);
  await f.register(jwt, {
    secret: JWT_SECRET,
    cookie: { cookieName: 'token', signed: false },
  });
  await f.register(customersRoutes, { prefix: '/api/v1' });
  await f.ready();
  return f;
}

interface Seeded {
  customerId: string;
  firmId: string;
  userId: string;
  token: string;
}

async function seedHypercareCustomer(): Promise<Seeded> {
  const db = getDb();
  const firmId = createId();
  const userId = createId();
  const customerId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Handover Firm', `handover-${customerId}`, 'STARTER', now],
  });
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, firmId, `${userId}@example.com`, 'Test', 'x', 'CONSULTANT', now],
  });
  // customer.id IS engagement.id in this codebase.
  await db.execute({
    sql: `INSERT INTO Engagement (id, firmId, clientName, status, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [customerId, firmId, 'Handover Client', 'CLOSEOUT', now, now],
  });
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'Handover Client',
    currentStage: 'HYPERCARE',
  });
  await bootstrapFirmAdmin({ firmId, userId });
  const token = app.jwt.sign({
    userId,
    firmId,
    role: 'CONSULTANT',
    name: 'Test',
    email: `${userId}@example.com`,
  });
  return { customerId, firmId, userId, token };
}

beforeAll(async () => {
  ({ cleanup } = await setupTestDb());
  app = await buildApp();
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
  await db.execute(`DELETE FROM CloseoutChecklistItem`);
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
});

describe('PATCH /customers/:id/stage — HYPERCARE → LIVE_SLA handover gate', () => {
  it('returns 409 DUAL_SIGNOFF_REQUIRED when neither sign-off is done', async () => {
    const { customerId, token } = await seedHypercareCustomer();
    // Auto-create the checklist (mirrors what Phase 70.3 does when
    // the customer enters HYPERCARE). Both blockers stay NOT_STARTED.
    await createCloseoutChecklist(customerId);

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'LIVE_SLA' }),
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: { code: string; message: string; blocking: string[] };
    };
    expect(body.error.code).toBe('DUAL_SIGNOFF_REQUIRED');
    expect(body.error.blocking).toContain('CLIENT_SIGNOFF');
    expect(body.error.blocking).toContain('SLA_TEAM_ACCEPT');
    // Message uses human labels, not raw keys.
    expect(body.error.message).toContain('Client closeout sign-off');
    expect(body.error.message).toContain('SLA team accepts handover');
  });

  it('returns 409 listing only the still-pending blocker when one is done', async () => {
    const { customerId, userId, token } = await seedHypercareCustomer();
    await createCloseoutChecklist(customerId);
    await updateCloseoutChecklistItem({
      engagementId: customerId,
      key: 'CLIENT_SIGNOFF',
      status: 'DONE',
      byUserId: userId,
    });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'LIVE_SLA' }),
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: { code: string; blocking: string[] };
    };
    expect(body.error.code).toBe('DUAL_SIGNOFF_REQUIRED');
    expect(body.error.blocking).toEqual(['SLA_TEAM_ACCEPT']);
  });

  it('allows the transition when both blockers are DONE', async () => {
    const { customerId, userId, token } = await seedHypercareCustomer();
    await createCloseoutChecklist(customerId);
    await updateCloseoutChecklistItem({
      engagementId: customerId,
      key: 'CLIENT_SIGNOFF',
      status: 'DONE',
      byUserId: userId,
    });
    await updateCloseoutChecklistItem({
      engagementId: customerId,
      key: 'SLA_TEAM_ACCEPT',
      status: 'DONE',
      byUserId: userId,
    });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'LIVE_SLA' }),
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { customer: { currentStage: string } };
    expect(body.customer.currentStage).toBe('LIVE_SLA');
  });

  it('allows the transition when both blockers are NA', async () => {
    const { customerId, userId, token } = await seedHypercareCustomer();
    await createCloseoutChecklist(customerId);
    await updateCloseoutChecklistItem({
      engagementId: customerId,
      key: 'CLIENT_SIGNOFF',
      status: 'NA',
      byUserId: userId,
    });
    await updateCloseoutChecklistItem({
      engagementId: customerId,
      key: 'SLA_TEAM_ACCEPT',
      status: 'NA',
      byUserId: userId,
    });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'LIVE_SLA' }),
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { customer: { currentStage: string } };
    expect(body.customer.currentStage).toBe('LIVE_SLA');
  });

  it('auto-creates the checklist on first call so a fresh Hypercare customer gets gated, not silently advanced', async () => {
    // No createCloseoutChecklist pre-seed — this exercises the
    // route's idempotent inline create. Without it, the gate would
    // see an empty (synthetic) list and decide either way; the
    // inline create makes the gate authoritative.
    const { customerId, token } = await seedHypercareCustomer();

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'LIVE_SLA' }),
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as { error: { code: string; blocking: string[] } };
    expect(body.error.code).toBe('DUAL_SIGNOFF_REQUIRED');
    expect(body.error.blocking.sort()).toEqual(['CLIENT_SIGNOFF', 'SLA_TEAM_ACCEPT']);
  });
});

// ── Pure helper coverage ──────────────────────────────────────────

describe('buildCloseoutBlockedResponse — pure helper', () => {
  it('returns both keys when both are NOT_STARTED', async () => {
    const { buildCloseoutBlockedResponse } = await import(
      '../../src/services/closeoutChecklist.js'
    );
    const resp = buildCloseoutBlockedResponse([
      { key: 'CLIENT_SIGNOFF', status: 'NOT_STARTED' },
      { key: 'SLA_TEAM_ACCEPT', status: 'NOT_STARTED' },
    ]);
    expect(resp.error.code).toBe('DUAL_SIGNOFF_REQUIRED');
    expect(resp.error.blocking).toEqual(['CLIENT_SIGNOFF', 'SLA_TEAM_ACCEPT']);
  });

  it('returns only the still-pending key when the other is DONE', async () => {
    const { buildCloseoutBlockedResponse } = await import(
      '../../src/services/closeoutChecklist.js'
    );
    const resp = buildCloseoutBlockedResponse([
      { key: 'CLIENT_SIGNOFF', status: 'DONE' },
      { key: 'SLA_TEAM_ACCEPT', status: 'IN_PROGRESS' },
    ]);
    expect(resp.error.blocking).toEqual(['SLA_TEAM_ACCEPT']);
  });

  it('treats NA as satisfied', async () => {
    const { buildCloseoutBlockedResponse } = await import(
      '../../src/services/closeoutChecklist.js'
    );
    const resp = buildCloseoutBlockedResponse([
      { key: 'CLIENT_SIGNOFF', status: 'NA' },
      { key: 'SLA_TEAM_ACCEPT', status: 'NOT_STARTED' },
    ]);
    expect(resp.error.blocking).toEqual(['SLA_TEAM_ACCEPT']);
  });
});
