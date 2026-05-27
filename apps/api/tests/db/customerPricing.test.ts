/**
 * Phase 77.4 — CustomerPricingLine CRUD + math tests.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';
import {
  createPricingLine,
  deletePricingLine,
  listPricingLines,
  pricingTotalCents,
  updatePricingLine,
} from '../../src/db/customerPricing.js';

let cleanup: () => void;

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
});

async function seedCustomer(): Promise<string> {
  const db = getDb();
  const firmId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Firm', `f-${firmId}`, 'STARTER', now],
  });
  const id = createId();
  await insertCustomer({
    id,
    firmId,
    name: 'Acme',
    currentStage: 'LEAD',
  });
  return id;
}

describe('customerPricing math', () => {
  it('lineTotalCents = 0 when qty = 0', async () => {
    const cid = await seedCustomer();
    const line = await createPricingLine({
      customerId: cid,
      label: 'Zero qty',
      qty: 0,
      unitPriceCents: 100_00,
    });
    expect(line.lineTotalCents).toBe(0);
  });

  it('50% discount halves the line', async () => {
    const cid = await seedCustomer();
    const line = await createPricingLine({
      customerId: cid,
      label: 'Half off',
      qty: 10,
      unitPriceCents: 100_00,
      discountPct: 50,
    });
    expect(line.lineTotalCents).toBe(10 * 100_00 * 0.5);
  });

  it('pricingTotalCents sums all lines', async () => {
    const cid = await seedCustomer();
    await createPricingLine({ customerId: cid, label: 'a', qty: 2, unitPriceCents: 10_00 });
    await createPricingLine({ customerId: cid, label: 'b', qty: 3, unitPriceCents: 20_00 });
    const lines = await listPricingLines(cid);
    expect(pricingTotalCents(lines)).toBe(2 * 10_00 + 3 * 20_00);
  });

  it('listPricingLines returns rows in sortOrder', async () => {
    const cid = await seedCustomer();
    const a = await createPricingLine({ customerId: cid, label: 'A' });
    const b = await createPricingLine({ customerId: cid, label: 'B' });
    const c = await createPricingLine({ customerId: cid, label: 'C' });
    // Reorder: C → A → B
    await updatePricingLine(c.id, { sortOrder: 0 });
    await updatePricingLine(a.id, { sortOrder: 1 });
    await updatePricingLine(b.id, { sortOrder: 2 });
    const lines = await listPricingLines(cid);
    expect(lines.map((l) => l.label)).toEqual(['C', 'A', 'B']);
  });

  it('updatePricingLine recomputes lineTotalCents on read', async () => {
    const cid = await seedCustomer();
    const line = await createPricingLine({
      customerId: cid,
      label: 'x',
      qty: 1,
      unitPriceCents: 100_00,
    });
    expect(line.lineTotalCents).toBe(100_00);
    const updated = await updatePricingLine(line.id, { qty: 5, discountPct: 20 });
    expect(updated.lineTotalCents).toBe(5 * 100_00 * 0.8);
  });

  it('deletePricingLine removes the row', async () => {
    const cid = await seedCustomer();
    const line = await createPricingLine({ customerId: cid, label: 'gone' });
    await deletePricingLine(line.id);
    const lines = await listPricingLines(cid);
    expect(lines).toEqual([]);
  });
});
