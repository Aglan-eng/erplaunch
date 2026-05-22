/**
 * Phase 65 — monthlyServiceReportGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateMonthlyServiceReport } from '../../../src/services/generators/monthlyServiceReportGenerator.js';

describe('generateMonthlyServiceReport', () => {
  it('full input returns markdown with client name, heading, and all six section headings', () => {
    const { markdown } = generateMonthlyServiceReport({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Monthly Service Report — Acme Corp');
    expect(markdown).toContain('## 1. Summary');
    expect(markdown).toContain('## 2. Ticket Volume');
    expect(markdown).toContain('## 3. SLA Performance');
    expect(markdown).toContain('## 4. System Uptime');
    expect(markdown).toContain('## 5. Notable Items & Trends');
    expect(markdown).toContain('## 6. Recommendations & Next Month');
    expect(markdown).toContain('NetSuite');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateMonthlyServiceReport({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateMonthlyServiceReport({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Monthly Service Report — Minimal Co');
    expect(markdown).toContain('## 1. Summary');
    expect(markdown).toContain('## 6. Recommendations & Next Month');
    expect(markdown).toContain('_[ASSIGN month]_');
  });
});
