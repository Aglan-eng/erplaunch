/**
 * Phase 78.2 — pricing snapshot tests.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';
import { createPricingLine } from '../../src/db/customerPricing.js';
import {
  capturePricingSnapshot,
  loadOrCapturePricingSnapshot,
  loadPricingSnapshot,
} from '../../src/db/customerPricingSnapshot.js';

let cleanup: () => void;
let firmId: string;
let customerId: string;

beforeAll(async () => {
  const setup = await setupTestDb();
  cleanup = setup.cleanup;
});

afterAll(() => {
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
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Firm', `f-${firmId}`, 'STARTER', now],
  });
  customerId = createId();
  await insertCustomer({ id: customerId, firmId, name: 'Acme', currentStage: 'NEGOTIATION' });
});

describe('customerPricingSnapshot', () => {
  it('loadPricingSnapshot returns null when never captured', async () => {
    expect(await loadPricingSnapshot(customerId)).toBeNull();
  });

  it('capturePricingSnapshot writes lines + timestamp and is read back identically', async () => {
    await createPricingLine({
      customerId,
      label: 'License',
      qty: 5,
      unitPriceCents: 100_00,
      discountPct: 10,
    });
    const snap = await capturePricingSnapshot(customerId, firmId);
    expect(snap.lines).toHaveLength(1);
    expect(snap.takenAt).toMatch(/T/);

    const reloaded = await loadPricingSnapshot(customerId);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.lines).toHaveLength(1);
    const line = reloaded!.lines[0];
    expect(line.label).toBe('License');
    expect(line.qty).toBe(5);
    expect(line.unitPriceCents).toBe(100_00);
    expect(line.discountPct).toBe(10);
    expect(line.lineTotalCents).toBe(5 * 100_00 * 0.9);
  });

  it('loadOrCapture creates on first call, returns existing on second', async () => {
    await createPricingLine({ customerId, label: 'a', qty: 1, unitPriceCents: 50_00 });
    const first = await loadOrCapturePricingSnapshot(customerId, firmId);
    expect(first.wasCaptured).toBe(true);
    expect(first.snapshot.lines).toHaveLength(1);

    // Mutate pricing AFTER snapshot — second call should still return
    // the frozen snapshot, not the new lines.
    await createPricingLine({ customerId, label: 'b', qty: 2, unitPriceCents: 200_00 });
    const second = await loadOrCapturePricingSnapshot(customerId, firmId);
    expect(second.wasCaptured).toBe(false);
    expect(second.snapshot.lines).toHaveLength(1);
    expect(second.snapshot.takenAt).toBe(first.snapshot.takenAt);
  });
});
