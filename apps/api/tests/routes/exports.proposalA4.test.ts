/**
 * Phase 79.C.1 — Proposal A4 route test (PDF render mocked).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';

vi.mock('../../src/services/exporters/templates/proposal-a4/index.js', () => ({
  generateProposalA4: vi.fn(async () => Buffer.from('%PDF-1.4 fake-a4', 'utf8')),
}));

const { exportsRoutes } = await import('../../src/routes/exports.js');

const JWT_SECRET = 'a4-route-secret';

let cleanup: () => void;
let app: FastifyInstance;
let firmId: string;
let userId: string;
let token: string;

async function buildApp(): Promise<FastifyInstance> {
  const f = Fastify({ logger: false });
  await f.register(cookie);
  await f.register(jwt, {
    secret: JWT_SECRET,
    cookie: { cookieName: 'token', signed: false },
  });
  await f.register(exportsRoutes, { prefix: '/api/v1' });
  await f.ready();
  return f;
}

beforeAll(async () => {
  const setup = await setupTestDb();
  cleanup = setup.cleanup;
  app = await buildApp();
});

afterAll(async () => {
  await app.close();
  cleanup();
});

beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
  firmId = createId();
  userId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Firm', `f-${firmId}`, 'STARTER', now],
  });
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, firmId, `${userId}@x.io`, 'Karim', 'x', 'APP_ADMIN', now],
  });
  token = app.jwt.sign({
    userId,
    firmId,
    role: 'APP_ADMIN',
    name: 'Karim',
    email: `${userId}@x.io`,
  });
});

describe('POST /api/v1/exports/proposal-a4 — Phase 79.C.1', () => {
  it('returns 200 + application/pdf for a valid customer', async () => {
    const customerId = createId();
    await insertCustomer({
      id: customerId,
      firmId,
      name: 'Acme',
      currentStage: 'PROPOSAL',
    });
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/proposal-a4',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(r.rawPayload.slice(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('404s for a customer in another firm', async () => {
    const otherFirm = createId();
    const db = getDb();
    await db.execute({
      sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
      args: [otherFirm, 'Other', `o-${otherFirm}`, 'STARTER', new Date().toISOString()],
    });
    const foreign = createId();
    await insertCustomer({
      id: foreign,
      firmId: otherFirm,
      name: 'Foreign',
      currentStage: 'PROPOSAL',
    });
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/proposal-a4',
      cookies: { token },
      payload: { customerId: foreign },
    });
    expect(r.statusCode).toBe(404);
  });
});
