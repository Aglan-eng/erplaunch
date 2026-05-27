/**
 * Phase 79.C.1 — 14-page Xelerate Proposal A4 renderer.
 *
 * Bookends (Cover, Letter, TOC, Acceptance, Thank You) are fully
 * designed per the Canva template. Middle nine pages (Executive
 * Summary through Commercial Section) render as branded placeholders;
 * Phase 79.C.2 upgrades them to full content.
 *
 * This generator ships alongside the existing slide-deck `proposal`
 * generator — it is NOT a replacement.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import Handlebars from 'handlebars';

import { withPage } from '../../puppeteerBrowser.js';
import { formatDate, loadFirmIdentity } from '../_shared/brandPackCss.js';
import { getFirmBranding } from '../../../../db/firmBranding.js';
import { getCustomer } from '../../../../db/customer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_HTML = readFileSync(join(__dirname, 'template.html'), 'utf8');
const TEMPLATE_CSS = readFileSync(join(__dirname, 'template.css'), 'utf8');
const compiledTemplate = Handlebars.compile(TEMPLATE_HTML, { noEscape: false });

export interface ProposalA4Input {
  customerId: string;
  firmId: string;
  preparedByName?: string | null;
}

interface StubPage {
  num: string;
  label: string;
  name: string;
  pageNum: number;
}

const STUB_PAGES: ReadonlyArray<StubPage> = [
  { num: '01', label: 'Section One', name: 'Executive Summary', pageNum: 4 },
  { num: '02', label: 'Section Two', name: 'Scope of Work', pageNum: 5 },
  { num: '03', label: 'Section Three', name: 'In-Scope & Out-of-Scope', pageNum: 6 },
  { num: '04', label: 'Section Four', name: 'Project Plan & Duration', pageNum: 7 },
  { num: '05', label: 'Section Five', name: 'Project Team & Resources', pageNum: 8 },
  { num: '06', label: 'Section Six', name: 'Implementation Methodology', pageNum: 9 },
  { num: '07', label: 'Section Seven', name: 'Boundaries & Assumptions', pageNum: 10 },
  { num: '08', label: 'Section Eight', name: 'Escalation & Change Management', pageNum: 11 },
  { num: '09', label: 'Section Nine', name: 'Commercial Section', pageNum: 12 },
];

const TOC_ROWS: ReadonlyArray<{ num: string; name: string; page: string }> = [
  ...STUB_PAGES.map((s) => ({
    num: s.num,
    name: s.name,
    page: String(s.pageNum).padStart(2, '0'),
  })),
  { num: '10', name: 'Acceptance & Sign-Off', page: '13' },
];

export async function generateProposalA4(input: ProposalA4Input): Promise<Buffer> {
  const customer = await getCustomer(input.customerId, input.firmId);
  if (!customer) {
    throw new Error(`generateProposalA4: customer not found ${input.customerId}`);
  }

  const firm = await loadFirmIdentity(input.firmId);
  const branding = await getFirmBranding(input.firmId);

  const partnerLabel =
    (firm.tagline ?? '').trim() || 'Professional Services Partner';
  const engagementName = 'Oracle NetSuite ERP';

  const ctx = {
    cssText: TEMPLATE_CSS,
    firmName: firm.displayName,
    firmLogoUrl: branding?.logoUrl ?? null,
    // No `website` column on FirmBranding yet (Phase 79.C.2 may add).
    // Fall back to a sensible string the cover/thank-you pages can show.
    firmWebsite: 'www.example.com',
    firmEmail: branding?.supportEmail ?? 'info@example.com',
    partnerLabel,
    partnerLogoUrl: null,
    customerName: customer.name,
    engagementName,
    issuedOnLabel: formatDate(new Date().toISOString()),
    letterSubject: `${firm.displayName} Professional Services Proposal — ${engagementName} Implementation`,
    tocRows: TOC_ROWS,
    stubPages: STUB_PAGES,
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
