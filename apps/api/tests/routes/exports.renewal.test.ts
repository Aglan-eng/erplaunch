/**
 * Phase 78.1.1 — Renewal routes work without an Engagement row.
 *
 * The Phase 78.1 wiring called loadEngagementContext (which SELECTs a
 * `license` column off Engagement) before invoking the generator. The
 * production DB doesn't have that column on every firm's schema and
 * the route 500'd. The renewal generator only needs the Customer row
 * + firm identity + Phase 77.4 pricing lines, all of which are
 * queried directly. This test pins that the route resolves the
 * customer + 200s WITHOUT any Engagement row in the DB.
 *
 * We mock the actual PDF render to avoid the Puppeteer dependency in
 * unit tests — the wiring is what we're proving, not the renderer
 * (the renderer has its own Chromium-gated tests in
 * tests/services/exporters/renewalPdf.test.ts).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';

vi.mock('../../src/services/exporters/templates/renewal/index.js', () => ({
  generateRenewalQuote: vi.fn(async () => Buffer.from('%PDF-1.4 fake-quote', 'utf8')),
  generateRenewalProposal: vi.fn(async () => Buffer.from('%PDF-1.4 fake-proposal', 'utf8')),
}));

const { exportsRoutes } = await import('../../src/routes/exports.js');

const JWT_SECRET = 'renewal-route-secret';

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
    args: [firmId, 'Test Firm', `tf-${firmId}`, 'STARTER', now],
  });
  await db.execute({
    sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, firmId, `${userId}@example.com`, 'Karim', 'x', 'APP_ADMIN', now],
  });
  token = app.jwt.sign({
    userId,
    firmId,
    role: 'APP_ADMIN',
    name: 'Karim',
    email: `${userId}@example.com`,
  });
});

async function seedRenewalCustomer(): Promise<string> {
  const id = createId();
  await insertCustomer({
    id,
    firmId,
    name: 'Smouha Retail Distribution',
    currentStage: 'RENEWAL_DUE',
    renewalCount: 1,
  });
  // Note: no Engagement row, no BusinessProfile — proves the route
  // doesn't reach for engagement context anymore.
  return id;
}

describe('POST /api/v1/exports/renewal-quote — Phase 78.1.1', () => {
  it('returns 200 + application/pdf WITHOUT an Engagement row', async () => {
    const customerId = await seedRenewalCustomer();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/renewal-quote',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(r.rawPayload.slice(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('returns 404 when the customer id is unknown', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/renewal-quote',
      cookies: { token },
      payload: { customerId: 'c-does-not-exist' },
    });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe('NOT_FOUND');
  });

  it('returns 404 when the customer belongs to a different firm', async () => {
    const otherFirmId = createId();
    const db = getDb();
    await db.execute({
      sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
      args: [otherFirmId, 'Other', `o-${otherFirmId}`, 'STARTER', new Date().toISOString()],
    });
    const foreignId = createId();
    await insertCustomer({
      id: foreignId,
      firmId: otherFirmId,
      name: 'Foreign Co',
      currentStage: 'RENEWAL_DUE',
    });
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/renewal-quote',
      cookies: { token },
      payload: { customerId: foreignId },
    });
    expect(r.statusCode).toBe(404);
  });
});

describe('POST /api/v1/exports/renewal-proposal — Phase 78.1.1', () => {
  it('returns 200 + application/pdf WITHOUT an Engagement row', async () => {
    const customerId = await seedRenewalCustomer();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/renewal-proposal',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
  });
});
