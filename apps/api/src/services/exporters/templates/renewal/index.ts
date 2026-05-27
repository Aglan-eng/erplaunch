/**
 * Phase 78.1 + 79.A — Renewal Quote + Renewal Proposal renderer using
 * the shared Xelerate chrome (xelerateChrome.css/html).
 *
 * Both docs render through the shared template. Quote = short cover +
 * 30d valid-until. Proposal = narrative cover. Pricing comes from
 * Phase 77.4 lines; empty lines fall back to a placeholder row.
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

export type RenewalVariant = 'quote' | 'proposal';

export interface RenewalRenderInput {
  variant: RenewalVariant;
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

function quoteCoverHtml(customerName: string): string {
  const safe = escapeHtml(customerName);
  return `
  <p>Thank you for your continued partnership. Below is the renewal pricing for <strong>${safe}</strong> for the next service term.</p>
  <p>This quote is valid for 30 days from the date of issue. Reply to confirm and we&rsquo;ll proceed with the renewal paperwork.</p>
  `.trim();
}

function proposalCoverHtml(customerName: string, renewalCount: number): string {
  const safe = escapeHtml(customerName);
  const label = renewalCount === 0 ? 'your first renewal' : `renewal #${renewalCount + 1}`;
  return `
  <p>Over the past year your team has worked alongside ours to keep the platform delivering for <strong>${safe}</strong>. This document covers the renewal of our service agreement for the next term &mdash; ${label}.</p>
  <p>The renewal preserves the scope and SLA of the current agreement. Pricing reflects the line items captured in our most recent commercial review.</p>
  <p>If anything in the breakdown needs revisiting, just reply with what should change and we&rsquo;ll send a revised version.</p>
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

export async function renderRenewalPdf(input: RenewalRenderInput): Promise<Buffer> {
  const customer = await getCustomer(input.customerId, input.firmId);
  if (!customer) {
    throw new Error(`renderRenewalPdf: customer not found ${input.customerId}`);
  }

  const [firm, brandTokens, lines] = await Promise.all([
    loadFirmIdentity(input.firmId),
    buildBrandTokens(input.firmId),
    listPricingLines(input.customerId),
  ]);
  const totalCents = pricingTotalCents(lines);
  const today = new Date().toISOString();
  const validUntil = addDays(today, 30);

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
    sectionNum: '01',
    sectionLabel: input.variant === 'quote' ? 'RENEWAL QUOTE' : 'RENEWAL PROPOSAL',
    docTitle: input.variant === 'quote' ? 'Renewal Quote' : 'Renewal Proposal',
    docRef: `${input.variant === 'quote' ? 'RQ' : 'RP'}-${input.customerId
      .slice(0, 8)
      .toUpperCase()}`,
    issuedOnLabel: formatDate(today),
    customerName: customer.name,
    coverHtml:
      input.variant === 'quote'
        ? quoteCoverHtml(customer.name)
        : proposalCoverHtml(customer.name, customer.renewalCount),
    bodyHtml,
    metaRows: [
      { label: 'Valid until', value: formatDate(validUntil) },
      {
        label: 'Renewal cycle',
        value:
          customer.renewalCount === 0
            ? 'First renewal'
            : `Renewal #${customer.renewalCount + 1}`,
      },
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

export async function generateRenewalQuote(
  input: Omit<RenewalRenderInput, 'variant'>,
): Promise<Buffer> {
  return renderRenewalPdf({ ...input, variant: 'quote' });
}

export async function generateRenewalProposal(
  input: Omit<RenewalRenderInput, 'variant'>,
): Promise<Buffer> {
  return renderRenewalPdf({ ...input, variant: 'proposal' });
}
