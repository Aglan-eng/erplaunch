/**
 * Phase 78.2 + 79.A — Commercial Comparison renderer using the shared
 * Xelerate chrome. 4-column table (Item / Original / Revised / Δ) with
 * red/teal/slate delta colouring; implicit snapshot capture on first
 * generation.
 */
import Handlebars from 'handlebars';

import { withPage } from '../../puppeteerBrowser.js';
import { buildBrandTokens, formatDate, loadFirmIdentity } from '../_shared/brandPackCss.js';
import {
  XELERATE_CHROME_CSS,
  XELERATE_CHROME_HTML,
  renderBrandOverride,
  renderXelerateFooter,
  renderXelerateHeader,
} from '../_shared/xelerateChromeHtml.js';
import {
  listPricingLines,
  pricingTotalCents,
  type CustomerPricingLine,
} from '../../../../db/customerPricing.js';
import { loadOrCapturePricingSnapshot } from '../../../../db/customerPricingSnapshot.js';
import { getCustomer } from '../../../../db/customer.js';

const compiledTemplate = Handlebars.compile(XELERATE_CHROME_HTML, { noEscape: false });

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

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildRows(
  current: ReadonlyArray<CustomerPricingLine>,
  snapshot: ReadonlyArray<CustomerPricingLine>,
): Row[] {
  const rows: Row[] = [];
  const usedSnapshotIds = new Set<string>();
  const snapById = new Map(snapshot.map((l) => [l.id, l]));
  const snapByLabel = new Map<string, CustomerPricingLine>();
  for (const s of snapshot) if (!snapByLabel.has(s.label)) snapByLabel.set(s.label, s);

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

function renderComparisonTable(
  rows: Row[],
  originalTotalLabel: string,
  revisedTotalLabel: string,
  grandDeltaLabel: string,
  grandDeltaClass: 'up' | 'down' | 'same',
): string {
  const body = rows.length
    ? rows
        .map(
          (r) => `
        <tr>
          <td class="label">${escapeHtml(r.label)}</td>
          <td class="num">${r.originalLabel}</td>
          <td class="num ${r.revisedClass}">${r.revisedLabel}</td>
          <td class="num ${r.deltaClass}">${r.deltaLabel}</td>
        </tr>`,
        )
        .join('')
    : `<tr><td colspan="4" style="padding:18px;text-align:center;color:#a0aec0;font-style:italic;">No pricing lines yet — add lines first then regenerate.</td></tr>`;
  return `
    <table class="xl-table">
      <thead>
        <tr>
          <th>Item</th>
          <th class="num">Original</th>
          <th class="num">Revised</th>
          <th class="num">&Delta;</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
      <tfoot>
        <tr>
          <td class="label">Grand total</td>
          <td class="num">${originalTotalLabel}</td>
          <td class="num">${revisedTotalLabel}</td>
          <td class="num ${grandDeltaClass}">${grandDeltaLabel}</td>
        </tr>
      </tfoot>
    </table>`;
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
  const grandDeltaClass = classify(grandDelta);

  const bodyHtml = renderComparisonTable(
    rows,
    formatCurrency(originalTotal),
    formatCurrency(revisedTotal),
    formatSignedCurrency(grandDelta),
    grandDeltaClass,
  );

  const today = new Date().toISOString();
  const partnerLabel = firm.tagline ?? 'PROFESSIONAL SERVICES PARTNER';
  const cssText = `${renderBrandOverride(brandTokens)}\n${XELERATE_CHROME_CSS}`;

  const ctx = {
    cssText,
    headerHtml: renderXelerateHeader({
      firmName: firm.displayName,
      firmLogoUrl: brandTokens.logoUrl ?? null,
      partnerLabel,
    }),
    footerHtml: renderXelerateFooter({ firmName: firm.displayName, partnerLabel }),
    sectionNum: '02',
    sectionLabel: 'COMMERCIAL COMPARISON',
    docTitle: 'Commercial Comparison',
    docRef: `CC-${input.customerId.slice(0, 8).toUpperCase()}`,
    issuedOnLabel: formatDate(today),
    customerName: customer.name,
    coverHtml:
      '<p>Side-by-side of the original commercials we proposed and the revised pricing after negotiation. Use this to walk both teams through exactly what moved.</p>',
    bodyHtml,
    metaRows: [
      { label: 'Snapshot taken', value: formatDate(snap.snapshot.takenAt) },
      { label: 'Generated', value: formatDate(today) },
      { label: 'Prepared by', value: input.preparedByName ?? firm.displayName },
      { label: 'Contact', value: firm.supportEmail ?? '' },
    ],
    calloutHtml: snap.wasCaptured
      ? 'Snapshot captured today — regenerate after you change pricing to see the delta.'
      : null,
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
