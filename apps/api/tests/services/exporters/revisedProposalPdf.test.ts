/**
 * Phase 78.2 — Revised Proposal PDF renderer test (Chromium-gated).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../../src/db/index.js';
import { createPricingLine } from '../../../src/db/customerPricing.js';
import { generateRevisedProposal } from '../../../src/services/exporters/templates/revised-proposal/index.js';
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
  await db.execute(`DELETE FROM CustomerPricingLine`);
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Firm`);
  firmId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, displayName, primaryColor, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [firmId, 'Test Firm', `t-${createId()}`, 'STARTER', 'Test Firm', '#0d9488', now],
  });
  customerId = createId();
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'Alex Wallet',
    currentStage: 'NEGOTIATION',
  });
});

describe.skipIf(skipReason !== null)('generateRevisedProposal — Phase 78.2', () => {
  it('renders a PDF with two pricing lines', async () => {
    await createPricingLine({
      customerId,
      label: 'Implementation services',
      qty: 1,
      unitPriceCents: 150_000_00,
    });
    await createPricingLine({
      customerId,
      label: 'Named user seats',
      qty: 10,
      unitPriceCents: 1_200_00,
      discountPct: 5,
    });
    const pdf = await generateRevisedProposal({
      customerId,
      firmId,
      preparedByName: 'Karim',
    });
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(3_000);
  });
});
