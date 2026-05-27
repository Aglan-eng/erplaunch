/**
 * Phase 78.1 — Renewal Quote + Renewal Proposal PDF renderer tests.
 *
 * Drives the real Chromium binary, so these only execute when
 * PUPPETEER_EXECUTABLE_PATH points at a real Chrome/Chromium binary
 * (the proposalPdf.test.ts skip-guard does the same).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../../src/db/index.js';
import { createPricingLine } from '../../../src/db/customerPricing.js';
import {
  generateRenewalProposal,
  generateRenewalQuote,
} from '../../../src/services/exporters/templates/renewal/index.js';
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
    sql: `INSERT INTO Firm (id, name, slug, plan, displayName, primaryColor, secondaryColor, themeAccentColor, themeFontFamily, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      firmId,
      'Test Firm',
      `test-${createId()}`,
      'STARTER',
      'Test Firm',
      '#0d9488',
      '#475569',
      '#1FAE5C',
      "'Inter', sans-serif",
      now,
    ],
  });

  customerId = createId();
  await insertCustomer({
    id: customerId,
    firmId,
    name: 'Smouha Retail Distribution',
    currentStage: 'RENEWAL_DUE',
    renewalCount: 1,
  });
});

async function seedTwoLines(): Promise<void> {
  await createPricingLine({
    customerId,
    label: 'NetSuite Mid-Market license',
    qty: 1,
    unitPriceCents: 48_000_00,
  });
  await createPricingLine({
    customerId,
    label: 'Named user seats',
    qty: 12,
    unitPriceCents: 1_200_00,
    discountPct: 10,
  });
}

describe.skipIf(skipReason !== null)('renewal PDF generators — Phase 78.1', () => {
  it('generateRenewalQuote returns a PDF buffer with two pricing lines', async () => {
    await seedTwoLines();
    const pdf = await generateRenewalQuote({
      customerId,
      firmId,
      preparedByName: 'Karim Aglan',
    });
    expect(pdf).toBeInstanceOf(Buffer);
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(5_000);
  });

  it('generateRenewalProposal returns a PDF buffer with two pricing lines', async () => {
    await seedTwoLines();
    const pdf = await generateRenewalProposal({
      customerId,
      firmId,
      preparedByName: 'Karim Aglan',
    });
    expect(pdf).toBeInstanceOf(Buffer);
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(5_000);
  });

  it('still renders a valid PDF when the customer has zero pricing lines', async () => {
    const pdf = await generateRenewalQuote({
      customerId,
      firmId,
      preparedByName: null,
    });
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(3_000);
  });
});
