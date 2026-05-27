/**
 * Phase 78.2 — Revised Proposal + Commercial Comparison route tests.
 *
 * Mocks the actual PDF render to skip Puppeteer; the wiring is what
 * we're proving (route validates customer + firm, no Engagement
 * dependency, mirrors Phase 78.1.1).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';

vi.mock('../../src/services/exporters/templates/revised-proposal/index.js', () => ({
  generateRevisedProposal: vi.fn(async () => Buffer.from('%PDF-1.4 fake-revised', 'utf8')),
}));
vi.mock('../../src/services/exporters/templates/commercial-comparison/index.js', () => ({
  generateCommercialComparison: vi.fn(async () =>
    Buffer.from('%PDF-1.4 fake-comparison', 'utf8'),
  ),
}));

const { exportsRoutes } = await import('../../src/routes/exports.js');

const JWT_SECRET = 'neg-route-secret';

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

async function seedNegotiationCustomer(): Promise<string> {
  const id = createId();
  await insertCustomer({ id, firmId, name: 'Alex Wallet', currentStage: 'NEGOTIATION' });
  return id;
}

describe('POST /api/v1/exports/revised-proposal — Phase 78.2', () => {
  it('returns 200 + application/pdf', async () => {
    const customerId = await seedNegotiationCustomer();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/revised-proposal',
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
      currentStage: 'NEGOTIATION',
    });
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/revised-proposal',
      cookies: { token },
      payload: { customerId: foreign },
    });
    expect(r.statusCode).toBe(404);
  });
});

describe('POST /api/v1/exports/commercial-comparison — Phase 78.2', () => {
  it('returns 200 + application/pdf', async () => {
    const customerId = await seedNegotiationCustomer();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/commercial-comparison',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
  });
});
