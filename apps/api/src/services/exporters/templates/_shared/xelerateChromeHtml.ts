/**
 * Phase 79.A — Shared Xelerate chrome partials for the single-page
 * sales docs (Renewal Quote/Proposal, Revised Proposal, Commercial
 * Comparison).
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const XELERATE_CHROME_CSS = readFileSync(
  join(__dirname, 'xelerateChrome.css'),
  'utf8',
);
export const XELERATE_CHROME_HTML = readFileSync(
  join(__dirname, 'xelerateChrome.html'),
  'utf8',
);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderXelerateHeader(args: {
  firmName: string;
  firmLogoUrl: string | null;
  partnerLabel?: string | null;
}): string {
  const safeName = escapeHtml(args.firmName);
  const logoImg = args.firmLogoUrl
    ? `<img class="firm-logo" src="${escapeHtml(args.firmLogoUrl)}" alt="${safeName}" />`
    : '';
  const partner = escapeHtml(args.partnerLabel ?? '');
  return `
    <div class="xl-header">
      <div class="xl-header__brand">
        ${logoImg}
        <span class="firm-name">${safeName}</span>
      </div>
      <div class="xl-header__partner">${partner}</div>
    </div>`;
}

export function renderXelerateFooter(args: {
  firmName: string;
  partnerLabel?: string | null;
  pageLabel?: string;
}): string {
  const safeName = escapeHtml(args.firmName);
  const partner = args.partnerLabel ? ` · ${escapeHtml(args.partnerLabel)}` : '';
  const pageLabel = escapeHtml(args.pageLabel ?? 'Page 1 of 1');
  return `
    <div class="xl-footer">
      <span>${safeName}${partner}</span>
      <span>${pageLabel}</span>
    </div>`;
}

/**
 * Brand-pack override prelude. Maps the firm's Phase 51.3 brand-pack
 * primary + accent into the chrome's --xl-navy / --xl-teal CSS vars.
 * For Xelerate this is a no-op (their brand tokens already match the
 * Canva palette); for other firms it adapts naturally.
 */
export function renderBrandOverride(tokens: {
  primary: string;
  accent: string;
}): string {
  return `:root { --xl-navy: ${tokens.primary}; --xl-teal: ${tokens.accent}; }`;
}
