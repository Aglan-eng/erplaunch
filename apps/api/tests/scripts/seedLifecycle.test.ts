/**
 * Phase 76.1 — seed-lifecycle tests against the realistic Xelerate
 * demo cohort. The old [DEMO]-prefixed assertions were replaced
 * with assertions that pin the new cohort by metadata.seedBatch and
 * exercise the per-stage realism (questionnaires, blockers,
 * tickets) the demo relies on.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb } from '../../src/db/index.js';
import {
  seedLifecycleForFirm,
  SEED_BATCH_MARKER,
} from '../../scripts/seed-lifecycle.js';

let cleanup: () => void;
let firmId: string;

async function seedFirmWithUsers(userCount = 2): Promise<string> {
  const db = getDb();
  const fid = createId();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [fid, 'Test', `t-${fid}`, 'STARTER', new Date().toISOString()],
  });
  for (let i = 0; i < userCount; i++) {
    const uid = createId();
    await db.execute({
      sql: `INSERT INTO User (id, firmId, email, name, passwordHash, role, createdAt)
            VALUES (?, ?, ?, ?, 'x', 'CONSULTANT', ?)`,
      args: [uid, fid, `${uid}@x.io`, `User ${i + 1}`, new Date().toISOString()],
    });
  }
  return fid;
}

async function countSeededCustomers(firmIdArg: string): Promise<number> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS c FROM Customer
          WHERE firmId = ?
            AND json_extract(metadata, '$.seedBatch') = ?`,
    args: [firmIdArg, SEED_BATCH_MARKER],
  });
  return Number((r.rows[0] as unknown as { c: number }).c);
}

beforeAll(async () => {
  const setup = await setupTestDb();
  cleanup = setup.cleanup;
});

afterAll(() => cleanup());

beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM TicketMessage`);
  await db.execute(`DELETE FROM TicketStatusChange`);
  await db.execute(`DELETE FROM Ticket`);
  await db.execute(`DELETE FROM ActivityLog`);
  await db.execute(`DELETE FROM IssueItem`);
  await db.execute(`DELETE FROM DecisionItem`);
  await db.execute(`DELETE FROM BusinessProfile`);
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
  firmId = await seedFirmWithUsers(3);
});

describe('seedLifecycleForFirm — Xelerate demo cohort', () => {
  it('creates a non-trivial cohort (≥ 16 customers) including LOST + CHURNED', async () => {
    const result = await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    expect(result.created).toBeGreaterThanOrEqual(16);
    expect(result.upserted).toBe(0);
    expect(result.customerIds.length).toBe(result.created);
    expect(await countSeededCustomers(firmId)).toBe(result.created);
  });

  it('omits dead-ends when includeDeadEnds=false (cohort minus LOST + CHURNED)', async () => {
    const all = await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    // Tear down so the second call counts as a fresh create.
    const db = getDb();
    await db.execute(`DELETE FROM TicketMessage`);
    await db.execute(`DELETE FROM TicketStatusChange`);
    await db.execute(`DELETE FROM Ticket`);
    await db.execute(`DELETE FROM ActivityLog`);
    await db.execute(`DELETE FROM IssueItem`);
    await db.execute(`DELETE FROM DecisionItem`);
    await db.execute(`DELETE FROM BusinessProfile`);
    await db.execute(`DELETE FROM Customer`);
    await db.execute(`DELETE FROM Engagement`);
    const live = await seedLifecycleForFirm(firmId, { includeDeadEnds: false });
    expect(live.created).toBe(all.created - 2);
    expect(live.skippedDeadEnds).toBe(2);
  });

  it('is idempotent — re-running upserts instead of duplicating', async () => {
    const first = await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const second = await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    expect(second.created).toBe(0);
    expect(second.upserted).toBe(first.created);
    expect(await countSeededCustomers(firmId)).toBe(first.created);
  });

  it('stamps every seeded customer with metadata.seedBatch', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM Customer
            WHERE firmId = ?
              AND (metadata IS NULL OR json_extract(metadata, '$.seedBatch') IS NULL)`,
      args: [firmId],
    });
    expect(Number((r.rows[0] as unknown as { c: number }).c)).toBe(0);
  });

  it('covers every lifecycle stage with at least one customer', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const stages = [
      'LEAD',
      'QUALIFIED',
      'PROPOSAL',
      'NEGOTIATION',
      'DISCOVERY',
      'SCOPING',
      'BUILD',
      'UAT',
      'GOLIVE',
      'HYPERCARE',
      'LIVE_SLA',
      'RENEWAL_DUE',
      'LOST',
      'CHURNED',
    ];
    for (const stage of stages) {
      const r = await db.execute({
        sql: `SELECT COUNT(*) AS c FROM Customer
              WHERE firmId = ? AND currentStage = ?
                AND json_extract(metadata, '$.seedBatch') = ?`,
        args: [firmId, stage, SEED_BATCH_MARKER],
      });
      expect(
        Number((r.rows[0] as unknown as { c: number }).c),
        `stage ${stage} should have ≥ 1 customer`,
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it('drops the [DEMO] name prefix — no seeded customer name starts with it', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM Customer
            WHERE firmId = ? AND name LIKE '[DEMO]%'`,
      args: [firmId],
    });
    expect(Number((r.rows[0] as unknown as { c: number }).c)).toBe(0);
  });

  it('writes ActivityLog rows for stage transitions', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM ActivityLog
            WHERE firmId = ? AND action = 'STAGE_TRANSITION'`,
      args: [firmId],
    });
    expect(
      Number((r.rows[0] as unknown as { c: number }).c),
    ).toBeGreaterThanOrEqual(16);
  });

  it('seeds BusinessProfile / IssueItem / DecisionItem fixtures', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const issues = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM IssueItem WHERE status = 'OPEN'`,
    });
    expect(
      Number((issues.rows[0] as unknown as { c: number }).c),
    ).toBeGreaterThan(0);
    const decisions = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM DecisionItem WHERE decidedAt IS NULL`,
    });
    expect(
      Number((decisions.rows[0] as unknown as { c: number }).c),
    ).toBeGreaterThan(0);
    const profiles = await db.execute({ sql: `SELECT COUNT(*) AS c FROM BusinessProfile` });
    expect(
      Number((profiles.rows[0] as unknown as { c: number }).c),
    ).toBeGreaterThan(0);
  });

  it('plants exactly one CRITICAL UAT blocker so the go-live gate can be demoed', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    // Find every customer in UAT and count their unresolved CRITICAL
    // blockers. We expect exactly one such customer with ≥ 1 critical
    // open issue and at least one UAT customer with zero criticals.
    const uat = await db.execute({
      sql: `SELECT id FROM Customer
            WHERE firmId = ? AND currentStage = 'UAT'
              AND json_extract(metadata, '$.seedBatch') = ?`,
      args: [firmId, SEED_BATCH_MARKER],
    });
    const ids = uat.rows.map((row) => String((row as unknown as { id: unknown }).id));
    expect(ids.length).toBeGreaterThanOrEqual(2);
    let withCritical = 0;
    let withoutCritical = 0;
    for (const id of ids) {
      const r = await db.execute({
        sql: `SELECT COUNT(*) AS c FROM IssueItem
              WHERE engagementId = ? AND priority = 'CRITICAL' AND status != 'RESOLVED'`,
        args: [id],
      });
      const n = Number((r.rows[0] as unknown as { c: number }).c);
      if (n > 0) withCritical++;
      else withoutCritical++;
    }
    expect(withCritical).toBe(1);
    expect(withoutCritical).toBeGreaterThanOrEqual(1);
  });

  it('seeds support tickets for HYPERCARE + LIVE_SLA customers with consistent timestamps', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    // At least one ticket must be RESOLVED (firstResolvedAt set), and
    // resolved timestamps must always be on/after createdAt.
    const tickets = await db.execute({
      sql: `SELECT id, status, createdAt, firstResolvedAt FROM Ticket WHERE firmId = ?`,
      args: [firmId],
    });
    expect(tickets.rows.length).toBeGreaterThanOrEqual(3);
    let resolvedCount = 0;
    let openCount = 0;
    for (const row of tickets.rows) {
      const r = row as unknown as {
        status: string;
        createdAt: string;
        firstResolvedAt: string | null;
      };
      if (r.status === 'RESOLVED') {
        resolvedCount++;
        expect(r.firstResolvedAt).not.toBeNull();
        expect(new Date(r.firstResolvedAt!).getTime()).toBeGreaterThanOrEqual(
          new Date(r.createdAt).getTime(),
        );
      }
      if (r.status === 'OPEN' || r.status === 'IN_PROGRESS') openCount++;
    }
    expect(resolvedCount).toBeGreaterThanOrEqual(2);
    expect(openCount).toBeGreaterThanOrEqual(1);
    // First-response messages exist on at least one ticket (proves the
    // TicketMessage seeding path runs).
    const msgs = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM TicketMessage WHERE senderType = 'SUPPORT'`,
    });
    expect(
      Number((msgs.rows[0] as unknown as { c: number }).c),
    ).toBeGreaterThan(0);
  });

  it('computes non-trivial health scores for non-archived customers', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT name, health FROM Customer
            WHERE firmId = ? AND isArchived = 0
              AND json_extract(metadata, '$.seedBatch') = ?`,
      args: [firmId, SEED_BATCH_MARKER],
    });
    const withScore = r.rows.filter((row) => {
      const h = (row as { health?: number | null }).health;
      return h != null && h > 0;
    });
    expect(withScore.length).toBeGreaterThanOrEqual(7);
  });

  it('distributes owners across multiple users for utilization variation', async () => {
    await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT DISTINCT salesOwnerUserId FROM Customer
            WHERE firmId = ?
              AND json_extract(metadata, '$.seedBatch') = ?
              AND salesOwnerUserId IS NOT NULL`,
      args: [firmId, SEED_BATCH_MARKER],
    });
    expect(r.rows.length).toBeGreaterThanOrEqual(2);
  });
});
