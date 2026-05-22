/**
 * Phase 59 — hypercareExitReportGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateHypercareExitReport } from '../../../src/services/generators/hypercareExitReportGenerator.js';

describe('generateHypercareExitReport', () => {
  it('with full input returns markdown containing client name, heading, all six section headings, and sign-off table', () => {
    const { markdown } = generateHypercareExitReport({
      clientName: 'Contoso Ltd',
      adaptorName: 'NetSuite',
      hypercareLeadName: 'Jane Doe',
      sustainmentOwner: 'John Smith',
      hypercareDurationDays: 45,
      hypercareExitCriteria: null,
      targetGoLiveDate: '2026-06-01',
    });

    expect(markdown).toContain('Contoso Ltd');
    expect(markdown).toContain('# Hypercare Exit Report — Contoso Ltd');
    expect(markdown).toContain('## 1. Executive Summary');
    expect(markdown).toContain('## 2. Exit Criteria Assessment');
    expect(markdown).toContain('## 3. Incident Summary');
    expect(markdown).toContain('## 4. Residual Open Items');
    expect(markdown).toContain('## 5. Transition to Steady-State Support');
    expect(markdown).toContain('## 6. Sign-Off');
    // Sign-off table rows
    expect(markdown).toContain('| Hypercare Lead | Jane Doe |');
    expect(markdown).toContain('| Sustainment Owner | John Smith |');
    // Duration applied
    expect(markdown).toContain('T+45');
    // Exit date calculated: 2026-06-01 + 45 days = 2026-07-16
    expect(markdown).toContain('2026-07-16');
  });

  it('with only clientName returns valid markdown with default exit criteria rows and does not throw', () => {
    expect(() => generateHypercareExitReport({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateHypercareExitReport({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Hypercare Exit Report — Minimal Co');
    // Default criteria produce at least one table row
    expect(markdown).toMatch(/\| .+ \| _\[CONFIRM Met \/ Not Met\]_ \| _\[ASSIGN evidence\]_ \|/);
    // Fallback placeholders present
    expect(markdown).toContain('_[ASSIGN hypercare lead]_');
    expect(markdown).toContain('_[ASSIGN sustainment owner]_');
    expect(markdown).toContain('T+30');
  });

  it('custom hypercareExitCriteria of three lines produces exactly three rows in the Exit Criteria table', () => {
    const { markdown } = generateHypercareExitReport({
      clientName: 'Three-Criteria Corp',
      hypercareExitCriteria: 'No open S1 incidents\nAll integrations healthy\nUser adoption > 80%',
    });

    const rows = markdown
      .split('\n')
      .filter((line) => line.includes('_[CONFIRM Met / Not Met]_'));

    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('No open S1 incidents');
    expect(rows[1]).toContain('All integrations healthy');
    expect(rows[2]).toContain('User adoption > 80%');
  });
});
