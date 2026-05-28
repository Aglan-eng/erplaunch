/**
 * Phase 80.1 — POST /exports/company-profile route tests.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { createId } from '@paralleldrive/cuid2';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { setupTestDb } from '../_helpers/testDb.js';
import { exportsRoutes } from '../../src/routes/exports.js';
import { getDb, insertCustomer } from '../../src/db/index.js';
import { updateFirmBranding } from '../../src/db/firmBranding.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JWT_SECRET = 'company-profile-export-secret';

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

function firmAssetsDir(fid: string): string {
  return path.join(__dirname, '..', '..', 'uploads', 'firm-assets', fid);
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
    args: [userId, firmId, `${userId}@x.io`, 'Karim', 'x', 'APP_ADMIN', now],
  });
  token = app.jwt.sign({
    userId,
    firmId,
    role: 'APP_ADMIN',
    name: 'Karim',
    email: `${userId}@x.io`,
  });
  try {
    await fs.rm(firmAssetsDir(firmId), { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

async function seedCustomer(): Promise<string> {
  const id = createId();
  await insertCustomer({ id, firmId, name: 'Acme Lead', currentStage: 'LEAD' });
  return id;
}

async function seedCompanyProfile(): Promise<Buffer> {
  const bytes = Buffer.from('%PDF-1.4 fake company profile content', 'utf8');
  const dir = firmAssetsDir(firmId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'company-profile.pdf'), bytes);
  await updateFirmBranding(firmId, {
    companyProfilePdfUrl: `https://example.test/uploads/firm-assets/${firmId}/company-profile.pdf`,
  });
  return bytes;
}

describe('POST /api/v1/exports/company-profile — Phase 80.1', () => {
  it('404s with COMPANY_PROFILE_NOT_SET when no PDF uploaded', async () => {
    const customerId = await seedCustomer();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/company-profile',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe('COMPANY_PROFILE_NOT_SET');
  });

  it('returns 200 application/pdf with the stored bytes when uploaded', async () => {
    const customerId = await seedCustomer();
    const bytes = await seedCompanyProfile();
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/company-profile',
      cookies: { token },
      payload: { customerId },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(Buffer.from(r.rawPayload).equals(bytes)).toBe(true);
  });

  it('404s for a cross-firm customer id', async () => {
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
      currentStage: 'LEAD',
    });
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/exports/company-profile',
      cookies: { token },
      payload: { customerId: foreign },
    });
    expect(r.statusCode).toBe(404);
  });
});
