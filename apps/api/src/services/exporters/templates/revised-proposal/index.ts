/**
 * Phase 78.2 — Revised Proposal renderer.
 *
 * One-page A4 letter modeled on the Phase 78.1 renewal template. Adds
 * a "REVISED" badge near the doc title; pricing table reflects the
 * customer's current Phase 77.4 pricing lines; valid-until = today + 14
 * days (negotiation cycles are faster than renewal cycles).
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

  const ctx = {
    cssText: `${brandRootVars(brandTokens)}\n${TEMPLATE_CSS}`,
    firmName: firm.displayName,
    firmLogoDataUrl: brandTokens.logoUrl ?? null,
    firmSupportEmail: firm.supportEmail ?? '',
    docTitle: 'Revised Proposal',
    docRef: `RP2-${input.customerId.slice(0, 8).toUpperCase()}`,
    issuedOnLabel: `Issued ${formatDate(today)}`,
    customerName: customer.name,
    coverHtml: coverHtml(customer.name),
    lines: lines.map((l) => ({
      label: l.label,
      qty: l.qty,
      unitLabel: formatCurrency(l.unitPriceCents),
      discountLabel: l.discountPct > 0 ? `${l.discountPct}%` : '—',
      totalLabel: formatCurrency(l.lineTotalCents),
    })),
    grandTotalLabel: formatCurrency(totalCents),
    validUntilLabel: formatDate(validUntil),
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
