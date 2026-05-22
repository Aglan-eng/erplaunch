/**
 * Phase 65 — slaAgreementGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateSlaAgreement } from '../../../src/services/generators/slaAgreementGenerator.js';

describe('generateSlaAgreement', () => {
  it('full input returns markdown with client name, heading, and all eight section headings', () => {
    const { markdown } = generateSlaAgreement({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      licenseEdition: 'PREMIUM',
      targetGoLiveDate: '2026-10-01',
    });

    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('# Service-Level Agreement — Acme Corp');
    expect(markdown).toContain('## 1. Purpose & Term');
    expect(markdown).toContain('## 2. Scope of Support');
    expect(markdown).toContain('## 3. Severity Definitions');
    expect(markdown).toContain('## 4. Response & Resolution Targets');
    expect(markdown).toContain('## 5. Availability & Supported Hours');
    expect(markdown).toContain('## 6. Service Credits');
    expect(markdown).toContain('## 7. Exclusions');
    expect(markdown).toContain('## 8. Sign-Off');
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('PREMIUM');
    expect(markdown).toContain('2026-10-01');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateSlaAgreement({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateSlaAgreement({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Service-Level Agreement — Minimal Co');
    expect(markdown).toContain('## 1. Purpose & Term');
    expect(markdown).toContain('## 8. Sign-Off');
    expect(markdown).toContain('_[ASSIGN edition]_');
    expect(markdown).toContain('_[ASSIGN service-start date]_');
  });
});
