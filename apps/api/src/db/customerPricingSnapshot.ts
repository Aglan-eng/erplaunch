/**
 * Phase 78.2 — Pricing snapshot capture for the Commercial Comparison
 * doc. The snapshot stores a frozen copy of the customer's pricing
 * lines at a point in time so a later regeneration can show
 * "original vs revised" deltas.
 *
 * Storage: serialised JSON on the Customer row (pricingSnapshotJson)
 * plus a takenAt timestamp. Single-snapshot per customer for now —
 * if/when multi-snapshot history is needed, this becomes a table.
 */
import { ensureCustomerDetailColumns } from './customerDetail.js';
import { getDb } from './index.js';
import { listPricingLines, type CustomerPricingLine } from './customerPricing.js';

export interface PricingSnapshot {
  lines: CustomerPricingLine[];
  takenAt: string;
}

export async function loadPricingSnapshot(
  customerId: string,
): Promise<PricingSnapshot | null> {
  await ensureCustomerDetailColumns();
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT pricingSnapshotJson, pricingSnapshotTakenAt FROM Customer WHERE id = ? LIMIT 1`,
    args: [customerId],
  });
  const row = r.rows[0] as
    | { pricingSnapshotJson?: string | null; pricingSnapshotTakenAt?: string | null }
    | undefined;
  const json = row?.pricingSnapshotJson;
  const takenAt = row?.pricingSnapshotTakenAt;
  if (!json || !takenAt) return null;
  try {
    const parsed = JSON.parse(json) as { lines: CustomerPricingLine[] };
    if (!Array.isArray(parsed?.lines)) return null;
    return { lines: parsed.lines, takenAt };
  } catch {
    return null;
  }
}

export async function capturePricingSnapshot(
  customerId: string,
  firmId: string,
): Promise<PricingSnapshot> {
  await ensureCustomerDetailColumns();
  const db = getDb();
  const lines = await listPricingLines(customerId);
  const takenAt = new Date().toISOString();
  await db.execute({
    sql: `UPDATE Customer SET pricingSnapshotJson = ?, pricingSnapshotTakenAt = ?, updatedAt = ? WHERE id = ? AND firmId = ?`,
    args: [JSON.stringify({ lines }), takenAt, takenAt, customerId, firmId],
  });
  return { lines, takenAt };
}

/**
 * Returns the snapshot if one exists, otherwise captures one from
 * current pricing lines and returns that. Used by Commercial Comparison
 * to implicitly snapshot on first generation.
 */
export async function loadOrCapturePricingSnapshot(
  customerId: string,
  firmId: string,
): Promise<{ snapshot: PricingSnapshot; wasCaptured: boolean }> {
  const existing = await loadPricingSnapshot(customerId);
  if (existing) return { snapshot: existing, wasCaptured: false };
  const fresh = await capturePricingSnapshot(customerId, firmId);
  return { snapshot: fresh, wasCaptured: true };
}
