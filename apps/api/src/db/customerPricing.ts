/**
 * Phase 77.4 — Customer pricing lines.
 *
 * Each pre-sales customer can have an ordered list of pricing lines:
 *   - label              required short string ("Inventory module")
 *   - qty                integer ≥ 0 (users / seats / licenses)
 *   - unitPriceCents     integer ≥ 0 (per-unit price in cents)
 *   - discountPct        0..100 (percent off the line subtotal)
 *   - moduleId           optional FK-ish hint to firm pricing module ids
 *
 * lineTotalCents = qty * unitPriceCents * (1 - discountPct/100)
 *
 * Stored cents-only; the route layer / UI converts to dollars at the
 * boundary. This mirrors the existing Customer.dealValue pattern.
 */
import { createId } from '@paralleldrive/cuid2';
import { getDb } from './index.js';

export interface CustomerPricingLine {
  id: string;
  customerId: string;
  sortOrder: number;
  label: string;
  qty: number;
  unitPriceCents: number;
  discountPct: number;
  moduleId: string | null;
  lineTotalCents: number;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: unknown;
  customerId: unknown;
  sortOrder: unknown;
  label: unknown;
  qty: unknown;
  unitPriceCents: unknown;
  discountPct: unknown;
  moduleId: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

function rowToLine(row: Row): CustomerPricingLine {
  const qty = Number(row.qty ?? 0);
  const unit = Number(row.unitPriceCents ?? 0);
  const disc = Number(row.discountPct ?? 0);
  const lineTotalCents = Math.max(0, Math.round(qty * unit * (1 - disc / 100)));
  return {
    id: String(row.id ?? ''),
    customerId: String(row.customerId ?? ''),
    sortOrder: Number(row.sortOrder ?? 0),
    label: String(row.label ?? ''),
    qty,
    unitPriceCents: unit,
    discountPct: disc,
    moduleId: row.moduleId == null ? null : String(row.moduleId),
    lineTotalCents,
    createdAt: String(row.createdAt ?? ''),
    updatedAt: String(row.updatedAt ?? ''),
  };
}

export async function listPricingLines(customerId: string): Promise<CustomerPricingLine[]> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT * FROM CustomerPricingLine WHERE customerId = ? ORDER BY sortOrder ASC, createdAt ASC`,
    args: [customerId],
  });
  return r.rows.map((row) => rowToLine(row as unknown as Row));
}

export function pricingTotalCents(lines: ReadonlyArray<CustomerPricingLine>): number {
  return lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
}

export interface CreatePricingLineInput {
  customerId: string;
  label: string;
  qty?: number;
  unitPriceCents?: number;
  discountPct?: number;
  moduleId?: string | null;
  sortOrder?: number;
}

export async function createPricingLine(
  input: CreatePricingLineInput,
): Promise<CustomerPricingLine> {
  const db = getDb();
  const id = createId();
  const now = new Date().toISOString();
  const sortOrder = input.sortOrder ?? (await nextSortOrder(input.customerId));
  await db.execute({
    sql: `INSERT INTO CustomerPricingLine
      (id, customerId, sortOrder, label, qty, unitPriceCents, discountPct, moduleId, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      input.customerId,
      sortOrder,
      input.label,
      input.qty ?? 1,
      input.unitPriceCents ?? 0,
      input.discountPct ?? 0,
      input.moduleId ?? null,
      now,
      now,
    ],
  });
  const created = await getPricingLine(id);
  if (!created) throw new Error(`createPricingLine: failed to read back id=${id}`);
  return created;
}

async function nextSortOrder(customerId: string): Promise<number> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT COALESCE(MAX(sortOrder), -1) + 1 AS next FROM CustomerPricingLine WHERE customerId = ?`,
    args: [customerId],
  });
  const row = r.rows[0] as unknown as { next?: number } | undefined;
  return Number(row?.next ?? 0);
}

export async function getPricingLine(id: string): Promise<CustomerPricingLine | null> {
  const db = getDb();
  const r = await db.execute({
    sql: `SELECT * FROM CustomerPricingLine WHERE id = ? LIMIT 1`,
    args: [id],
  });
  const row = r.rows[0];
  if (!row) return null;
  return rowToLine(row as unknown as Row);
}

export interface UpdatePricingLineInput {
  label?: string;
  qty?: number;
  unitPriceCents?: number;
  discountPct?: number;
  moduleId?: string | null;
  sortOrder?: number;
}

export async function updatePricingLine(
  id: string,
  patch: UpdatePricingLineInput,
): Promise<CustomerPricingLine> {
  const db = getDb();
  const sets: string[] = [];
  const args: Array<string | number | null> = [];
  if (patch.label !== undefined) {
    sets.push('label = ?');
    args.push(patch.label);
  }
  if (patch.qty !== undefined) {
    sets.push('qty = ?');
    args.push(patch.qty);
  }
  if (patch.unitPriceCents !== undefined) {
    sets.push('unitPriceCents = ?');
    args.push(patch.unitPriceCents);
  }
  if (patch.discountPct !== undefined) {
    sets.push('discountPct = ?');
    args.push(patch.discountPct);
  }
  if (patch.moduleId !== undefined) {
    sets.push('moduleId = ?');
    args.push(patch.moduleId);
  }
  if (patch.sortOrder !== undefined) {
    sets.push('sortOrder = ?');
    args.push(patch.sortOrder);
  }
  if (sets.length === 0) {
    const existing = await getPricingLine(id);
    if (!existing) throw new Error(`updatePricingLine: not found id=${id}`);
    return existing;
  }
  sets.push('updatedAt = ?');
  args.push(new Date().toISOString());
  args.push(id);
  await db.execute({
    sql: `UPDATE CustomerPricingLine SET ${sets.join(', ')} WHERE id = ?`,
    args,
  });
  const next = await getPricingLine(id);
  if (!next) throw new Error(`updatePricingLine: line disappeared id=${id}`);
  return next;
}

export async function deletePricingLine(id: string): Promise<void> {
  const db = getDb();
  await db.execute({ sql: `DELETE FROM CustomerPricingLine WHERE id = ?`, args: [id] });
}
