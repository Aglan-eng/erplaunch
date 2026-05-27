/**
 * Phase 78.2 — Commercial Comparison PDF renderer test (Chromium-gated).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../../src/db/index.js';
import { createPricingLine } from '../../../src/db/customerPricing.js';
import {
  capturePricingSnapshot,
  loadPricingSnapshot,
} from '../../../src/db/customerPricingSnapshot.js';
import { generateCommercialComparison } from '../../../src/services/exporters/templates/commercial-comparison/index.js';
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

describe.skipIf(skipReason !== null)('generateCommercialComparison — Phase 78.2', () => {
  it('captures a snapshot on first generation and returns a PDF', async () => {
    await createPricingLine({
      customerId,
      label: 'License',
      qty: 5,
      unitPriceCents: 100_00,
    });
    expect(await loadPricingSnapshot(customerId)).toBeNull();
    const pdf = await generateCommercialComparison({
      customerId,
      firmId,
      preparedByName: 'Karim',
    });
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    const snap = await loadPricingSnapshot(customerId);
    expect(snap).not.toBeNull();
    expect(snap!.lines).toHaveLength(1);
  });

  it('preserves the existing snapshot timestamp on subsequent runs', async () => {
    await createPricingLine({
      customerId,
      label: 'License',
      qty: 5,
      unitPriceCents: 100_00,
    });
    const original = await capturePricingSnapshot(customerId, firmId);
    // Mutate pricing AFTER snapshot.
    await createPricingLine({
      customerId,
      label: 'Add-on',
      qty: 2,
      unitPriceCents: 50_00,
    });
    const pdf = await generateCommercialComparison({
      customerId,
      firmId,
      preparedByName: 'Karim',
    });
    expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
    const snap = await loadPricingSnapshot(customerId);
    expect(snap!.takenAt).toBe(original.takenAt);
    expect(snap!.lines).toHaveLength(1); // snapshot still frozen to one line
  });
});
