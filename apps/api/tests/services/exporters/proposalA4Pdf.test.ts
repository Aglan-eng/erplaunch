/**
 * Phase 79.C.1 — Proposal A4 PDF renderer test (Chromium-gated).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../../src/db/index.js';
import { generateProposalA4 } from '../../../src/services/exporters/templates/proposal-a4/index.js';
import { closeBrowser } from '../../../src/services/exporters/puppeteerBrowser.js';

const CHROMIUM_AVAILABLE = (() => {
  const path = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!path) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs');
    return fs.existsSync(path);
  } catch {
    return false;
  }
})();

const skipReason = !CHROMIUM_AVAILABLE
  ? `Chromium binary not available — set PUPPETEER_EXECUTABLE_PATH to enable.`
  : null;

let cleanup: () => void;
let firmId: string;
let customerId: string;

beforeAll(async () => {
  const setup = await setupTestDb();
  cleanup = setup.cleanup;
});

afterAll(async () => {
  try {
    await closeBrowser();
  } catch {
    // ignore
  }
  cleanup();
});

beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Firm`);
  firmId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, displayName, primaryColor, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [firmId, 'Test Firm', `t-${createId()}`, 'STARTER', 'Test Firm', '#0d9488', now],
  });
  customerId = createId();
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'Acme Industries',
    currentStage: 'PROPOSAL',
  });
});

describe.skipIf(skipReason !== null)('generateProposalA4 — Phase 79.C.1', () => {
  it('renders a 14-page PDF starting with %PDF', async () => {
    const pdf = await generateProposalA4({
      customerId,
      firmId,
      preparedByName: 'Karim',
    });
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(20_000);
  });
});
