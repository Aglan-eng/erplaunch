/**
 * Phase 70.2 — Go-live readiness gate on PATCH /customers/:id/stage.
 *
 * The customer detail page's Advance button calls
 * customersApi.transitionStage → PATCH /customers/:id/stage. The
 * Phase 70.1 gate on POST /engagements/:id/advance never fired here
 * because the UI doesn't use that endpoint. This file pins that the
 * gate now lives on the real path.
 *
 * customer.id IS engagementId in this codebase — IssueItem rows are
 * keyed by engagementId, so seeding IssueItem.engagementId = customer
 * id is what listIssues(customerId) reads.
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
  createIssue,
  updateIssue,
} from '../../src/db/index.js';

const JWT_SECRET = 'customers-goliveGate-test-secret';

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

interface SeededUat {
  customerId: string;
  firmId: string;
  token: string;
}

async function seedUatCustomer(): Promise<SeededUat> {
  const db = getDb();
  const firmId = createId();
  const userId = createId();
  const customerId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'GoLive Firm', `golive-${customerId}`, 'STARTER', now],
  });
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, firmId, `${userId}@example.com`, 'Test', 'x', 'CONSULTANT', now],
  });
  // customer.id IS the engagement id in this codebase. Create an
  // Engagement row with the same id so IssueItem's engagementId FK
  // resolves and listIssues(customerId) hits real rows.
  await db.execute({
    sql: `INSERT INTO Engagement (id, firmId, clientName, status, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [customerId, firmId, 'GoLive Client', 'UAT', now, now],
  });
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'GoLive Client',
    currentStage: 'UAT',
  });
  const token = app.jwt.sign({
    userId,
    firmId,
    role: 'CONSULTANT',
    name: 'Test',
    email: `${userId}@example.com`,
  });
  return { customerId, firmId, token };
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
  await db.execute(`DELETE FROM ActivityLog`);
  await db.execute(`DELETE FROM IssueItem`);
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
});

describe('PATCH /customers/:id/stage — UAT → GOLIVE readiness gate', () => {
  it('returns 409 GOLIVE_READINESS_BLOCKED when an unresolved CRITICAL issue exists', async () => {
    const { customerId, token } = await seedUatCustomer();
    await createIssue(customerId, {
      title: 'Tax-rate calc returns wrong total',
      priority: 'CRITICAL',
    });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: {
        code: string;
        message: string;
        blocking: Array<{ title: string; priority: string }>;
      };
    };
    expect(body.error.code).toBe('GOLIVE_READINESS_BLOCKED');
    expect(body.error.message).toContain('Go-live');
    expect(body.error.message).toContain('1 unresolved critical issue');
    expect(body.error.blocking).toEqual([
      { title: 'Tax-rate calc returns wrong total', priority: 'CRITICAL' },
    ]);
  });

  it('aggregates multiple CRITICAL blockers into the blocking array', async () => {
    const { customerId, token } = await seedUatCustomer();
    await createIssue(customerId, { title: 'Issue A', priority: 'CRITICAL' });
    await createIssue(customerId, { title: 'Issue B', priority: 'CRITICAL' });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });

    expect(r.statusCode).toBe(409);
    const body = r.json() as {
      error: { code: string; message: string; blocking: Array<{ title: string }> };
    };
    expect(body.error.code).toBe('GOLIVE_READINESS_BLOCKED');
    expect(body.error.message).toContain('2 unresolved critical issues');
    expect(body.error.blocking.map((b) => b.title).sort()).toEqual(['Issue A', 'Issue B']);
  });

  it('allows the transition when no CRITICAL issues exist at all', async () => {
    const { customerId, token } = await seedUatCustomer();

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { customer: { currentStage: string } };
    expect(body.customer.currentStage).toBe('GOLIVE');
  });

  it('allows the transition when the only CRITICAL issue is RESOLVED', async () => {
    const { customerId, token } = await seedUatCustomer();
    const issue = await createIssue(customerId, {
      title: 'Was critical, now fixed',
      priority: 'CRITICAL',
    });
    await updateIssue((issue as { id: string }).id, { status: 'RESOLVED' });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { customer: { currentStage: string } };
    expect(body.customer.currentStage).toBe('GOLIVE');
  });

  it('does not block on HIGH or MEDIUM priority issues', async () => {
    const { customerId, token } = await seedUatCustomer();
    await createIssue(customerId, { title: 'High but open', priority: 'HIGH' });
    await createIssue(customerId, { title: 'Medium open', priority: 'MEDIUM' });

    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customers/${customerId}/stage`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ toStage: 'GOLIVE' }),
    });

    expect(r.statusCode).toBe(200);
    const body = r.json() as { customer: { currentStage: string } };
    expect(body.customer.currentStage).toBe('GOLIVE');
  });
});

// ── Pure helper coverage ──────────────────────────────────────────

describe('goLiveReadiness.findGoLiveBlockers — pure helper', () => {
  it('returns only CRITICAL+!RESOLVED issues mapped to {title, priority}', async () => {
    const { findGoLiveBlockers } = await import('../../src/services/goLiveReadiness.js');
    const blockers = findGoLiveBlockers([
      { title: 'A', priority: 'CRITICAL', status: 'OPEN' },
      { title: 'B', priority: 'CRITICAL', status: 'RESOLVED' },
      { title: 'C', priority: 'HIGH', status: 'OPEN' },
      { title: 'D', priority: 'CRITICAL', status: 'IN_PROGRESS' },
      { title: 'E', priority: 'LOW', status: 'OPEN' },
    ]);
    expect(blockers).toEqual([
      { title: 'A', priority: 'CRITICAL' },
      { title: 'D', priority: 'CRITICAL' },
    ]);
  });

  it('returns an empty array on empty input', async () => {
    const { findGoLiveBlockers } = await import('../../src/services/goLiveReadiness.js');
    expect(findGoLiveBlockers([])).toEqual([]);
  });
});
