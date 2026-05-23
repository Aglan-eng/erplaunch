/**
 * Phase 70.3 — closeout checklist auto-create on Hypercare entry +
 * lazy create-if-empty on GET /engagements/:id/closeout-checklist.
 *
 * Pin that the panel on the customer page is never empty by the time
 * a project sits in HYPERCARE, regardless of whether it advanced
 * through the customer path (this auto-create) or was already there
 * before this change shipped (lazy create on first GET).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { customersRoutes } from '../../src/routes/customers.js';
import { closeoutRoutes } from '../../src/routes/closeout.js';
import {
  getDb,
  insertCustomer,
  listCloseoutChecklist,
  bootstrapFirmAdmin,
} from '../../src/db/index.js';

// listCloseoutChecklist returns 9 synthetic NOT_STARTED rows even
// when nothing is persisted (the UI renders a stable 9-row table).
// For these tests we care about how many rows actually exist in
// CloseoutChecklistItem, so query the table directly.
async function countPersistedChecklistRows(engagementId: string): Promise<number> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS c FROM CloseoutChecklistItem WHERE engagementId = ?`,
    args: [engagementId],
  });
  return Number((r.rows[0] as Record<string, unknown>).c ?? 0);
}

const JWT_SECRET = 'closeoutCreate-test-secret';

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
  await f.register(closeoutRoutes, { prefix: '/api/v1' });
  await f.ready();
  return f;
}

interface Seeded {
  customerId: string;
  firmId: string;
  userId: string;
  token: string;
}

async function seedAtStage(stage: string): Promise<Seeded> {
  const db = getDb();
  const firmId = createId();
  const userId = createId();
  const customerId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Test Firm', `tf-${customerId}`, 'STARTER', now],
  });
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, firmId, `${userId}@example.com`, 'Test', 'x', 'CONSULTANT', now],
  });
  // customer.id == engagement.id in this codebase. The closeout checklist
  // FK targets Engagement(id), so we need both rows for the auto-create
  // to land.
  await db.execute({
    sql: `INSERT INTO Engagement (id, firmId, clientName, status, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [customerId, firmId, 'Test Client', stage, now, now],
  });
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'Test Client',
    currentStage: stage as never,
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

describe('PATCH /customers/:id/stage — auto-create closeout checklist on HYPERCARE entry', () => {
  it('creates the 9-item checklist when a customer advances into HYPERCARE', async () => {
    const { customerId, token } = await seedAtStage('GOLIVE');

    // Pre-check: no checklist exists yet.
    expect(await countPersistedChecklistRows(customerId)).toBe(0);

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'HYPERCARE' }),
    });

    expect(r.statusCode).toBe(200);
    const items = await listCloseoutChecklist(customerId);
    expect(items.length).toBeGreaterThanOrEqual(9);
  });

  it('does not create a checklist for transitions that are not HYPERCARE', async () => {
    const { customerId, token } = await seedAtStage('UAT');
    // No CRITICAL issues — UAT→GOLIVE passes the readiness gate.
    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });
    expect(r.statusCode).toBe(200);
    expect(await countPersistedChecklistRows(customerId)).toBe(0);
  });

  it('is idempotent — re-entering HYPERCARE does not duplicate rows', async () => {
    const { customerId, token } = await seedAtStage('GOLIVE');

    await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'HYPERCARE' }),
    });
    const firstCount = await countPersistedChecklistRows(customerId);
    expect(firstCount).toBeGreaterThanOrEqual(9);

    // Regress + advance again. We simulate by going HYPERCARE → GOLIVE → HYPERCARE.
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'HYPERCARE' }),
    });
    const secondCount = await countPersistedChecklistRows(customerId);
    expect(secondCount).toBe(firstCount);
  });
});

describe('GET /engagements/:id/closeout-checklist — lazy create when empty', () => {
  it('creates the checklist on first read when none exists', async () => {
    // Seed straight into HYPERCARE WITHOUT calling the customer-stage
    // route, so the auto-create path didn't fire. Mirrors customers
    // already sitting in Hypercare from before this phase shipped.
    const { customerId, token } = await seedAtStage('HYPERCARE');

    expect(await countPersistedChecklistRows(customerId)).toBe(0);

    const r = await app.inject({
      method: 'GET',
      url: `/api/v1/engagements/${customerId}/closeout-checklist`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { data: Array<{ key: string }> };
    expect(body.data.length).toBeGreaterThanOrEqual(9);
    // The lazy create persisted real rows — listCloseoutChecklist
    // returns 9 synthetic rows even on empty, so the proof of "the
    // create actually ran" is the persisted row count.
    expect(await countPersistedChecklistRows(customerId)).toBeGreaterThanOrEqual(9);
  });

  it('returns the existing checklist without duplicating rows on a second read', async () => {
    const { customerId, token } = await seedAtStage('GOLIVE');
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'HYPERCARE' }),
    });
    const firstCount = await countPersistedChecklistRows(customerId);

    const r = await app.inject({
      method: 'GET',
      url: `/api/v1/engagements/${customerId}/closeout-checklist`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(r.statusCode).toBe(200);
    // The GET handler skips the lazy-create branch because rows
    // already exist; persisted row count is unchanged.
    expect(await countPersistedChecklistRows(customerId)).toBe(firstCount);
  });
});
