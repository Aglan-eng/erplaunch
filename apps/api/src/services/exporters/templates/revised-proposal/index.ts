/**
 * Phase 78.2 + 79.A — Revised Proposal renderer using the shared
 * Xelerate chrome. REVISED amber pill near the title; current
 * Phase 77.4 pricing lines; valid-until = today + 14d.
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
import { listPricingLines, pricingTotalCents } from '../../../../db/customerPricing.js';
import { getCustomer } from '../../../../db/customer.js';

const compiledTemplate = Handlebars.compile(XELERATE_CHROME_HTML, { noEscape: false });

export interface RevisedProposalInput {
  customerId: string;
  firmId: string;
  preparedByName?: string | null;
}

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function coverHtml(customerName: string): string {
  const safe = escapeHtml(customerName);
  return `
  <p>This is an updated proposal for <strong>${safe}</strong> reflecting our recent conversation. Pricing and scope below incorporate the changes we discussed.</p>
  <p>Valid for 14 days. Reply to confirm or to request another revision.</p>
  `.trim();
}

interface PricingRow {
  label: string;
  qty: number;
  unitLabel: string;
  discountLabel: string;
  totalLabel: string;
}

function renderPricingTable(rows: PricingRow[], grandTotalLabel: string): string {
  const body = rows.length
    ? rows
        .map(
          (r) => `
        <tr>
          <td class="label">${escapeHtml(r.label)}</td>
          <td class="num">${r.qty}</td>
          <td class="num">${r.unitLabel}</td>
          <td class="num">${r.discountLabel}</td>
          <td class="num">${r.totalLabel}</td>
        </tr>`,
        )
        .join('')
    : `<tr><td colspan="5" style="padding:18px;text-align:center;color:#a0aec0;font-style:italic;">No pricing lines configured for this customer yet.</td></tr>`;
  return `
    <table class="xl-table">
      <thead>
        <tr>
          <th>Item</th>
          <th class="num">Qty</th>
          <th class="num">Unit</th>
          <th class="num">Discount</th>
          <th class="num">Line total</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
      <tfoot>
        <tr>
          <td colspan="4" class="label">Grand total</td>
          <td class="total">${grandTotalLabel}</td>
        </tr>
      </tfoot>
    </table>`;
}

export async function generateRevisedProposal(
  input: RevisedProposalInput,
): Promise<Buffer> {
  const customer = await getCustomer(input.customerId, input.firmId);
  if (!customer) {
    throw new Error(`generateRevisedProposal: customer not found ${input.customerId}`);
  }
  const [firm, brandTokens, lines] = await Promise.all([
    loadFirmIdentity(input.firmId),
    buildBrandTokens(input.firmId),
    listPricingLines(input.customerId),
  ]);
  const totalCents = pricingTotalCents(lines);
  const today = new Date().toISOString();
  const validUntil = addDays(today, 14);

  const rows: PricingRow[] = lines.map((l) => ({
    label: l.label,
    qty: l.qty,
    unitLabel: formatCurrency(l.unitPriceCents),
    discountLabel: l.discountPct > 0 ? `${l.discountPct}%` : '—',
    totalLabel: formatCurrency(l.lineTotalCents),
  }));
  const bodyHtml = renderPricingTable(rows, formatCurrency(totalCents));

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
    sectionLabel: 'REVISED PROPOSAL',
    docTitle: 'Revised Proposal',
    pillLabel: 'REVISED',
    docRef: `RP2-${input.customerId.slice(0, 8).toUpperCase()}`,
    issuedOnLabel: formatDate(today),
    customerName: customer.name,
    coverHtml: coverHtml(customer.name),
    bodyHtml,
    metaRows: [
      { label: 'Valid until', value: formatDate(validUntil) },
      { label: 'Revision', value: 'Negotiation cycle' },
      { label: 'Prepared by', value: input.preparedByName ?? firm.displayName },
      { label: 'Contact', value: firm.supportEmail ?? '' },
    ],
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
