/**
 * Phase 80.1 — POST /firm/branding/company-profile upload + DELETE clearing.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { createId } from '@paralleldrive/cuid2';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { setupTestDb } from '../_helpers/testDb.js';
import { firmBrandingRoutes } from '../../src/routes/firmBranding.js';
import { getDb } from '../../src/db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JWT_SECRET = 'company-profile-secret';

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
  await f.register(multipart, { limits: { fileSize: 30 * 1024 * 1024 } });
  await f.register(firmBrandingRoutes, { prefix: '/api/v1' });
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
  // Best-effort: remove any leftover stored files from prior runs.
  try {
    await fs.rm(
      path.join(__dirname, '..', '..', 'uploads', 'firm-assets', firmId),
      { recursive: true, force: true },
    );
  } catch {
    /* ignore */
  }
});

function buildMultipart(filename: string, mime: string, body: Buffer): {
  payload: Buffer;
  headers: Record<string, string>;
} {
  const boundary = '----vitestBoundary' + createId().slice(0, 12);
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${mime}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const payload = Buffer.concat([head, body, tail]);
  return {
    payload,
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(payload.byteLength),
    },
  };
}

describe('POST /api/v1/firm/branding/company-profile — Phase 80.1', () => {
  it('returns 201 + branding row updated when uploading a PDF', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4 fake company profile', 'utf8');
    const mp = buildMultipart('profile.pdf', 'application/pdf', pdfBytes);
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/firm/branding/company-profile',
      cookies: { token },
      payload: mp.payload,
      headers: mp.headers,
    });
    expect(r.statusCode).toBe(201);
    const body = r.json() as { data: { companyProfilePdfUrl: string | null } };
    expect(body.data.companyProfilePdfUrl).toBeTruthy();
    expect(body.data.companyProfilePdfUrl).toMatch(/company-profile\.pdf$/);
  });

  it('rejects a non-PDF upload with 400 UNSUPPORTED_MIME', async () => {
    const mp = buildMultipart('logo.png', 'image/png', Buffer.from('not-a-pdf'));
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/firm/branding/company-profile',
      cookies: { token },
      payload: mp.payload,
      headers: mp.headers,
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe('UNSUPPORTED_MIME');
  });

  it('DELETE clears the branding companyProfilePdfUrl', async () => {
    // Seed: upload first.
    const pdfBytes = Buffer.from('%PDF-1.4 fake', 'utf8');
    const mp = buildMultipart('profile.pdf', 'application/pdf', pdfBytes);
    await app.inject({
      method: 'POST',
      url: '/api/v1/firm/branding/company-profile',
      cookies: { token },
      payload: mp.payload,
      headers: mp.headers,
    });
    const r = await app.inject({
      method: 'DELETE',
      url: '/api/v1/firm/branding/company-profile',
      cookies: { token },
    });
    expect(r.statusCode).toBe(200);
    const body = r.json() as { data: { companyProfilePdfUrl: string | null } };
    expect(body.data.companyProfilePdfUrl).toBeNull();
  });
});
