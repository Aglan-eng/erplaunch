/**
 * Phase 63 — buildProgressReportGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateBuildProgressReport } from '../../../src/services/generators/buildProgressReportGenerator.js';

describe('generateBuildProgressReport', () => {
  it('full input returns markdown with client name, heading, and all seven section headings', () => {
    const { markdown } = generateBuildProgressReport({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      licenseModules: ['Financials', 'Inventory'],
      targetGoLiveDate: '2026-10-01',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Build Progress Report — Acme Corp');
    expect(markdown).toContain('## 1. Summary');
    expect(markdown).toContain('## 2. Overall Status');
    expect(markdown).toContain('## 3. Progress by Workstream');
    expect(markdown).toContain('## 4. Completed This Week');
    expect(markdown).toContain('## 5. Planned for Next Week');
    expect(markdown).toContain('## 6. Blockers & Risks');
    expect(markdown).toContain('## 7. Decisions Needed from the Sponsor');
    // Header fields
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('2026-10-01');
    // Workstream rows present
    expect(markdown).toContain('Financials');
    expect(markdown).toContain('Inventory');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateBuildProgressReport({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateBuildProgressReport({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Build Progress Report — Minimal Co');
    expect(markdown).toContain('## 1. Summary');
    expect(markdown).toContain('## 7. Decisions Needed from the Sponsor');
    // Fallback placeholders
    expect(markdown).toContain('_[ASSIGN go-live date]_');
    expect(markdown).toContain('_[ASSIGN workstream]_');
  });

  it('licenseModules array of three modules produces three workstream rows', () => {
    const { markdown } = generateBuildProgressReport({
      clientName: 'Three Module Corp',
      licenseModules: ['Finance', 'Inventory', 'CRM'],
    });

    const workstreamRows = markdown
      .split('\n')
      .filter((line) => line.includes('_[CONFIRM On track / At risk / Blocked]_'));

    expect(workstreamRows).toHaveLength(3);
    expect(workstreamRows[0]).toContain('Finance');
    expect(workstreamRows[1]).toContain('Inventory');
    expect(workstreamRows[2]).toContain('CRM');
  });
});
