/**
 * Phase 61 — scopeDocumentGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateScopeDocument } from '../../../src/services/generators/scopeDocumentGenerator.js';

describe('generateScopeDocument', () => {
  it('full input returns markdown with client name, heading, all six section headings, and the custom change-request process', () => {
    const customProcess = 'All changes must be approved by the steering committee in writing within 5 business days.';
    const { markdown } = generateScopeDocument({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      licenseEdition: 'PREMIUM',
      licenseModules: ['Financials', 'Inventory'],
      changeRequestProcess: customProcess,
      successCriteria: 'Go-live on time with zero S1 defects.',
      targetGoLiveDate: '2026-09-01',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Scope Document — Acme Corp');
    expect(markdown).toContain('## 1. Purpose');
    expect(markdown).toContain('## 2. In Scope');
    expect(markdown).toContain('## 3. Out of Scope');
    expect(markdown).toContain('## 4. Assumptions & Dependencies');
    expect(markdown).toContain('## 5. Change-Order Process');
    expect(markdown).toContain('## 6. Acceptance');
    // Custom change-request process text present
    expect(markdown).toContain(customProcess);
    // Platform and edition in header
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('PREMIUM');
    // Go-live date
    expect(markdown).toContain('2026-09-01');
  });

  it('minimal input (clientName only) returns valid markdown with default change-order process and does not throw', () => {
    expect(() => generateScopeDocument({ clientName: 'Minimal Inc' })).not.toThrow();

    const { markdown } = generateScopeDocument({ clientName: 'Minimal Inc' });

    expect(markdown).toContain('# Scope Document — Minimal Inc');
    // Default change-order process prose
    expect(markdown).toContain('standard process applies');
    // Fallback placeholders
    expect(markdown).toContain('_[ASSIGN edition]_');
    expect(markdown).toContain('_[ASSIGN go-live date]_');
    expect(markdown).toContain('_[ASSIGN — reference the success criteria agreed at kickoff]_');
    // Fallback in-scope row
    expect(markdown).toContain('_[ASSIGN module]_');
  });

  it('licenseModules array of three modules produces exactly three rows in the In Scope table', () => {
    const { markdown } = generateScopeDocument({
      clientName: 'Three Module Co',
      licenseModules: ['Finance', 'Inventory', 'CRM'],
    });

    const rows = markdown
      .split('\n')
      .filter((line) => line.includes('| In scope |'));

    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Finance');
    expect(rows[1]).toContain('Inventory');
    expect(rows[2]).toContain('CRM');
  });
});
