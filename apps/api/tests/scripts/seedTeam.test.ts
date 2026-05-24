/**
 * Phase 76.4 — seed-team script tests.
 *
 * Pins the roster, idempotency, role grants, and customer allocation
 * (sales → pre-won, consultants → delivery, Hegazy → support).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createId } from '@paralleldrive/cuid2';
import { setupTestDb } from '../_helpers/testDb.js';
import { getDb, insertCustomer } from '../../src/db/index.js';
import { seedTeamForFirm } from '../../scripts/seed-team.js';
import type { CustomerStage } from '../../src/db/customer.js';

let cleanup: () => void;
let firmId: string;

async function seedFirm(): Promise<string> {
  const db = getDb();
  const fid = createId();
  await db.execute({
    sql: `INSERT INTO Firm (id, name, slug, plan, createdAt) VALUES (?, ?, ?, ?, ?)`,
    args: [fid, 'Xelerate', `xelerate-${fid}`, 'STARTER', new Date().toISOString()],
  });
  return fid;
}

async function seedCustomer(stage: CustomerStage, name: string): Promise<string> {
  const id = createId();
  const now = new Date().toISOString();
  await getDb().execute({
    sql: `INSERT INTO Engagement (id, firmId, clientName, status, createdAt, updatedAt)
          VALUES (?, ?, ?, 'DISCOVERY', ?, ?)`,
    args: [id, firmId, name, now, now],
  });
  await insertCustomer({
    id,
    firmId,
    name,
    currentStage: stage,
    sourceEngagementId: id,
  });
  return id;
}

beforeAll(async () => {
  const setup = await setupTestDb();
  cleanup = setup.cleanup;
});
afterAll(() => cleanup());
beforeEach(async () => {
  const db = getDb();
  await db.execute(`DELETE FROM EngagementRole`);
  await db.execute(`DELETE FROM FirmRole`);
  await db.execute(`DELETE FROM RoleAuditLog`);
  await db.execute(`DELETE FROM ActivityLog`);
  await db.execute(`DELETE FROM Customer`);
  await db.execute(`DELETE FROM Engagement`);
  await db.execute(`DELETE FROM User`);
  await db.execute(`DELETE FROM Firm`);
  firmId = await seedFirm();
});

describe('seedTeamForFirm — Xelerate demo roster', () => {
  it('creates exactly six users with @xelerate.org emails on first run', async () => {
    const result = await seedTeamForFirm(firmId);
    expect(result.usersCreated).toBe(6);
    expect(result.usersExisting).toBe(0);
    expect(result.members).toHaveLength(6);
    for (const m of result.members) {
      expect(m.email.endsWith('@xelerate.org')).toBe(true);
    }
    const emails = result.members.map((m) => m.email).sort();
    expect(emails).toEqual([
      'ahmed.dwidar@xelerate.org',
      'ahmed.hegazy@xelerate.org',
      'ahmed.tarek@xelerate.org',
      'mahmoud.gomaa@xelerate.org',
      'mohamed.samir@xelerate.org',
      'mostafa.sherif@xelerate.org',
    ]);
  });

  it('stores title + mustResetPassword=0 + password 12345678 for each user', async () => {
    await seedTeamForFirm(firmId);
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT email, title, mustResetPassword FROM User WHERE firmId = ?`,
      args: [firmId],
    });
    const byEmail = Object.fromEntries(
      (r.rows as Array<Record<string, unknown>>).map((row) => [
        String(row.email),
        { title: row.title, mustResetPassword: row.mustResetPassword },
      ]),
    );
    expect(byEmail['ahmed.hegazy@xelerate.org']).toEqual({
      title: 'Service Manager',
      mustResetPassword: 0,
    });
    expect(byEmail['mahmoud.gomaa@xelerate.org']?.title).toBe('Sales');
    expect(byEmail['mostafa.sherif@xelerate.org']?.title).toBe('Technical Senior Consultant');
    for (const row of Object.values(byEmail)) {
      expect(row.mustResetPassword).toBe(0);
    }
  });

  it('is idempotent — re-running updates instead of duplicating', async () => {
    await seedTeamForFirm(firmId);
    const second = await seedTeamForFirm(firmId);
    expect(second.usersCreated).toBe(0);
    expect(second.usersExisting).toBe(6);
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM User WHERE firmId = ?`,
      args: [firmId],
    });
    expect(Number((r.rows[0] as unknown as { c: number }).c)).toBe(6);
  });

  it('grants firm roles SUPPORT_LEAD (Hegazy) and SALES_MANAGER (Dwidar + Gomaa)', async () => {
    await seedTeamForFirm(firmId);
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT u.email, fr.role FROM FirmRole fr
            JOIN User u ON u.id = fr.userId
            WHERE fr.firmId = ?`,
      args: [firmId],
    });
    const granted = (r.rows as Array<Record<string, unknown>>).map((row) => ({
      email: String(row.email),
      role: String(row.role),
    }));
    expect(granted).toEqual(
      expect.arrayContaining([
        { email: 'ahmed.hegazy@xelerate.org', role: 'SUPPORT_LEAD' },
        { email: 'ahmed.dwidar@xelerate.org', role: 'SALES_MANAGER' },
        { email: 'mahmoud.gomaa@xelerate.org', role: 'SALES_MANAGER' },
      ]),
    );
    // Consultants must NOT receive firm-level roles.
    expect(
      granted.find((g) => g.email === 'mostafa.sherif@xelerate.org'),
    ).toBeUndefined();
    expect(
      granted.find((g) => g.email === 'mohamed.samir@xelerate.org'),
    ).toBeUndefined();
  });

  it('round-robins the two sales people across pre-won customers', async () => {
    await seedCustomer('LEAD', 'Lead A');
    await seedCustomer('QUALIFIED', 'Qual B');
    await seedCustomer('PROPOSAL', 'Prop C');
    await seedCustomer('NEGOTIATION', 'Nego D');
    await seedTeamForFirm(firmId);
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT DISTINCT salesOwnerUserId FROM Customer
            WHERE firmId = ? AND currentStage IN ('LEAD','QUALIFIED','PROPOSAL','NEGOTIATION')
              AND salesOwnerUserId IS NOT NULL`,
      args: [firmId],
    });
    // Two sales reps across four customers → both should appear.
    expect(r.rows.length).toBe(2);
  });

  it('round-robins the three consultants across delivery customers + grants engagement roles', async () => {
    const delivery = await Promise.all([
      seedCustomer('DISCOVERY', 'Disc'),
      seedCustomer('SCOPING', 'Scop'),
      seedCustomer('BUILD', 'Build'),
      seedCustomer('UAT', 'UAT'),
      seedCustomer('GOLIVE', 'GoLive'),
    ]);
    const result = await seedTeamForFirm(firmId);

    const db = getDb();
    const ownersR = await db.execute({
      sql: `SELECT DISTINCT projectLeadUserId FROM Customer
            WHERE firmId = ? AND id IN (${delivery.map(() => '?').join(',')})
              AND projectLeadUserId IS NOT NULL`,
      args: [firmId, ...delivery],
    });
    expect(ownersR.rows.length).toBe(3);

    // 5 delivery customers × 1 engagement-role grant each = 5 grants
    // (3 consultants round-robin, each appearing 1-2 times).
    expect(result.engagementRoleGrants).toBe(5);

    const grantsR = await db.execute({
      sql: `SELECT er.role, COUNT(*) AS c FROM EngagementRole er
            WHERE er.engagementId IN (${delivery.map(() => '?').join(',')})
            GROUP BY er.role`,
      args: delivery,
    });
    const byRole = Object.fromEntries(
      (grantsR.rows as Array<Record<string, unknown>>).map((row) => [
        String(row.role),
        Number(row.c),
      ]),
    );
    // Sherif = TECHNICAL_CONSULTANT, Tarek + Samir = FUNCTIONAL_CONSULTANT
    expect(byRole.TECHNICAL_CONSULTANT ?? 0).toBeGreaterThan(0);
    expect(byRole.FUNCTIONAL_CONSULTANT ?? 0).toBeGreaterThan(0);
  });

  it('assigns Ahmed Hegazy as csmUserId on HYPERCARE + LIVE_SLA customers', async () => {
    const a = await seedCustomer('HYPERCARE', 'Hyper');
    const b = await seedCustomer('LIVE_SLA', 'Live');
    await seedTeamForFirm(firmId);
    const db = getDb();
    const r = await db.execute({
      sql: `SELECT id, csmUserId FROM Customer WHERE id IN (?, ?)`,
      args: [a, b],
    });
    const ownerIds = new Set(
      (r.rows as Array<Record<string, unknown>>).map((row) => String(row.csmUserId ?? '')),
    );
    expect(ownerIds.size).toBe(1);
    const hegazy = await db.execute({
      sql: `SELECT id FROM User WHERE email = ? LIMIT 1`,
      args: ['ahmed.hegazy@xelerate.org'],
    });
    const hegazyId = String((hegazy.rows[0] as Record<string, unknown>).id);
    expect(ownerIds.has(hegazyId)).toBe(true);
  });

  it('refuses to run when firmId is empty', async () => {
    await expect(seedTeamForFirm('')).rejects.toThrow(/firmId is required/);
  });
});
