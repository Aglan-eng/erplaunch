/**
 * Phase 68.2 — every previously-orphan signed-in page imports + wraps
 * its return in <AppShell>.
 *
 * The actual SSR of these pages is heavy — they each fan out into
 * useQuery + custom modals — so we keep the assertion textual: every
 * file imports AppShell from `../components/SideNav`, and every file
 * contains `<AppShell>` somewhere in its top-level JSX. That's enough
 * to prove the menu mounts on every signed-in screen without forcing
 * a full DOM render for twelve disparate pages.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PAGES_DIR = path.resolve(__dirname, '../src/pages');

const ORPHAN_PAGES = [
  'EmailDomainPage.tsx',
  'TeamPage.tsx',
  'SalesTemplatesPage.tsx',
  'SettingsTemplatesPage.tsx',
  'WizardPage.tsx',
  'JobBrowserPage.tsx',
  'StatusReportPage.tsx',
  'EngagementDocumentsPage.tsx',
  'VerticalWorkspacePage.tsx',
  'SalesDiscoveryLitePage.tsx',
  'SalesProposalPage.tsx',
  'SalesSowPage.tsx',
] as const;

describe('Phase 68.2 — twelve orphan pages now wrap in <AppShell>', () => {
  for (const file of ORPHAN_PAGES) {
    it(`${file} imports and uses <AppShell>`, () => {
      const src = fs.readFileSync(path.join(PAGES_DIR, file), 'utf8');
      expect(src, `${file} should import AppShell`).toMatch(
        /import\s*\{[^}]*\bAppShell\b[^}]*\}\s*from\s*['"]\.\.\/components\/SideNav['"]/,
      );
      expect(src, `${file} should render <AppShell>`).toContain('<AppShell>');
      // Sanity: no orphan page should still own a top-level
      // `<div className="min-h-screen ...">` immediately under its
      // page-component return — that would mean we missed converting
      // the outer wrapper.
      expect(src).not.toMatch(/return\s*\(\s*<div\s+className="min-h-screen/);
    });
  }
});
