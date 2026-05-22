/**
 * Phase 62 — fitGapAnalysisGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateFitGapAnalysis } from '../../../src/services/generators/fitGapAnalysisGenerator.js';

describe('generateFitGapAnalysis', () => {
  it('full input returns markdown with client name, heading, all five section headings, and FIT/PARTIAL/GAP method bullets', () => {
    const { markdown } = generateFitGapAnalysis({
      clientName: 'Contoso Ltd',
      adaptorName: 'NetSuite',
      licenseEdition: 'PREMIUM',
      licenseModules: ['Financials', 'Inventory'],
      targetGoLiveDate: '2026-09-01',
    });

    expect(markdown).toContain('Contoso Ltd');
    expect(markdown).toContain('# Fit-Gap Analysis — Contoso Ltd');
    expect(markdown).toContain('## 1. Method');
    expect(markdown).toContain('## 2. Fit Baseline — Licensed Modules');
    expect(markdown).toContain('## 3. Gap Register');
    expect(markdown).toContain('## 4. Customisation Summary');
    expect(markdown).toContain('## 5. Recommendation');
    // Method bullets
    expect(markdown).toContain('**FIT**');
    expect(markdown).toContain('**PARTIAL**');
    expect(markdown).toContain('**GAP**');
    // Header fields
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('PREMIUM');
    expect(markdown).toContain('2026-09-01');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateFitGapAnalysis({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateFitGapAnalysis({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Fit-Gap Analysis — Minimal Co');
    // Fallback placeholders present
    expect(markdown).toContain('_[ASSIGN edition]_');
    expect(markdown).toContain('_[ASSIGN go-live date]_');
    expect(markdown).toContain('_[ASSIGN module]_');
    // All five sections still present
    expect(markdown).toContain('## 1. Method');
    expect(markdown).toContain('## 5. Recommendation');
  });

  it('licenseModules array of three modules produces exactly three rows in the Fit Baseline table', () => {
    const { markdown } = generateFitGapAnalysis({
      clientName: 'Three Module Corp',
      licenseModules: ['Finance', 'Inventory', 'CRM'],
    });

    const rows = markdown
      .split('\n')
      .filter((line) => line.includes('_[CONFIRM FIT / PARTIAL / GAP]_'));

    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Finance');
    expect(rows[1]).toContain('Inventory');
    expect(rows[2]).toContain('CRM');
  });
});
