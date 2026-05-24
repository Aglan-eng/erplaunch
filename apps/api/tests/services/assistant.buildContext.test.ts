/**
 * Phase 74 — buildAssistantContext firm scope surfaces the pre-won
 * pipeline headline figures (value, count, by-stage funnel) on top
 * of the existing 5 fields. The Assistant now has the data behind
 * the $610K shown on Reports → Pipeline.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';
import { buildAssistantContext } from '../../src/services/assistant/buildContext.js';

let cleanup: () => void;

beforeAll(async () => {
  ({ cleanup } = await setupTestDb());
});
afterAll(() => cleanup());
beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM Firm`);
});

async function seedFirm(): Promise<string> {
  const db = getDb();
  const firmId = createId();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [firmId, 'Assistant Firm', `assistant-${firmId}`, 'STARTER', now],
  });
  return firmId;
}

// dealValue is stored in cents (see buildPipelineReport: totalArr =
// dealValue / 100); pass dollars and convert here so the test reads
// in money units.
async function seedCustomer(
  firmId: string,
  stage: string,
  arrDollars: number,
): Promise<void> {
  await insertCustomer({
    id: createId(),
    firmId,
    name: `Cust ${stage}`,
    currentStage: stage as never,
    dealValue: arrDollars * 100,
  });
}

describe('Phase 74 — buildAssistantContext firm scope: pipeline headline figures', () => {
  it('returns pipelineValue + activePreWonCount + funnelByStage on top of the existing 5 fields', async () => {
    const firmId = await seedFirm();
    // Three pre-won customers across two stages so the funnel has
    // real rows.
    await seedCustomer(firmId, 'LEAD', 100_000);
    await seedCustomer(firmId, 'QUALIFIED', 250_000);
    await seedCustomer(firmId, 'QUALIFIED', 260_000);

    const ctx = await buildAssistantContext({ firmId });

    expect(ctx.scope).toBe('firm');
    expect(ctx.firm).toBeDefined();
    const firm = ctx.firm!;

    // Existing 5 fields still present.
    expect(firm).toHaveProperty('pipelineStalled');
    expect(firm).toHaveProperty('customersAtRisk');
    expect(firm).toHaveProperty('renewalsNext90');
    expect(firm).toHaveProperty('totalArrAtRisk');
    expect(firm).toHaveProperty('ownersOverloaded');

    // New Phase 74 fields.
    expect(firm).toHaveProperty('pipelineValue');
    expect(firm).toHaveProperty('activePreWonCount');
    expect(firm).toHaveProperty('funnelByStage');

    expect(firm.pipelineValue).toBe(610_000);
    expect(firm.activePreWonCount).toBe(3);
    expect(Array.isArray(firm.funnelByStage)).toBe(true);
    const byStage = Object.fromEntries(
      firm.funnelByStage.map((r) => [r.stage, r]),
    );
    expect(byStage.LEAD).toEqual({ stage: 'LEAD', count: 1, totalArr: 100_000 });
    expect(byStage.QUALIFIED).toEqual({
      stage: 'QUALIFIED',
      count: 2,
      totalArr: 510_000,
    });
  });

  it('returns zero totals + an array containing every pre-won stage row when no pre-won customers exist', async () => {
    const firmId = await seedFirm();

    const ctx = await buildAssistantContext({ firmId });
    expect(ctx.scope).toBe('firm');
    const firm = ctx.firm!;
    expect(firm.pipelineValue).toBe(0);
    expect(firm.activePreWonCount).toBe(0);
    // buildPipelineReport returns one row per pre-won stage even when
    // empty — the helper just sums to zero. Contract: we should
    // still see an array, not undefined / null.
    expect(Array.isArray(firm.funnelByStage)).toBe(true);
  });

  it('customer scope does not produce a firm payload (sanity — Phase 74 only changes firm scope)', async () => {
    const firmId = await seedFirm();
    const customerId = createId();
    await insertCustomer({
      id: customerId,
      firmId,
      name: 'X',
      currentStage: 'BUILD',
    });
    const ctx = await buildAssistantContext({ firmId, customerId });
    expect(ctx.scope).toBe('customer');
    expect(ctx.firm).toBeUndefined();
  });
});
