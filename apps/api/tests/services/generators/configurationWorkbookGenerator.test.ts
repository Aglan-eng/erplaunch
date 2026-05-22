/**
 * Phase 63 — configurationWorkbookGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateConfigurationWorkbook } from '../../../src/services/generators/configurationWorkbookGenerator.js';

describe('generateConfigurationWorkbook', () => {
  it('full input returns markdown with client name, heading, and all five section headings', () => {
    const { markdown } = generateConfigurationWorkbook({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      licenseEdition: 'PREMIUM',
      licenseModules: ['Financials', 'Inventory'],
      targetGoLiveDate: '2026-10-01',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Configuration Workbook — Acme Corp');
    expect(markdown).toContain('## 1. Purpose');
    expect(markdown).toContain('## 2. How to Use');
    expect(markdown).toContain('## 3. Status Legend');
    expect(markdown).toContain('## 4. Configuration by Module');
    expect(markdown).toContain('## 5. Module Sign-Off Log');
    // Header fields
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('PREMIUM');
    expect(markdown).toContain('2026-10-01');
    // Module sections present
    expect(markdown).toContain('### 4.1 Financials');
    expect(markdown).toContain('### 4.2 Inventory');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateConfigurationWorkbook({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateConfigurationWorkbook({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Configuration Workbook — Minimal Co');
    expect(markdown).toContain('## 1. Purpose');
    expect(markdown).toContain('## 5. Module Sign-Off Log');
    // Fallback placeholders
    expect(markdown).toContain('_[ASSIGN edition]_');
    expect(markdown).toContain('_[ASSIGN go-live date]_');
    expect(markdown).toContain('_[ASSIGN module]_');
  });

  it('licenseModules array of three modules produces three module sections and three sign-off rows', () => {
    const { markdown } = generateConfigurationWorkbook({
      clientName: 'Three Module Corp',
      licenseModules: ['Finance', 'Inventory', 'CRM'],
    });

    expect(markdown).toContain('### 4.1 Finance');
    expect(markdown).toContain('### 4.2 Inventory');
    expect(markdown).toContain('### 4.3 CRM');

    const signoffRows = markdown
      .split('\n')
      .filter((line) => line.includes('_[ASSIGN process owner]_'));

    expect(signoffRows).toHaveLength(3);
    expect(signoffRows[0]).toContain('Finance');
    expect(signoffRows[1]).toContain('Inventory');
    expect(signoffRows[2]).toContain('CRM');
  });
});
