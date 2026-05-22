/**
 * Phase 64 — requirementsDocumentGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateRequirementsDocument } from '../../../src/services/generators/requirementsDocumentGenerator.js';

describe('generateRequirementsDocument', () => {
  it('full input returns markdown with client name, heading, all eight section headings, and MoSCoW bullets', () => {
    const { markdown } = generateRequirementsDocument({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      licenseEdition: 'PREMIUM',
      licenseModules: ['Financials', 'Inventory'],
      targetGoLiveDate: '2026-10-01',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Requirements Document — Acme Corp');
    expect(markdown).toContain('## 1. Purpose');
    expect(markdown).toContain('## 2. How Requirements Are Prioritised');
    expect(markdown).toContain('## 3. Scope of This Document');
    expect(markdown).toContain('## 4. Functional Requirements');
    expect(markdown).toContain('## 5. Non-Functional Requirements');
    expect(markdown).toContain('## 6. Assumptions & Constraints');
    expect(markdown).toContain('## 7. Traceability');
    expect(markdown).toContain('## 8. Sign-Off');
    // MoSCoW bullets
    expect(markdown).toContain('**Must**');
    expect(markdown).toContain('**Should**');
    expect(markdown).toContain('**Could**');
    expect(markdown).toContain("**Won't (this phase)**");
    // Header fields
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('PREMIUM');
    expect(markdown).toContain('2026-10-01');
    // Module sections present
    expect(markdown).toContain('### 4.1 Financials');
    expect(markdown).toContain('### 4.2 Inventory');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateRequirementsDocument({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateRequirementsDocument({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Requirements Document — Minimal Co');
    expect(markdown).toContain('## 1. Purpose');
    expect(markdown).toContain('## 8. Sign-Off');
    // Fallback placeholders
    expect(markdown).toContain('_[ASSIGN edition]_');
    expect(markdown).toContain('_[ASSIGN go-live date]_');
    expect(markdown).toContain('_[ASSIGN module]_');
  });

  it('licenseModules array of three modules produces three functional-requirements sections', () => {
    const { markdown } = generateRequirementsDocument({
      clientName: 'Three Module Corp',
      licenseModules: ['Finance', 'Inventory', 'CRM'],
    });

    expect(markdown).toContain('### 4.1 Finance');
    expect(markdown).toContain('### 4.2 Inventory');
    expect(markdown).toContain('### 4.3 CRM');
    expect(markdown).toContain('FR-1.1');
    expect(markdown).toContain('FR-2.1');
    expect(markdown).toContain('FR-3.1');
  });
});
