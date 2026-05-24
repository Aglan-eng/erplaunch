/**
 * Phase 76.1 — Realistic Xelerate demo seed.
 *
 * Rebuilds the lifecycle demo so every screen shows internally-
 * consistent data drawn from realistic Egypt/Gulf companies across
 * Xelerate's four verticals — Poultry, FinTech, Retail, Precious
 * Metals. Replaces the original [DEMO]-prefixed placeholders.
 *
 * Per-stage realism: customers carry only the data their stage
 * justifies (e.g. a LEAD has a lead source and an ARR estimate but
 * no questionnaire or documents; a BUILD has a complete questionnaire
 * + config workbook + open blockers; a UAT customer can have a
 * CRITICAL blocker so the go-live gate can be demoed).
 *
 * Cleanup contract: every seeded customer is tagged with
 * metadata.seedBatch = 'xelerate-demo-2026'. clean-lifecycle finds
 * them via that marker rather than a name prefix, so customer names
 * read like real companies.
 *
 * Idempotent: existing rows in the same batch are upserted by name.
 * Owner assignment distributes round-robin across the firm's users.
 *
 * Run as:
 *   - CLI:      `pnpm -F @ofoq/api seed:lifecycle` (resolves the
 *               'xelerate' firm by slug)
 *   - Endpoint: `POST /api/v1/admin/seed-lifecycle`
 */
import { createId } from '@paralleldrive/cuid2';
import {
  initDb,
  getDb,
  insertCustomer,
  type CustomerStage,
} from '../src/db/index.js';
import { createTicket } from '../src/db/tickets.js';
import { ensureCustomerMetadataColumn } from '../src/services/customer/stageWidget.js';
import { recomputeAndPersistHealth } from '../src/services/customer/health.js';
import type { TicketSeverity, TicketStatus } from '../src/services/ticketSla.js';

/**
 * Tag stamped into every seeded customer's metadata so cleanup can
 * find them without relying on a [DEMO] name prefix. Bump the year
 * when a new demo cohort lands so old cohorts can be cleaned
 * independently.
 */
export const SEED_BATCH_MARKER = 'xelerate-demo-2026';

type Vertical = 'POULTRY' | 'FINTECH' | 'RETAIL' | 'PRECIOUS_METALS';

interface TicketSeed {
  title: string;
  description: string;
  severity: TicketSeverity;
  /** Final status to leave the ticket at. */
  status: TicketStatus;
  /** Days ago the ticket was created. */
  createdDaysAgo: number;
  /** Optional support reply, days ago. Must be < createdDaysAgo. */
  firstReplyDaysAgo?: number;
  /** Days ago resolved. Required when status === 'RESOLVED' or 'CLOSED'. */
  resolvedDaysAgo?: number;
}

interface DemoCustomerSpec {
  name: string;
  vertical: Vertical;
  stage: CustomerStage;
  daysInStage: number;
  arrDollars: number | null;
  leadSource?: string | null;
  contractEndDateDaysFromNow?: number | null;
  targetGoLiveDaysFromNow?: number | null;
  renewalCount?: number;
  isArchived?: boolean;
  lostReason?: string | null;
  /** Free-form metadata — seedBatch is added automatically. */
  metadata?: Record<string, unknown>;
  /** Seed N IssueItems with status='OPEN' at this priority. */
  openBlockers?: number;
  openBlockerPriority?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  /** When set, seed exactly this list of blockers verbatim. Overrides
   *  openBlockers / openBlockerPriority. */
  blockerOverrides?: ReadonlyArray<{ title: string; priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' }>;
  /** Seed N DecisionItems with decidedAt=NULL. */
  openDecisions?: number;
  /** BusinessProfile.completeness JSON (section → 0..1 score). */
  questionnaireSections?: Record<string, number>;
  /** Activity transitions to record (oldest → newest). */
  transitions?: Array<{ from: CustomerStage; to: CustomerStage; daysAgo: number; reason?: string }>;
  /** Support tickets attached to this customer. Used for HYPERCARE /
   *  LIVE_SLA records so the SLA dashboards have realistic data. */
  tickets?: ReadonlyArray<TicketSeed>;
}

// ─── Spec ──────────────────────────────────────────────────────────────────
//
// 17 customers spread across the lifecycle and Xelerate's four verticals.
// Names are real Egypt/Gulf SME / mid-market companies the demo audience
// will recognise as plausible.

const QUESTIONNAIRE_FULL: Record<string, number> = {
  company: 1,
  finance: 1,
  ops: 1,
  hr: 1,
  it: 1,
  procurement: 1,
};

const QUESTIONNAIRE_HALF: Record<string, number> = {
  company: 1,
  finance: 1,
  ops: 0.5,
  hr: 0,
  it: 0.2,
  procurement: 0,
};

const QUESTIONNAIRE_NEAR_FULL: Record<string, number> = {
  company: 1,
  finance: 1,
  ops: 1,
  hr: 1,
  it: 0.9,
  procurement: 0.8,
};

const SPECS: ReadonlyArray<DemoCustomerSpec> = [
  // ── LEAD (2) ───────────────────────────────────────────────────────
  {
    name: 'Nile Poultry Holdings',
    vertical: 'POULTRY',
    stage: 'LEAD',
    daysInStage: 4,
    arrDollars: 90_000,
    leadSource: 'Inbound — website',
    metadata: { firstContact: 'Email enquiry via xelerate.io/contact' },
    transitions: [{ from: 'LEAD', to: 'LEAD', daysAgo: 4, reason: 'New lead' }],
  },
  {
    name: 'Cairo PayLink',
    vertical: 'FINTECH',
    stage: 'LEAD',
    daysInStage: 9,
    arrDollars: 140_000,
    leadSource: 'Referral — Mansoura Capital',
    metadata: { firstContact: 'Intro from existing client' },
    transitions: [{ from: 'LEAD', to: 'LEAD', daysAgo: 9, reason: 'Lead from referral' }],
  },

  // ── QUALIFIED (2) ──────────────────────────────────────────────────
  {
    name: 'Delta Gold & Silver Refinery',
    vertical: 'PRECIOUS_METALS',
    stage: 'QUALIFIED',
    daysInStage: 6,
    arrDollars: 210_000,
    leadSource: 'Outbound — sales prospecting',
    metadata: { bantConfirmed: true, decisionTimeline: 'Q3' },
    transitions: [{ from: 'LEAD', to: 'QUALIFIED', daysAgo: 6, reason: 'BANT confirmed' }],
  },
  {
    name: 'Mahalla Modern Retail',
    vertical: 'RETAIL',
    stage: 'QUALIFIED',
    daysInStage: 14,
    arrDollars: 115_000,
    leadSource: 'Inbound — trade show',
    metadata: { bantConfirmed: true, decisionTimeline: 'Q4' },
    transitions: [
      { from: 'LEAD', to: 'QUALIFIED', daysAgo: 14, reason: 'Discovery call complete' },
    ],
  },

  // ── PROPOSAL (1) ──────────────────────────────────────────────────
  {
    name: 'Sharkia Eggs & Broilers',
    vertical: 'POULTRY',
    stage: 'PROPOSAL',
    daysInStage: 8,
    arrDollars: 180_000,
    leadSource: 'Outbound',
    metadata: { proposalGeneratedAt: isoDaysAgo(8), proposalSentBy: 'email' },
    transitions: [
      { from: 'LEAD', to: 'QUALIFIED', daysAgo: 25, reason: 'BANT confirmed' },
      { from: 'QUALIFIED', to: 'PROPOSAL', daysAgo: 8, reason: 'Proposal sent' },
    ],
  },

  // ── NEGOTIATION (1) ───────────────────────────────────────────────
  {
    name: 'Alex Wallet',
    vertical: 'FINTECH',
    stage: 'NEGOTIATION',
    daysInStage: 5,
    arrDollars: 260_000,
    leadSource: 'Inbound',
    openDecisions: 2,
    metadata: {
      proposalGeneratedAt: isoDaysAgo(12),
      negotiationOpenedAt: isoDaysAgo(5),
      sticking: 'payment terms + go-live date',
    },
    transitions: [
      { from: 'QUALIFIED', to: 'PROPOSAL', daysAgo: 12, reason: 'Proposal sent' },
      { from: 'PROPOSAL', to: 'NEGOTIATION', daysAgo: 5, reason: 'Pricing under review' },
    ],
  },

  // ── DISCOVERY (1) — questionnaire ~50% ─────────────────────────────
  {
    name: 'Egyptian Gold Bullion Co.',
    vertical: 'PRECIOUS_METALS',
    stage: 'DISCOVERY',
    daysInStage: 14,
    arrDollars: 230_000,
    questionnaireSections: QUESTIONNAIRE_HALF,
    metadata: { kickoffCompletedAt: isoDaysAgo(14) },
    transitions: [
      { from: 'NEGOTIATION', to: 'WON', daysAgo: 16, reason: 'Contract signed' },
      { from: 'WON', to: 'DISCOVERY', daysAgo: 14, reason: 'Kickoff complete' },
    ],
  },

  // ── SCOPING (1) — questionnaire ~95% + solution design ─────────────
  {
    name: 'Tanta Supermarket Group',
    vertical: 'RETAIL',
    stage: 'SCOPING',
    daysInStage: 10,
    arrDollars: 195_000,
    questionnaireSections: QUESTIONNAIRE_NEAR_FULL,
    openDecisions: 3,
    metadata: {
      solutionDesignGeneratedAt: isoDaysAgo(7),
      fitGapGeneratedAt: isoDaysAgo(5),
      pendingScopeSignoff: true,
    },
    transitions: [
      { from: 'WON', to: 'DISCOVERY', daysAgo: 30, reason: 'Kickoff complete' },
      { from: 'DISCOVERY', to: 'SCOPING', daysAgo: 10, reason: 'Discovery wrapped' },
    ],
  },

  // ── BUILD (2) — open blockers ──────────────────────────────────────
  {
    name: 'Damietta Poultry Farms',
    vertical: 'POULTRY',
    stage: 'BUILD',
    daysInStage: 42,
    arrDollars: 285_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    blockerOverrides: [
      { title: 'Production batch tracking — barcode field clarification', priority: 'HIGH' },
      { title: 'Multi-currency setup for export sales', priority: 'MEDIUM' },
    ],
    openDecisions: 1,
    metadata: {
      configWorkbookGeneratedAt: isoDaysAgo(28),
      buildProgressPct: 65,
    },
    transitions: [
      { from: 'DISCOVERY', to: 'SCOPING', daysAgo: 70, reason: 'Discovery wrapped' },
      { from: 'SCOPING', to: 'BUILD', daysAgo: 42, reason: 'Scope signed off' },
    ],
  },
  {
    name: 'PayPharaoh',
    vertical: 'FINTECH',
    stage: 'BUILD',
    daysInStage: 35,
    arrDollars: 320_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    blockerOverrides: [
      { title: 'CBE reporting template — awaiting regulator format spec', priority: 'HIGH' },
    ],
    metadata: {
      configWorkbookGeneratedAt: isoDaysAgo(22),
      buildProgressPct: 72,
    },
    transitions: [
      { from: 'DISCOVERY', to: 'SCOPING', daysAgo: 56, reason: 'Discovery wrapped' },
      { from: 'SCOPING', to: 'BUILD', daysAgo: 35, reason: 'Scope signed off' },
    ],
  },

  // ── UAT (2) — one with a CRITICAL blocker, one clean ───────────────
  {
    name: '6th of October Jewellery',
    vertical: 'PRECIOUS_METALS',
    stage: 'UAT',
    daysInStage: 12,
    arrDollars: 245_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    blockerOverrides: [
      // The unresolved critical issue that the go-live gate (Phase 70.2)
      // will refuse to advance past. Lets sales demo the gate live.
      {
        title: 'Hallmark serial-number sequencing produces duplicates under load',
        priority: 'CRITICAL',
      },
      { title: 'PSI invoice export format mismatch', priority: 'MEDIUM' },
    ],
    metadata: {
      uatTestsPassedPct: 78,
      uatStartedAt: isoDaysAgo(12),
    },
    transitions: [
      { from: 'SCOPING', to: 'BUILD', daysAgo: 80, reason: 'Scope signed off' },
      { from: 'BUILD', to: 'UAT', daysAgo: 12, reason: 'Build complete' },
    ],
  },
  {
    name: 'Zamalek Retail Markets',
    vertical: 'RETAIL',
    stage: 'UAT',
    daysInStage: 18,
    arrDollars: 165_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      uatTestsPassedPct: 96,
      uatStartedAt: isoDaysAgo(18),
      uatSignoffExpected: isoDaysFromNow(5),
    },
    transitions: [
      { from: 'SCOPING', to: 'BUILD', daysAgo: 70, reason: 'Scope signed off' },
      { from: 'BUILD', to: 'UAT', daysAgo: 18, reason: 'Build complete' },
    ],
  },

  // ── GOLIVE (1) ─────────────────────────────────────────────────────
  {
    name: 'Beheira Poultry Co-op',
    vertical: 'POULTRY',
    stage: 'GOLIVE',
    daysInStage: 6,
    arrDollars: 255_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    targetGoLiveDaysFromNow: 9,
    metadata: {
      cutoverChecklistComplete: 14,
      cutoverChecklistTotal: 18,
      cutoverRunbookGeneratedAt: isoDaysAgo(6),
      dataMigrationDryRun: 'passed',
    },
    transitions: [
      { from: 'BUILD', to: 'UAT', daysAgo: 25, reason: 'Build complete' },
      { from: 'UAT', to: 'GOLIVE', daysAgo: 6, reason: 'UAT signed off' },
    ],
  },

  // ── HYPERCARE (1) — closeout checklist partial ─────────────────────
  {
    name: 'Aswan Gold Markets',
    vertical: 'PRECIOUS_METALS',
    stage: 'HYPERCARE',
    daysInStage: 12,
    arrDollars: 270_000,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      hypercareOpenIncidents: 1,
      hypercareP1Count: 0,
      hypercareStartDate: isoDaysAgo(12),
      hypercareDurationDays: 30,
      closeoutItemsDone: 5,
      closeoutItemsTotal: 9,
    },
    transitions: [
      { from: 'UAT', to: 'GOLIVE', daysAgo: 16, reason: 'UAT signed off' },
      { from: 'GOLIVE', to: 'HYPERCARE', daysAgo: 12, reason: 'Cut over' },
    ],
    tickets: [
      {
        title: 'Daily receipts mis-posted to wrong subsidiary',
        description: 'Several Cairo branch postings showing under Aswan in nightly batch.',
        severity: 'HIGH',
        status: 'RESOLVED',
        createdDaysAgo: 9,
        firstReplyDaysAgo: 9,
        resolvedDaysAgo: 7,
      },
      {
        title: 'Karat-purity field missing on item master after migration',
        description: 'Approx. 40 SKUs missing the purity field — needs bulk patch.',
        severity: 'MEDIUM',
        status: 'IN_PROGRESS',
        createdDaysAgo: 2,
        firstReplyDaysAgo: 2,
      },
    ],
  },

  // ── LIVE_SLA (2) ───────────────────────────────────────────────────
  {
    name: 'United Poultry Egypt',
    vertical: 'POULTRY',
    stage: 'LIVE_SLA',
    daysInStage: 180,
    arrDollars: 240_000,
    contractEndDateDaysFromNow: 185,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      slaUptimePct: 99.7,
      slaAgreementGeneratedAt: isoDaysAgo(180),
      lastIncidentDaysAgo: 22,
    },
    transitions: [
      { from: 'GOLIVE', to: 'HYPERCARE', daysAgo: 210, reason: 'Cut over' },
      { from: 'HYPERCARE', to: 'LIVE_SLA', daysAgo: 180, reason: 'Hypercare exit' },
    ],
    tickets: [
      {
        title: 'Sales order PDF showing wrong VAT label',
        description: 'Output template missing the updated VAT registration suffix.',
        severity: 'LOW',
        status: 'RESOLVED',
        createdDaysAgo: 21,
        firstReplyDaysAgo: 21,
        resolvedDaysAgo: 18,
      },
      {
        title: 'Inventory cycle count variance > 2%',
        description: 'Cold-storage location B reporting persistent variance.',
        severity: 'MEDIUM',
        status: 'RESOLVED',
        createdDaysAgo: 11,
        firstReplyDaysAgo: 11,
        resolvedDaysAgo: 9,
      },
      {
        title: 'Payroll integration job stalled overnight',
        description: 'Cron returned exit 1; vendor confirmed transient API issue.',
        severity: 'HIGH',
        status: 'OPEN',
        createdDaysAgo: 1,
        firstReplyDaysAgo: 1,
      },
    ],
  },
  {
    name: 'Cairo Mint Trading',
    vertical: 'PRECIOUS_METALS',
    stage: 'LIVE_SLA',
    daysInStage: 95,
    arrDollars: 195_000,
    contractEndDateDaysFromNow: 270,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      slaUptimePct: 99.92,
      slaAgreementGeneratedAt: isoDaysAgo(95),
      lastIncidentDaysAgo: 45,
    },
    transitions: [
      { from: 'GOLIVE', to: 'HYPERCARE', daysAgo: 125, reason: 'Cut over' },
      { from: 'HYPERCARE', to: 'LIVE_SLA', daysAgo: 95, reason: 'Hypercare exit' },
    ],
    tickets: [
      {
        title: 'New user provisioning request — accounts team',
        description: '3 new joiners need standard accounting role.',
        severity: 'LOW',
        status: 'RESOLVED',
        createdDaysAgo: 6,
        firstReplyDaysAgo: 6,
        resolvedDaysAgo: 5,
      },
    ],
  },

  // ── RENEWAL_DUE (1) ────────────────────────────────────────────────
  {
    name: 'Smouha Retail Distribution',
    vertical: 'RETAIL',
    stage: 'RENEWAL_DUE',
    daysInStage: 45,
    arrDollars: 175_000,
    contractEndDateDaysFromNow: 28,
    renewalCount: 1,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      slaUptimePct: 99.6,
      renewalQuoteGenerated: false,
      lastIncidentDaysAgo: 70,
    },
    transitions: [
      { from: 'HYPERCARE', to: 'LIVE_SLA', daysAgo: 320, reason: 'Hypercare exit' },
      { from: 'LIVE_SLA', to: 'RENEWAL_DUE', daysAgo: 45, reason: 'Renewal window opened' },
    ],
  },

  // ── RENEWED (1) — back in LIVE_SLA with renewalCount > 0 ───────────
  {
    name: 'Mansoura Microfinance',
    vertical: 'FINTECH',
    stage: 'LIVE_SLA',
    daysInStage: 28,
    arrDollars: 215_000,
    contractEndDateDaysFromNow: 337,
    renewalCount: 2,
    questionnaireSections: QUESTIONNAIRE_FULL,
    metadata: {
      slaUptimePct: 99.85,
      lastRenewedAt: isoDaysAgo(28),
    },
    transitions: [
      { from: 'LIVE_SLA', to: 'RENEWAL_DUE', daysAgo: 95, reason: 'Renewal window opened' },
      { from: 'RENEWAL_DUE', to: 'LIVE_SLA', daysAgo: 28, reason: 'Renewed for 12mo' },
    ],
  },

  // ── LOST (1) ──────────────────────────────────────────────────────
  {
    name: 'Suez Bay Retail',
    vertical: 'RETAIL',
    stage: 'LOST',
    daysInStage: 95,
    arrDollars: 120_000,
    isArchived: true,
    lostReason: 'Selected competing local ERP — price-led decision',
    metadata: { lostValue: 120_000, competitorPicked: 'local ERP vendor' },
    transitions: [
      { from: 'NEGOTIATION', to: 'LOST', daysAgo: 95, reason: 'Price-led decision' },
    ],
  },

  // ── CHURNED (1) ───────────────────────────────────────────────────
  {
    name: 'Heliopolis Jewellery House',
    vertical: 'PRECIOUS_METALS',
    stage: 'CHURNED',
    daysInStage: 70,
    arrDollars: 165_000,
    isArchived: true,
    lostReason: 'Switched to in-house solution after acquisition',
    metadata: {
      churnReason: 'Acquired — moving to acquirer\'s stack',
      churnedAt: isoDaysAgo(70),
    },
    transitions: [
      { from: 'LIVE_SLA', to: 'CHURNED', daysAgo: 70, reason: 'Acquired by larger group' },
    ],
  },
];

// ─── Helpers ───────────────────────────────────────────────────────────────

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

async function getFirmUsers(firmId: string): Promise<string[]> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT id FROM User WHERE firmId = ? ORDER BY createdAt ASC`,
    args: [firmId],
  });
  return r.rows.map((row) => String((row as unknown as { id: unknown }).id));
}

async function findExistingDemoCustomerId(firmId: string, name: string): Promise<string | null> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT id FROM Customer WHERE firmId = ? AND name = ? LIMIT 1`,
    args: [firmId, name],
  });
  const row = r.rows[0] as { id?: string } | undefined;
  return row?.id ?? null;
}

async function ensureEngagementShell(firmId: string, customerName: string, demoId: string): Promise<string> {
  // Use the same id for both rows so FKs line up with the Phase 52.1
  // backfill contract (Customer.id == Engagement.id when sourced).
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT OR IGNORE INTO Engagement
            (id, firmId, clientName, status, createdAt, updatedAt)
          VALUES (?, ?, ?, 'DISCOVERY', ?, ?)`,
    args: [demoId, firmId, customerName, now, now],
  });
  return demoId;
}

async function setCustomerMetadata(customerId: string, meta: Record<string, unknown>): Promise<void> {
  await ensureCustomerMetadataColumn();
  const db = getDb();
  // Stamp every seeded row with the batch marker so clean-lifecycle
  // can find them without a name prefix.
  const stamped = { ...meta, seedBatch: SEED_BATCH_MARKER };
  await db.execute({
    sql: `UPDATE Customer SET metadata = ? WHERE id = ?`,
    args: [JSON.stringify(stamped), customerId],
  });
}

async function clearChildRows(engagementId: string): Promise<void> {
  const db = getDb();
  await db.execute({ sql: `DELETE FROM IssueItem WHERE engagementId = ?`, args: [engagementId] });
  await db.execute({ sql: `DELETE FROM DecisionItem WHERE engagementId = ?`, args: [engagementId] });
  await db.execute({ sql: `DELETE FROM BusinessProfile WHERE engagementId = ?`, args: [engagementId] });
  await db.execute({
    sql: `DELETE FROM ActivityLog
          WHERE (engagementId = ? OR customerId = ?)
            AND action IN ('STAGE_TRANSITION','OWNER_HANDOFF')`,
    args: [engagementId, engagementId],
  });
  await db.execute({
    sql: `DELETE FROM TicketMessage WHERE ticketId IN (SELECT id FROM Ticket WHERE engagementId = ?)`,
    args: [engagementId],
  });
  await db.execute({
    sql: `DELETE FROM TicketStatusChange WHERE ticketId IN (SELECT id FROM Ticket WHERE engagementId = ?)`,
    args: [engagementId],
  });
  await db.execute({ sql: `DELETE FROM Ticket WHERE engagementId = ?`, args: [engagementId] });
}

async function seedBlockers(
  engagementId: string,
  count: number,
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' = 'HIGH',
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  for (let i = 0; i < count; i++) {
    await db.execute({
      sql: `INSERT INTO IssueItem (id, engagementId, title, priority, status, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, 'OPEN', ?, ?)`,
      args: [createId(), engagementId, `Open blocker ${i + 1}`, priority, now, now],
    });
  }
}

async function seedSpecificBlockers(
  engagementId: string,
  blockers: ReadonlyArray<{ title: string; priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' }>,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  for (const b of blockers) {
    await db.execute({
      sql: `INSERT INTO IssueItem (id, engagementId, title, priority, status, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, 'OPEN', ?, ?)`,
      args: [createId(), engagementId, b.title, b.priority, now, now],
    });
  }
}

async function seedPendingDecisions(engagementId: string, count: number): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  for (let i = 0; i < count; i++) {
    await db.execute({
      sql: `INSERT INTO DecisionItem (id, engagementId, title, description, createdAt)
            VALUES (?, ?, ?, ?, ?)`,
      args: [createId(), engagementId, `Pending decision ${i + 1}`, 'Awaiting input', now],
    });
  }
}

async function seedBusinessProfile(
  engagementId: string,
  sections: Record<string, number>,
): Promise<void> {
  const db = getDb();
  await db.execute({
    sql: `INSERT OR REPLACE INTO BusinessProfile
            (id, engagementId, version, answers, completeness, updatedAt)
          VALUES (?, ?, 1, '{}', ?, ?)`,
    args: [createId(), engagementId, JSON.stringify(sections), new Date().toISOString()],
  });
}

async function seedTransitions(
  customerId: string,
  engagementId: string,
  firmId: string,
  actorUserId: string,
  transitions: NonNullable<DemoCustomerSpec['transitions']>,
): Promise<void> {
  const db = getDb();
  for (const t of transitions) {
    const ts = isoDaysAgo(t.daysAgo);
    await db.execute({
      sql: `INSERT INTO ActivityLog
              (id, engagementId, customerId, firmId, action, details,
               actorUserId, fromStage, toStage, isRollback, createdAt)
            VALUES (?, ?, ?, ?, 'STAGE_TRANSITION', ?, ?, ?, ?, 0, ?)`,
      args: [
        createId(),
        engagementId,
        customerId,
        firmId,
        JSON.stringify({ from: t.from, to: t.to, reason: t.reason ?? null }),
        actorUserId,
        t.from,
        t.to,
        ts,
      ],
    });
  }
}

/**
 * Seeds support tickets attached to an engagement. createTicket stamps
 * createdAt = now, so we patch the row with the desired backdated
 * timestamps afterwards. firstResolvedAt / closedAt are stamped
 * directly. A support reply is recorded so the SLA dashboards have
 * realistic first-response data.
 */
async function seedTickets(
  engagementId: string,
  firmId: string,
  supportUserId: string,
  tickets: ReadonlyArray<TicketSeed>,
): Promise<void> {
  const db = getDb();
  for (const t of tickets) {
    const created = isoDaysAgo(t.createdDaysAgo);
    const resolved = t.resolvedDaysAgo != null ? isoDaysAgo(t.resolvedDaysAgo) : null;
    const closed = t.status === 'CLOSED' ? resolved : null;

    // Use the existing createTicket helper for INSERT, then backdate
    // the row to honour the spec's createdDaysAgo. The SLA math reads
    // createdAt off the row, so this MUST be the seeded time.
    const ticket = await createTicket({
      engagementId,
      firmId,
      title: t.title,
      description: t.description,
      severity: t.severity,
      openedByUserId: supportUserId,
    });

    await db.execute({
      sql: `UPDATE Ticket
            SET status = ?, createdAt = ?, updatedAt = ?,
                firstResolvedAt = ?, closedAt = ?,
                assigneeUserId = ?
            WHERE id = ?`,
      args: [
        t.status,
        created,
        resolved ?? created,
        resolved,
        closed,
        supportUserId,
        ticket.id,
      ],
    });

    // Support reply (first response). Skip if firstReplyDaysAgo is
    // undefined or invalid (must be ≤ createdDaysAgo).
    if (t.firstReplyDaysAgo != null && t.firstReplyDaysAgo <= t.createdDaysAgo) {
      const replyTs = isoDaysAgo(t.firstReplyDaysAgo);
      await db.execute({
        sql: `INSERT INTO TicketMessage (id, ticketId, senderType, senderUserId, body, createdAt)
              VALUES (?, ?, 'SUPPORT', ?, ?, ?)`,
        args: [
          createId(),
          ticket.id,
          supportUserId,
          'Thanks — looking into this now and will update shortly.',
          replyTs,
        ],
      });
    }

    if (resolved) {
      await db.execute({
        sql: `INSERT INTO TicketStatusChange (id, ticketId, fromStatus, toStatus, byUserId, createdAt)
              VALUES (?, ?, 'OPEN', 'RESOLVED', ?, ?)`,
        args: [createId(), ticket.id, supportUserId, resolved],
      });
    }
  }
}

// ─── Entry point ───────────────────────────────────────────────────────────

export interface SeedLifecycleResult {
  firmId: string;
  created: number;
  upserted: number;
  skippedDeadEnds: number;
  customerIds: string[];
}

export async function seedLifecycleForFirm(
  firmId: string,
  options: { includeDeadEnds?: boolean } = {},
): Promise<SeedLifecycleResult> {
  await ensureCustomerMetadataColumn();
  const includeDeadEnds = options.includeDeadEnds !== false;
  const users = await getFirmUsers(firmId);
  if (users.length === 0) {
    throw new Error(`seedLifecycleForFirm: no users in firm ${firmId}`);
  }

  let created = 0;
  let upserted = 0;
  let skipped = 0;
  const customerIds: string[] = [];

  for (let idx = 0; idx < SPECS.length; idx++) {
    const spec = SPECS[idx];
    const isDeadEnd = spec.stage === 'LOST' || spec.stage === 'CHURNED';
    if (isDeadEnd && !includeDeadEnds) {
      skipped++;
      continue;
    }

    const existingId = await findExistingDemoCustomerId(firmId, spec.name);
    const demoId = existingId ?? createId();
    await ensureEngagementShell(firmId, spec.name, demoId);

    // Round-robin sales owner across available users so Utilization has
    // variation; PM and CSM default to other users in the rotation.
    const salesUser = users[idx % users.length];
    const pmUser = users[(idx + 1) % users.length];
    const csmUser = users[(idx + 2) % users.length];
    const arUser = users[0];

    const dealValueCents = spec.arrDollars == null ? null : Math.round(spec.arrDollars * 100);
    const contractEnd =
      spec.contractEndDateDaysFromNow == null ? null : isoDaysFromNow(spec.contractEndDateDaysFromNow);
    const targetGoLive =
      spec.targetGoLiveDaysFromNow == null ? null : isoDaysFromNow(spec.targetGoLiveDaysFromNow);

    if (existingId) {
      const db = getDb();
      await db.execute({
        sql: `UPDATE Customer
              SET currentStage = ?, salesOwnerUserId = ?, projectLeadUserId = ?,
                  csmUserId = ?, arOwnerUserId = ?, leadSource = ?, dealValue = ?,
                  industry = ?, contractEndDate = ?, targetGoLive = ?,
                  renewalCount = ?, lostReason = ?, isArchived = ?, updatedAt = ?
              WHERE id = ?`,
        args: [
          spec.stage,
          salesUser,
          pmUser,
          csmUser,
          arUser,
          spec.leadSource ?? null,
          dealValueCents,
          spec.vertical,
          contractEnd,
          targetGoLive,
          spec.renewalCount ?? 0,
          spec.lostReason ?? null,
          spec.isArchived ? 1 : 0,
          new Date().toISOString(),
          existingId,
        ],
      });
      upserted++;
    } else {
      await insertCustomer({
        id: demoId,
        firmId,
        name: spec.name,
        currentStage: spec.stage,
        salesOwnerUserId: salesUser,
        projectLeadUserId: pmUser,
        csmUserId: csmUser,
        arOwnerUserId: arUser,
        leadSource: spec.leadSource ?? null,
        industry: spec.vertical,
        dealValue: dealValueCents,
        contractEndDate: contractEnd,
        targetGoLive,
        renewalCount: spec.renewalCount ?? 0,
        isArchived: spec.isArchived ?? false,
        sourceEngagementId: demoId,
      });
      created++;
    }
    customerIds.push(demoId);

    // Refresh child rows so reruns stay accurate.
    await clearChildRows(demoId);
    if (spec.blockerOverrides && spec.blockerOverrides.length > 0) {
      await seedSpecificBlockers(demoId, spec.blockerOverrides);
    } else if (spec.openBlockers) {
      await seedBlockers(demoId, spec.openBlockers, spec.openBlockerPriority ?? 'HIGH');
    }
    if (spec.openDecisions) await seedPendingDecisions(demoId, spec.openDecisions);
    if (spec.questionnaireSections) await seedBusinessProfile(demoId, spec.questionnaireSections);
    if (spec.transitions && spec.transitions.length > 0) {
      await seedTransitions(demoId, demoId, firmId, salesUser, spec.transitions);
    }
    if (spec.tickets && spec.tickets.length > 0) {
      await seedTickets(demoId, firmId, csmUser, spec.tickets);
    }
    // Always set metadata so seedBatch is stamped even when the spec
    // doesn't supply its own metadata.
    await setCustomerMetadata(demoId, spec.metadata ?? {});
    if (spec.lostReason) {
      const db = getDb();
      await db.execute({
        sql: `UPDATE Customer SET lostReason = ? WHERE id = ?`,
        args: [spec.lostReason, demoId],
      });
    }

    // Recompute health so dashboards show realistic numbers.
    try {
      await recomputeAndPersistHealth(demoId);
    } catch {
      /* non-fatal */
    }
  }

  return {
    firmId,
    created,
    upserted,
    skippedDeadEnds: skipped,
    customerIds,
  };
}

// ─── CLI entry ─────────────────────────────────────────────────────────────

/**
 * Phase 76.1 — resolve the Xelerate firm by slug at runtime instead
 * of hardcoding an id. Falls back to the first firm in the database
 * if the slug isn't present (useful for tests / dev workspaces).
 */
async function pickXelerateFirm(): Promise<string> {
  const db = getDb();
  const byslug = await db.execute({
    sql: `SELECT id FROM Firm WHERE slug = 'xelerate' LIMIT 1`,
  });
  const slugRow = byslug.rows[0] as { id?: string } | undefined;
  if (slugRow?.id) return slugRow.id;
  const fallback = await db.execute({
    sql: `SELECT id FROM Firm ORDER BY createdAt ASC LIMIT 1`,
  });
  const row = fallback.rows[0] as { id?: string } | undefined;
  if (!row?.id) throw new Error('No firms in DB — create one before seeding lifecycle.');
  return row.id;
}

async function runCli(): Promise<void> {
  await initDb();
  const firmId = process.env.SEED_FIRM_ID ?? (await pickXelerateFirm());
  const result = await seedLifecycleForFirm(firmId, { includeDeadEnds: true });
  // eslint-disable-next-line no-console
  console.log(
    `[seed:lifecycle] firm=${firmId} batch=${SEED_BATCH_MARKER} created=${result.created} upserted=${result.upserted} total=${result.customerIds.length}`,
  );
}

// Run only when invoked directly (not when imported).
const isDirectInvocation = (() => {
  try {
    const argv1 = process.argv[1] ?? '';
    return argv1.replace(/\\/g, '/').endsWith('scripts/seed-lifecycle.ts');
  } catch {
    return false;
  }
})();

if (isDirectInvocation) {
  runCli().catch((e: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[seed:lifecycle] failed:', e);
    process.exit(1);
  });
}
