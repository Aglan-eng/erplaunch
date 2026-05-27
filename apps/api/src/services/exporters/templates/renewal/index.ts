/**
 * Phase 78.1 — Renewal Quote + Renewal Proposal renderer.
 *
 * Both docs render from the same one-page Handlebars template. The
 * Quote variant focuses on the pricing table + valid-until date.
 * The Proposal variant prepends an additional cover paragraph that
 * frames the renewal in narrative terms.
 *
 * Pricing comes from the customer's Phase 77.4 pricing lines. If the
 * customer has no lines, the table renders an inline "no lines yet"
 * placeholder so the PDF still produces — the firm can fix the lines
 * and re-export rather than the generator throwing.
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
} from '../../../../db/customerPricing.js';
import { getCustomer } from '../../../../db/customer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_HTML = readFileSync(join(__dirname, 'template.html'), 'utf8');
const TEMPLATE_CSS = readFileSync(join(__dirname, 'template.css'), 'utf8');
const compiledTemplate = Handlebars.compile(TEMPLATE_HTML, { noEscape: false });

export type RenewalVariant = 'quote' | 'proposal';

export interface RenewalRenderInput {
  variant: RenewalVariant;
  customerId: string;
  firmId: string;
  preparedByName?: string | null;
}

function formatCurrency(cents: number): string {
  const dollars = cents / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(dollars);
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function quoteCoverHtml(customerName: string): string {
  const safe = escapeHtml(customerName);
  return `
  <p>Thank you for your continued partnership. Below is the renewal pricing for <strong>${safe}</strong> for the next service term.</p>
  <p>This quote is valid for 30 days from the date of issue. Reply to confirm and we'll proceed with the renewal paperwork.</p>
  `.trim();
}

function proposalCoverHtml(customerName: string, renewalCount: number): string {
  const safe = escapeHtml(customerName);
  const label = renewalCount === 0 ? 'your first renewal' : `renewal #${renewalCount + 1}`;
  return `
  <p>Over the past year your team has worked alongside ours to keep the platform delivering for <strong>${safe}</strong>. This document covers the renewal of our service agreement for the next term — ${label}.</p>
  <p>The renewal preserves the scope and SLA of the current agreement. Pricing reflects the line items captured in our most recent commercial review.</p>
  <p>If anything in the breakdown needs revisiting, just reply with what should change and we'll send a revised version.</p>
  `.trim();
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

  const ctx = {
    cssText: `${brandRootVars(brandTokens)}\n${TEMPLATE_CSS}`,
    firmName: firm.displayName,
    firmLogoDataUrl: brandTokens.logoUrl ?? null,
    firmSupportEmail: firm.supportEmail ?? '',
    docTitle: input.variant === 'quote' ? 'Renewal Quote' : 'Renewal Proposal',
    docRef: `${input.variant === 'quote' ? 'RQ' : 'RP'}-${input.customerId
      .slice(0, 8)
      .toUpperCase()}`,
    issuedOnLabel: `Issued ${formatDate(today)}`,
    customerName: customer.name,
    coverHtml:
      input.variant === 'quote'
        ? quoteCoverHtml(customer.name)
        : proposalCoverHtml(customer.name, customer.renewalCount),
    lines: lines.map((l) => ({
      label: l.label,
      qty: l.qty,
      unitLabel: formatCurrency(l.unitPriceCents),
      discountLabel: l.discountPct > 0 ? `${l.discountPct}%` : '—',
      totalLabel: formatCurrency(l.lineTotalCents),
    })),
    grandTotalLabel: formatCurrency(totalCents),
    validUntilLabel: formatDate(validUntil),
    renewalCycleLabel:
      customer.renewalCount === 0 ? 'First renewal' : `Renewal #${customer.renewalCount + 1}`,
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
