/**
 * Phase 78.2 — Commercial Comparison renderer.
 *
 * One-page A4 letter showing original (snapshot) vs revised (current)
 * pricing side-by-side, with a signed delta column and totals. If no
 * snapshot has been captured yet, an implicit snapshot is taken on
 * first generation and an inline note flags that the deltas will be
 * meaningful on the next regeneration.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import Handlebars from 'handlebars';

import { withPage } from '../../puppeteerBrowser.js';
import {
  buildBrandTokens,
  formatDate,
  loadFirmIdentity,
} from '../_shared/brandPackCss.js';
import {
  listPricingLines,
  pricingTotalCents,
  type CustomerPricingLine,
} from '../../../../db/customerPricing.js';
import { loadOrCapturePricingSnapshot } from '../../../../db/customerPricingSnapshot.js';
import { getCustomer } from '../../../../db/customer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_HTML = readFileSync(join(__dirname, 'template.html'), 'utf8');
const TEMPLATE_CSS = readFileSync(join(__dirname, 'template.css'), 'utf8');
const compiledTemplate = Handlebars.compile(TEMPLATE_HTML, { noEscape: false });

export interface CommercialComparisonInput {
  customerId: string;
  firmId: string;
  preparedByName?: string | null;
}

interface Row {
  label: string;
  originalLabel: string;
  revisedLabel: string;
  deltaLabel: string;
  deltaClass: 'up' | 'down' | 'same';
  revisedClass: 'up' | 'down' | 'same';
}

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function formatSignedCurrency(cents: number): string {
  if (cents === 0) return '$0';
  const abs = formatCurrency(Math.abs(cents));
  return cents > 0 ? `+${abs}` : `-${abs}`;
}

function classify(diff: number): 'up' | 'down' | 'same' {
  if (diff > 0) return 'up';
  if (diff < 0) return 'down';
  return 'same';
}

function brandRootVars(tokens: Awaited<ReturnType<typeof buildBrandTokens>>): string {
  return `:root {
  --brand-primary: ${tokens.primary};
  --brand-secondary: ${tokens.secondary};
  --brand-accent: ${tokens.accent};
  --brand-text: ${tokens.text};
  --brand-bg: ${tokens.bg};
  --brand-font-heading: ${tokens.fontHeading};
  --brand-font-body: ${tokens.fontBody};
}`;
}

function buildRows(
  current: ReadonlyArray<CustomerPricingLine>,
  snapshot: ReadonlyArray<CustomerPricingLine>,
): Row[] {
  const rows: Row[] = [];
  const usedSnapshotIds = new Set<string>();

  // Align by id; fall back to a label-match for snapshot lines whose
  // id is no longer in current pricing.
  const snapById = new Map(snapshot.map((l) => [l.id, l]));
  const snapByLabel = new Map<string, CustomerPricingLine>();
  for (const s of snapshot) {
    if (!snapByLabel.has(s.label)) snapByLabel.set(s.label, s);
  }

  for (const line of current) {
    let match = snapById.get(line.id);
    if (!match) match = snapByLabel.get(line.label);
    if (match) usedSnapshotIds.add(match.id);
    const original = match ? match.lineTotalCents : 0;
    const revised = line.lineTotalCents;
    const diff = revised - original;
    rows.push({
      label: line.label,
      originalLabel: match ? formatCurrency(original) : '—',
      revisedLabel: formatCurrency(revised),
      deltaLabel: match ? formatSignedCurrency(diff) : `+${formatCurrency(revised)}`,
      deltaClass: match ? classify(diff) : 'up',
      revisedClass: match ? classify(diff) : 'up',
    });
  }

  // Snapshot lines that have no surviving current line — show as removed.
  for (const s of snapshot) {
    if (usedSnapshotIds.has(s.id)) continue;
    rows.push({
      label: s.label,
      originalLabel: formatCurrency(s.lineTotalCents),
      revisedLabel: '—',
      deltaLabel: `-${formatCurrency(s.lineTotalCents)}`,
      deltaClass: 'down',
      revisedClass: 'down',
    });
  }

  return rows;
}

export async function generateCommercialComparison(
  input: CommercialComparisonInput,
): Promise<Buffer> {
  const customer = await getCustomer(input.customerId, input.firmId);
  if (!customer) {
    throw new Error(
      `generateCommercialComparison: customer not found ${input.customerId}`,
    );
  }
  const [firm, brandTokens, current, snap] = await Promise.all([
    loadFirmIdentity(input.firmId),
    buildBrandTokens(input.firmId),
    listPricingLines(input.customerId),
    loadOrCapturePricingSnapshot(input.customerId, input.firmId),
  ]);

  const rows = buildRows(current, snap.snapshot.lines);
  const originalTotal = snap.snapshot.lines.reduce((s, l) => s + l.lineTotalCents, 0);
  const revisedTotal = pricingTotalCents(current);
  const grandDelta = revisedTotal - originalTotal;

  const today = new Date().toISOString();

  const ctx = {
    cssText: `${brandRootVars(brandTokens)}\n${TEMPLATE_CSS}`,
    firmName: firm.displayName,
    firmLogoDataUrl: brandTokens.logoUrl ?? null,
    firmSupportEmail: firm.supportEmail ?? '',
    docTitle: 'Commercial Comparison',
    docRef: `CC-${input.customerId.slice(0, 8).toUpperCase()}`,
    issuedOnLabel: `Issued ${formatDate(today)}`,
    issuedOnShort: formatDate(today),
    customerName: customer.name,
    rows,
    originalTotalLabel: formatCurrency(originalTotal),
    revisedTotalLabel: formatCurrency(revisedTotal),
    grandDeltaLabel: formatSignedCurrency(grandDelta),
    grandDeltaClass: classify(grandDelta),
    snapshotTakenLabel: formatDate(snap.snapshot.takenAt),
    snapshotJustCaptured: snap.wasCaptured,
    preparedByName: input.preparedByName ?? firm.displayName,
  };

  const html = compiledTemplate(ctx);
  return withPage(async (page) => {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await (document as Document & { fonts: { ready: Promise<unknown> } }).fonts.ready;
    });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    return Buffer.from(pdf);
  });
}
