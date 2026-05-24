/**
 * Phase 76.4 — Seed the Xelerate demo team.
 *
 * Provisions a fixed six-person roster for a firm, assigns firm- and
 * engagement-level roles, and distributes the firm's customers across
 * the team so the staffing-related widgets (Owner workload,
 * Utilization, Customers by owner) all have realistic input.
 *
 * Idempotent by email — re-running updates each user's title /
 * password / mustResetPassword flag and refreshes ownership /
 * grants without duplicating rows.
 *
 * CLI:    `pnpm -F @ofoq/api seed:team` (reads SEED_FIRM_ID)
 * Route:  `POST /api/v1/admin/seed-team` (APP_ADMIN-gated)
 */
import bcrypt from 'bcryptjs';
import { createId } from '@paralleldrive/cuid2';
import { initDb, getDb } from '../src/db/index.js';
import { grantFirmRole, grantEngagementRole } from '../src/db/rbac.js';
import type { CustomerStage } from '../src/db/customer.js';
import type { FirmRole, EngagementRole } from '../src/types/roles.js';

const DEMO_PASSWORD = '12345678';

/**
 * Role mapping verified against apps/api/src/types/roles.ts —
 *   - SUPPORT_LEAD, SALES_MANAGER are firm-level roles
 *   - TECHNICAL_CONSULTANT, FUNCTIONAL_CONSULTANT are engagement-level
 * so the spec's roster requires no fallback substitution.
 */
interface RosterEntry {
  email: string;
  name: string;
  title: string;
  firmRole?: FirmRole;
  engagementRole?: EngagementRole;
}

const ROSTER: ReadonlyArray<RosterEntry> = [
  {
    email: 'ahmed.hegazy@xelerate.org',
    name: 'Ahmed Hegazy',
    title: 'Service Manager',
    firmRole: 'SUPPORT_LEAD',
  },
  {
    email: 'ahmed.dwidar@xelerate.org',
    name: 'Ahmed Dwidar',
    title: 'Sales',
    firmRole: 'SALES_MANAGER',
  },
  {
    email: 'mahmoud.gomaa@xelerate.org',
    name: 'Mahmoud Gomaa',
    title: 'Sales',
    firmRole: 'SALES_MANAGER',
  },
  {
    email: 'mostafa.sherif@xelerate.org',
    name: 'Mostafa Sherif',
    title: 'Technical Senior Consultant',
    engagementRole: 'TECHNICAL_CONSULTANT',
  },
  {
    email: 'ahmed.tarek@xelerate.org',
    name: 'Ahmed Tarek',
    title: 'Consultant',
    engagementRole: 'FUNCTIONAL_CONSULTANT',
  },
  {
    email: 'mohamed.samir@xelerate.org',
    name: 'Mohamed Samir',
    title: 'Senior Functional Consultant',
    engagementRole: 'FUNCTIONAL_CONSULTANT',
  },
];

const PRE_WON_STAGES: ReadonlyArray<CustomerStage> = [
  'LEAD',
  'QUALIFIED',
  'PROPOSAL',
  'NEGOTIATION',
];
const DELIVERY_STAGES: ReadonlyArray<CustomerStage> = [
  'DISCOVERY',
  'SCOPING',
  'BUILD',
  'UAT',
  'GOLIVE',
];
const SUPPORT_STAGES: ReadonlyArray<CustomerStage> = ['HYPERCARE', 'LIVE_SLA'];

export interface SeedTeamResult {
  firmId: string;
  usersCreated: number;
  usersExisting: number;
  firmRoleGrants: number;
  engagementRoleGrants: number;
  customersReassigned: number;
  /** Per-roster summary so the caller can show "who got what". */
  members: Array<{
    email: string;
    name: string;
    title: string;
    userId: string;
    created: boolean;
  }>;
}

interface UserRow {
  id: unknown;
}

interface SeededMember extends RosterEntry {
  userId: string;
  created: boolean;
}

async function upsertMember(
  firmId: string,
  spec: RosterEntry,
  hashedPassword: string,
): Promise<SeededMember> {
  const db = getDb();
  const existing = await db.execute({
    sql: `SELECT id FROM User WHERE email = ? AND firmId = ? LIMIT 1`,
    args: [spec.email, firmId],
  });
  const row = existing.rows[0] as unknown as UserRow | undefined;
  if (row?.id) {
    const id = String(row.id);
    // Refresh title / password / reset flag on every re-run. The
    // password reset is set to 0 because this roster is the demo
    // sign-in cohort — they need frictionless login on demo day.
    await db.execute({
      sql: `UPDATE User
            SET passwordHash = ?, mustResetPassword = 0, title = ?, name = ?
            WHERE id = ?`,
      args: [hashedPassword, spec.title, spec.name, id],
    });
    return { ...spec, userId: id, created: false };
  }
  const userId = createId();
  await db.execute({
    sql: `INSERT INTO User
            (id, firmId, email, name, passwordHash, role, mustResetPassword, title, createdAt)
          VALUES (?, ?, ?, ?, ?, 'CONSULTANT', 0, ?, ?)`,
    args: [
      userId,
      firmId,
      spec.email,
      spec.name,
      hashedPassword,
      spec.title,
      new Date().toISOString(),
    ],
  });
  return { ...spec, userId, created: true };
}

async function listCustomersAtStages(
  firmId: string,
  stages: ReadonlyArray<CustomerStage>,
): Promise<string[]> {
  if (stages.length === 0) return [];
  const db = getDb();
  const placeholders = stages.map(() => '?').join(',');
  const r = await db.execute({
    sql: `SELECT id FROM Customer
          WHERE firmId = ? AND isArchived = 0
            AND currentStage IN (${placeholders})
          ORDER BY createdAt ASC`,
    args: [firmId, ...stages],
  });
  return r.rows.map((row) => String((row as unknown as { id: unknown }).id));
}

async function setColumnRoundRobin(
  customerIds: ReadonlyArray<string>,
  column: 'salesOwnerUserId' | 'projectLeadUserId' | 'csmUserId',
  userIds: ReadonlyArray<string>,
): Promise<number> {
  if (customerIds.length === 0 || userIds.length === 0) return 0;
  const db = getDb();
  let updated = 0;
  for (let i = 0; i < customerIds.length; i++) {
    const userId = userIds[i % userIds.length];
    await db.execute({
      sql: `UPDATE Customer SET ${column} = ?, updatedAt = ? WHERE id = ?`,
      args: [userId, new Date().toISOString(), customerIds[i]],
    });
    updated++;
  }
  return updated;
}

export async function seedTeamForFirm(firmId: string): Promise<SeedTeamResult> {
  if (!firmId) throw new Error('seedTeamForFirm: firmId is required');
  const hashed = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ─── 1. Provision the six users ──────────────────────────────────
  const members: SeededMember[] = [];
  for (const spec of ROSTER) {
    members.push(await upsertMember(firmId, spec, hashed));
  }
  const usersCreated = members.filter((m) => m.created).length;
  const usersExisting = members.length - usersCreated;

  // ─── 2. Grant firm-level roles ───────────────────────────────────
  let firmRoleGrants = 0;
  for (const m of members) {
    if (!m.firmRole) continue;
    try {
      await grantFirmRole({
        firmId,
        userId: m.userId,
        role: m.firmRole,
        actorUserId: m.userId,
      });
      firmRoleGrants++;
    } catch {
      // grantFirmRole is idempotent on UNIQUE(firmId, userId, role).
    }
  }

  // ─── 3. Allocate customers ───────────────────────────────────────
  // Sales (Dwidar, Gomaa) → salesOwnerUserId on pre-won customers.
  const salesUserIds = members
    .filter((m) => m.firmRole === 'SALES_MANAGER')
    .map((m) => m.userId);
  const preWonIds = await listCustomersAtStages(firmId, PRE_WON_STAGES);
  const preWonReassigned = await setColumnRoundRobin(
    preWonIds,
    'salesOwnerUserId',
    salesUserIds,
  );

  // Consultants (Sherif, Tarek, Samir) → projectLeadUserId on
  // delivery-stage customers + the matching engagement-role grant.
  const consultants = members.filter((m) => !!m.engagementRole);
  const consultantUserIds = consultants.map((m) => m.userId);
  const deliveryIds = await listCustomersAtStages(firmId, DELIVERY_STAGES);
  const deliveryReassigned = await setColumnRoundRobin(
    deliveryIds,
    'projectLeadUserId',
    consultantUserIds,
  );

  let engagementRoleGrants = 0;
  for (let i = 0; i < deliveryIds.length; i++) {
    const consultant = consultants[i % consultants.length];
    if (!consultant?.engagementRole) continue;
    try {
      await grantEngagementRole({
        engagementId: deliveryIds[i],
        userId: consultant.userId,
        role: consultant.engagementRole,
        assignedModules: null,
        actorUserId: consultant.userId,
      });
      engagementRoleGrants++;
    } catch {
      // Idempotent UNIQUE re-grant.
    }
  }

  // Hegazy (Service Manager) → csmUserId on HYPERCARE + LIVE_SLA
  // customers. Round-robin a single-user list still results in
  // every matching customer pointing at him.
  const hegazyId = members.find((m) => m.firmRole === 'SUPPORT_LEAD')?.userId;
  const supportIds = await listCustomersAtStages(firmId, SUPPORT_STAGES);
  const supportReassigned = hegazyId
    ? await setColumnRoundRobin(supportIds, 'csmUserId', [hegazyId])
    : 0;

  // Note on primaryOwnerId: the Customer table doesn't carry a
  // separate primaryOwnerId column — the "primary owner" is derived
  // from stage (salesOwner pre-won, projectLead delivery, csm
  // support; see primaryOwnerByStage in db/customer.ts). Distributing
  // sales/projectLead/csm across the team above already spreads the
  // derived primary owner across all six members; no extra column to
  // touch.

  const customersReassigned =
    preWonReassigned + deliveryReassigned + supportReassigned;

  return {
    firmId,
    usersCreated,
    usersExisting,
    firmRoleGrants,
    engagementRoleGrants,
    customersReassigned,
    members: members.map((m) => ({
      email: m.email,
      name: m.name,
      title: m.title,
      userId: m.userId,
      created: m.created,
    })),
  };
}

// ─── CLI ─────────────────────────────────────────────────────────────────

async function pickDefaultFirm(): Promise<string> {
  const db = getDb();
  const r = await db.execute({ sql: `SELECT id FROM Firm ORDER BY createdAt ASC LIMIT 1` });
  const row = r.rows[0] as unknown as { id?: string } | undefined;
  if (!row?.id) throw new Error('No firms in DB — create one before seeding the team.');
  return row.id;
}

async function runCli(): Promise<void> {
  await initDb();
  const firmId = process.env.SEED_FIRM_ID ?? (await pickDefaultFirm());
  const result = await seedTeamForFirm(firmId);
  // eslint-disable-next-line no-console
  console.log(
    `[seed:team] firm=${firmId} created=${result.usersCreated} existing=${result.usersExisting} ` +
      `firmRoles=${result.firmRoleGrants} engagementRoles=${result.engagementRoleGrants} ` +
      `customersReassigned=${result.customersReassigned}`,
  );
}

const isDirectInvocation = (() => {
  try {
    return (process.argv[1] ?? '').replace(/\\/g, '/').endsWith('scripts/seed-team.ts');
  } catch {
    return false;
  }
})();

if (isDirectInvocation) {
  runCli().catch((e: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[seed:team] failed:', e);
    process.exit(1);
  });
}
