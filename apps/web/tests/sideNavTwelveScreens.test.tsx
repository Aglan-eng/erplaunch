/**
 * Phase 75.4 — every signed-in page renders bare content; the chrome
 * comes from the AppLayout route in App.tsx.
 *
 * The Phase 68.2 contract — every orphan page wrapping itself in
 * <AppShell> — has been replaced. Now we pin the opposite: no page
 * should mount its own <AppShell> (that would double-mount the
 * frame). The presence-of-sidebar guarantee is supplied by App.tsx
 * grouping every authenticated route under <AppLayout />, which is
 * covered separately by sideNav.test.tsx and sideNavResponsive.test.tsx.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PAGES_DIR = path.resolve(__dirname, '../src/pages');

const AUTHED_PAGES = [
  'AccountDetailPage.tsx',
  'AccountsPage.tsx',
  'CustomerDetailPage.tsx',
  'CustomersPage.tsx',
  'DashboardPage.tsx',
  'EmailDomainPage.tsx',
  'EngagementDocumentsPage.tsx',
  'HelpPage.tsx',
  'InboxPage.tsx',
  'JobBrowserPage.tsx',
  'ProjectsPage.tsx',
  'ReportsPage.tsx',
  'SalesDiscoveryLitePage.tsx',
  'SalesProposalPage.tsx',
  'SalesSowPage.tsx',
  'SalesTemplatesPage.tsx',
  'SettingsPage.tsx',
  'SettingsTemplatesPage.tsx',
  'SlaTicketsPage.tsx',
  'StatusReportPage.tsx',
  'TeamPage.tsx',
  'VerticalWorkspacePage.tsx',
  'WizardPage.tsx',
] as const;

describe('Phase 75.4 — signed-in pages render bare content (no per-page AppShell)', () => {
  for (const file of AUTHED_PAGES) {
    it(`${file} does not import or render <AppShell>`, () => {
      const src = fs.readFileSync(path.join(PAGES_DIR, file), 'utf8');
      // No import of AppShell — the frame is supplied by AppLayout.
      expect(src, `${file} must not import AppShell`).not.toMatch(
        /import\s*\{[^}]*\bAppShell\b[^}]*\}\s*from\s*['"][^'"]+SideNav[^'"]*['"]/,
      );
      // No JSX usage either.
      expect(src, `${file} must not render <AppShell>`).not.toContain('<AppShell');
    });
  }

  it('App.tsx wraps every authenticated route under a single <AppLayout /> layout route', () => {
    const appTsx = fs.readFileSync(path.resolve(PAGES_DIR, '../App.tsx'), 'utf8');
    expect(appTsx).toMatch(/<AppLayout\s*\/>/);
    expect(appTsx).toMatch(/import\s+\{\s*AppLayout\s*\}\s+from\s+['"]\.\/components\/SideNav['"]/);
  });
});
